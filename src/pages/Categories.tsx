import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/commands";
import type { Category as Cat } from "../api/types";
import { FilterBar, SearchInput } from "../browse/FilterBar";
import { countActive } from "../browse/filters";
import { browse, clearFilters } from "../browse/state";
import { useStreams } from "../browse/useStreams";
import { fmtCompact, fmtInt, LANGUAGES, uptime } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { useVisible } from "../state/library";
import { navigate } from "../state/router";
import { CategoryTile, channelContext, LiveTile, TrackIndex, TrackList, TrackRow, TrackThumb } from "../ui/cards";
import { Button, EmptyState, ErrorState, Img, PageHeader, Skel, useNow } from "../ui/common";
import { Segmented } from "../ui/form";
import { Page, RowSkeletons, TileSkeletons } from "./shared";

const fold = (s: string) => s.toLocaleLowerCase(locale);

export function Categories() {
  const cats = useQuery<Cat[]>("categories", api.categoriesTop, 2 * 60_000);
  const visible = useVisible();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"viewers" | "name">("viewers");
  const [tag, setTag] = useState<string | null>(null);
  const all = useMemo(() => (cats.data ?? []).filter(visible.category), [cats.data, visible]);
  const total = all.reduce((n, c) => n + (c.viewers ?? 0), 0);
  const tags = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of all) for (const t of c.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([t]) => t);
  }, [all]);
  const query = fold(q.trim());
  const list = all.filter((c) => fold(c.name).includes(query) && (!tag || c.tags?.includes(tag)));
  if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, locale));

  return (
    <Page>
      <PageHeader
        title={t("Categories", "Kategoriler")}
        meta={cats.data ? [
          `${fmtInt(all.length)} ${t(all.length === 1 ? "category" : "categories", "kategori")}`,
          `${fmtCompact(total)} ${t(total === 1 ? "viewer" : "viewers", "izleyici")}`,
        ] : []}
      />
      {cats.error && !cats.data ? (
        <ErrorState error={cats.error} onRetry={cats.reload} />
      ) : (
        <>
          <div className="filterbar" data-sticky="">
            <SearchInput value={q} placeholder={t("Search categories", "Kategori ara")} onChange={setQ} />
            {tags.map((t) => (
              <button
                key={t}
                type="button"
                className="filter"
                data-on={t === tag ? "" : undefined}
                aria-pressed={t === tag}
                onClick={() => setTag(t === tag ? null : t)}
              >
                {t}
              </button>
            ))}
            <span className="filterbar-fill" />
            <Segmented
              label={t("Sort by", "Sıralama")}
              value={sort}
              options={[
                ["viewers", t("Viewers", "İzleyiciye göre")],
                ["name", t("Name", "Ada göre")],
              ]}
              onChange={setSort}
            />
          </div>
          {cats.data && list.length === 0 ? (
            <EmptyState
              icon="grid"
              title={t("No matching categories", "Eşleşen kategori yok")}
              body={t("Only the most watched categories appear here. Use Search to find others.", "Burada en çok izlenen kategoriler var. Diğerlerini Ara sayfasında bulabilirsin.")}
            />
          ) : (
            <div className="grid grid-box">
              {cats.data ? list.map((c) => <CategoryTile key={c.id} category={c} />) : <TileSkeletons n={18} box />}
            </div>
          )}
        </>
      )}
    </Page>
  );
}

export function CategoryPage({ slug }: { slug: string }) {
  const cats = useQuery<Cat[]>("categories", api.categoriesTop, 2 * 60_000);
  const filters = useStore(browse, (s) => s.streamFilters);
  const view = useStore(browse, (s) => s.browseView);
  const [query, setQuery] = useState("");
  const s = useStreams(slug, filters, query);
  const now = useNow();
  const sentinel = useRef<HTMLDivElement>(null);
  const cat = cats.data?.find((c) => c.slug === slug) ?? s.sample?.category ?? null;
  const { more } = s;

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && more(), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, s.shown.length]);

  const filtered = countActive(filters) > 0 || !!query.trim();
  const first = s.matched === 0 && s.loading;

  return (
    <Page>
      <PageHeader
        cover={
          <span className="page-cover page-cover-box">
            {cat ? <Img src={cat.thumbnail} /> : <Skel w="100%" h="100%" r={4} />}
          </span>
        }
        title={cat?.name ?? slug.replace(/-/g, " ")}
        meta={[cat?.viewers !== undefined ? `${fmtInt(cat.viewers)} ${t(cat.viewers === 1 ? "viewer" : "viewers", "izleyici")}` : null]}
      />
      <FilterBar query={query} onQuery={setQuery} result={s} />
      {s.error && s.read === 0 ? (
        <ErrorState error={s.error} onRetry={s.retry} />
      ) : !s.loading && !s.error && s.matched === 0 ? (
        filtered ? (
          <EmptyState
            icon="sliders"
            title={t("No streams match these filters", "Bu filtrelere uyan yayın yok")}
            body={`${fmtInt(s.read)} ${t(s.read === 1 ? "stream checked." : "streams checked.", "yayına bakıldı.")}`}
          >
            <Button
              onClick={() => {
                clearFilters();
                setQuery("");
              }}
            >
              {t("Clear filters", "Filtreleri temizle")}
            </Button>
          </EmptyState>
        ) : (
          <EmptyState
            icon="tv"
            title={t("No live streams", "Şu an canlı yayın yok")}
            body={t("No one is live in this category right now.", "Bu kategoride şu an kimse yayında değil.")}
          />
        )
      ) : view === "list" ? (
        <TrackList
          cols="28px minmax(0,1fr) 110px 90px 96px"
          optional={[2]}
          head={["#", t("Stream", "Yayın"), t("Language", "Dil"), <span className="ta-r">{t("Viewers", "İzleyici")}</span>, <span className="ta-r">{t("Uptime", "Süre")}</span>]}
        >
          {first ? (
            <RowSkeletons n={10} cols={5} />
          ) : (
            s.shown.map((c, i) => (
              <TrackRow key={c.slug} tall onClick={() => navigate({ name: "channel", slug: c.slug })} onContextMenu={channelContext(c)}>
                <TrackIndex n={i + 1} />
                <span className="track-main" role="cell">
                  <TrackThumb src={c.thumbnail} />
                  <span className="track-text">
                    <span className="track-title">{c.title || c.name}</span>
                    <span className="track-sub">{c.name}</span>
                  </span>
                </span>
                <span className="track-muted" role="cell">
                  {c.language ? (LANGUAGES[c.language] ?? c.language) : t("Unknown", "Bilinmiyor")}
                </span>
                <span className="track-muted tnum ta-r" role="cell">
                  {c.viewersHidden ? t("Hidden", "Gizli") : fmtInt(c.viewers)}
                </span>
                <span className="track-muted tnum ta-r" role="cell">
                  {uptime(c.startedAt, now)}
                </span>
              </TrackRow>
            ))
          )}
        </TrackList>
      ) : (
        <div className="grid grid-video">
          {first ? <TileSkeletons n={12} /> : s.shown.map((c) => <LiveTile key={c.slug} card={c} now={now} showCategory={false} />)}
          {!first && s.loading && s.shown.length === s.matched && <TileSkeletons n={4} />}
        </div>
      )}
      {s.error && s.read > 0 && <ErrorState error={s.error} onRetry={s.retry} compact />}
      <div ref={sentinel} className="sentinel" />
    </Page>
  );
}

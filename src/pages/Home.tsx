import { Fragment, useCallback, useMemo, useState } from "react";
import { arrayOf, isStr, load, save } from "../lib/storage";
import { LivePreview } from "../ui/LivePreview";
import { ReorderHandle } from "../ui/ReorderHandle";
import { api } from "../api/commands";
import type { Category, FollowedChannel, LiveCard, Vod } from "../api/types";
import { languageLabel, LanguagePanel } from "../browse/FilterBar";
import { SMALL_AUDIENCE, smallChannels } from "../browse/smallChannels";
import { averageViewers, browse, setFilters } from "../browse/state";
import { useDiscoveryStreams } from "../browse/useStreams";
import { LANGUAGES } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery, type Query } from "../lib/query";
import { useStore } from "../lib/store";
import { useAuthReady, useMe } from "../state/auth";
import { library, useVisible, type ChannelRef } from "../state/library";
import { playVod, usePlayer, withChannel } from "../state/player";
import { navigate } from "../state/router";
import { CategoryTile, channelContext, LiveBadge, LiveTile, StreamViewers, VodTile, watchLive } from "../ui/cards";
import { Avatar, Button, Carousel, EmptyState, ErrorState, IconButton, Img, Section, SignInLine, Skel, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { Page, TileSkeletons, useFollowed } from "./shared";

function Featured({ streams }: { streams: LiveCard[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const index = Math.max(0, streams.findIndex((stream) => stream.slug === selected));
  const stream = streams[index];
  if (!stream) return null;
  const step = (dir: number) => {
    const next = (index + dir + streams.length) % streams.length;
    setSelected(streams[next].slug);
    return next;
  };
  const category = stream.category;
  return (
    <section
      className="featured-stream"
      aria-label={t("Featured streams", "Öne çıkan yayınlar")}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || streams.length < 2) return;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const next = step(event.key === "ArrowLeft" ? -1 : 1);
        if (event.target instanceof HTMLElement && event.target.classList.contains("featured-pick")) {
          event.currentTarget.querySelectorAll<HTMLButtonElement>(".featured-pick")[next].focus({ preventScroll: true });
        }
      }}
    >
      <Img className="featured-art" src={stream.thumbnail} fallback={<Avatar src={stream.avatar} name={stream.name} size={128} />} />
      <LivePreview slug={stream.slug} active ambient />
      <div className="featured-copy" aria-live="polite" aria-atomic="true">
        <div className="featured-status">
          <LiveBadge />
          <StreamViewers card={stream} />
        </div>
        <h1 dir="auto" data-tip={stream.title || undefined}>{stream.title || stream.name}</h1>
        <div className="featured-channel">
          <Avatar src={stream.avatar} name={stream.name} size={42} />
          <strong>{stream.name}</strong>
          {category && (
            <button type="button" onClick={() => navigate({ name: "category", slug: category.slug })}>
              {category.name}
            </button>
          )}
        </div>
        <Button
          className="featured-watch"
          variant="primary"
          icon="play"
          aria-label={t(`Watch ${stream.name} live`, `${stream.name} yayınını izle`)}
          onClick={() => watchLive(stream.slug)}
          onContextMenu={channelContext(stream)}
        >
          {t("Watch live", "Yayını izle")}
        </Button>
      </div>
      {streams.length > 1 && (
        <div className="featured-pager" role="group" aria-label={t("Choose stream", "Yayın seç")}>
          <IconButton icon="back" tip={t("Previous stream", "Önceki yayın")} onClick={() => step(-1)} />
          {streams.map((item, i) => (
            <button
              key={item.slug}
              type="button"
              className="featured-pick"
              aria-label={`${i + 1} / ${streams.length}: ${item.name}`}
              aria-current={i === index ? "true" : undefined}
              data-tip={item.name}
              onClick={() => setSelected(item.slug)}
            >
              <Img src={item.thumbnail} fallback={<Icon name="tv" />} />
            </button>
          ))}
          <IconButton icon="forward" tip={t("Next stream", "Sonraki yayın")} onClick={() => step(1)} />
        </div>
      )}
    </section>
  );
}

/** Leave the first row of the grid intact when Kick only returns a handful of channels. */
function splitStreams(items: LiveCard[]) {
  const featured: LiveCard[] = [];
  const popular: LiveCard[] = [];
  for (const item of items) {
    if (featured.length < 5 && item.thumbnail) featured.push(item);
    else if (popular.length < 18) popular.push(item);
    if (featured.length === 5 && popular.length === 18) break;
  }
  return { featured, popular: popular.length < 4 ? items : popular };
}

const QUICK_LANGUAGES = ["", "en", "tr"];

const shelves = {
  featured: t("Featured streams", "Öne çıkan yayınlar"),
  resume: t("Continue watching", "Kaldığın yerden"),
  popular: t("Live now", "Canlı yayınlar"),
  following: t("Live channels you follow", "Takip ettiklerin canlı"),
  small: t("Small channels", "Küçük kanallar"),
  categories: t("Popular categories", "Popüler kategoriler"),
  recent: t("Recent broadcasts", "Son yayınlar"),
};
type Shelf = keyof typeof shelves;
const defaults = Object.keys(shelves) as Shelf[];
function restoreOrder() {
  const saved = load("homeOrder", [], arrayOf(isStr)).filter((id): id is Shelf => defaults.includes(id as Shelf));
  return [...new Set([...saved, ...defaults])];
}

function StreamLanguages({ langs, order, reorder }: { langs: string[]; order: Shelf[]; reorder: (order: Shelf[]) => void }) {
  const [sort, setSort] = useState<HTMLButtonElement | null>(null);
  const sortLabel = t("Arrange Home", "Ana sayfayı düzenle");
  const closeSort = useCallback(() => setSort(null), []);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const label = t("Stream language", "Yayın dili");
  const custom = langs.length > 1 || (langs.length === 1 && !QUICK_LANGUAGES.includes(langs[0]));

  return (
    <div className="discovery-languages" role="group" aria-label={label}>
      <span><Icon name="globe" size={16} />{label}</span>
      {QUICK_LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          className="filter"
          aria-pressed={code ? langs.length === 1 && langs[0] === code : !langs.length}
          onClick={() => setFilters({ langs: code ? [code] : [] })}
        >
          {code ? LANGUAGES[code] : t("All", "Tümü")}
        </button>
      ))}
      <button
        type="button"
        className="filter"
        data-on={custom ? "" : undefined}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        {custom ? languageLabel(langs) : t("More languages", "Diğer diller")}
        <Icon name="chevronDown" size={13} />
      </button>
      <IconButton className="home-sort" icon="sort" tip={sortLabel} aria-expanded={!!sort} data-popover-anchor=""
        onClick={e => { setAnchor(null); setSort(sort ? null : e.currentTarget); }} />
      {sort && (
        <Popover anchor={sort} side="bottom" label={sortLabel} className="home-order" onClose={closeSort}>
          <h2>{sortLabel}</h2>
          {order.map((id, i) => (
            <div key={id} data-sort-row={i}>
              <ReorderHandle name={shelves[id]} index={i} count={order.length} move={to => {
                const next = order.slice();
                next.splice(i, 1);
                next.splice(to, 0, id);
                reorder(next);
              }} />
              {shelves[id]}
            </div>
          ))}
          <Button variant="quiet" onClick={() => reorder(defaults)}>{t("Reset order", "Sıralamayı sıfırla")}</Button>
        </Popover>
      )}
      {anchor && (
        <Popover anchor={anchor} side="bottom" onClose={close} label={label} className="filter-pop">
          <LanguagePanel langs={langs} />
        </Popover>
      )}
    </div>
  );
}

/** The global page only lists the top 24. Try a quieter category if the first has no matches. */
function SmallChannels({ now, shown, followed }: {
  now: number;
  shown: LiveCard[];
  followed: FollowedChannel[] | undefined;
}) {
  const visible = useVisible();
  const filters = useStore(browse, (s) => s.streamFilters);
  const me = useMe();
  const ready = useAuthReady();
  const language = useMemo(() => [...filters.langs].sort().join(","), [filters.langs]);
  const day = Math.floor(now / 86_400_000);
  const category = useMemo(() => {
    if (!filters.average && filters.min > SMALL_AUDIENCE) return;
    if (filters.follow !== "any" && (!ready || (me && !followed))) return;
    const candidates = new Set<string>();
    if (filters.follow === "only") {
      for (const ch of followed ?? []) {
        const category = ch.live?.category;
        if (category && visible.channel({ slug: ch.slug, category })) candidates.add(category.slug);
      }
    } else {
      for (const card of shown) if (card.category) candidates.add(card.category.slug);
    }
    if (!candidates.size) return;
    // The busiest categories often have no small channels on their first page.
    const skip = filters.follow !== "only" && candidates.size > 2 ? 2 : 0;
    return [...candidates][skip + day % (candidates.size - skip)];
  }, [day, filters.average, filters.min, filters.follow, ready, me, followed, visible, shown]);
  const page = useQuery(
    category ? `livestreams:${category}:${language}` : null,
    () => api.livestreams({ category, language: language || undefined }),
    60_000,
  );
  const select = useCallback((items: LiveCard[]) => smallChannels(items, filters, {
    now, query: "", average: averageViewers, followed: new Set(followed?.map((ch) => ch.slug)),
  }, visible.channel, shown), [filters, now, followed, visible, shown]);
  const first = useMemo(() => page.data && select(page.data.items), [page.data, select]);
  const categories = useQuery<Category[]>("categories", api.categoriesTop, 2 * 60_000);
  const fallback = useMemo(() => {
    if (!category || !first || first.length || filters.follow === "only") return;
    const pool = categories.data?.filter(c => c.slug !== category && visible.category(c) && c.viewers);
    if (!pool?.length) return;
    return pool[pool.length - 1 - day % Math.min(12, pool.length)].slug;
  }, [category, first, filters.follow, categories.data, visible, day]);
  const second = useQuery(
    fallback ? `livestreams:${fallback}:${language}` : null,
    () => api.livestreams({ category: fallback, language: language || undefined }),
    60_000,
  );
  const cards = useMemo(() => first?.length ? first : second.data && select(second.data.items), [first, second.data, select]);

  if (!cards?.length) return null;
  return (
    <Carousel title={t(`Small channels · ${SMALL_AUDIENCE} viewers or fewer`, `Küçük kanallar · En fazla ${SMALL_AUDIENCE} izleyici`)} className="carousel-video">
      {cards.map((card) => <LiveTile key={card.slug} card={card} now={now} />)}
    </Carousel>
  );
}

function LiveNow({ now, popular, streams }: {
  now: number; popular: LiveCard[];
  streams: Pick<Query<LiveCard[]>, "error" | "loading" | "reload"> & { langs: string[]; items: LiveCard[] | undefined };
}) {
  const [expanded, setExpanded] = useState(false);
  return (
      <Section
        className="discovery-live"
        title={t("Live now", "Canlı yayınlar")}
        right={
          <>
            <Button variant="quiet" onClick={() => navigate({ name: "categories" })}>
              {t("Browse categories", "Kategorilere göz at")} <Icon name="chevronRight" size={14} />
            </Button>
            {popular.length > 0 && (
              <Button
                className="discovery-expand"
                aria-expanded={expanded}
                aria-controls="popular-streams"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? t("Show less", "Daha az göster") : t("Show all", "Tümünü göster")}
                <Icon name="chevronDown" size={14} />
              </Button>
            )}
          </>
        }
      >
        {streams.error && <ErrorState error={streams.error} onRetry={streams.reload} compact={!!streams.items} />}
        {streams.items && !popular.length ? (
          <EmptyState icon="tv" title={t("No live streams to show", "Gösterilecek canlı yayın yok")}>
            {!!streams.langs.length && (
              <Button onClick={() => setFilters({ langs: [] })}>{t("Show all languages", "Tüm dilleri göster")}</Button>
            )}
          </EmptyState>
        ) : (
          <div className="grid grid-video" id="popular-streams" data-preview={!expanded ? "" : undefined}>
            {streams.loading ? <TileSkeletons n={18} /> : popular.map((card) => <LiveTile key={card.slug} card={card} now={now} />)}
          </div>
        )}
      </Section>
  );
}

type Broadcast = { vod: Vod; channel: ChannelRef };
type ResumeItem = Broadcast & { progress: number | null };

/** Recently watched VODs first, then the latest broadcasts of followed channels. */
function useResume(followed: FollowedChannel[] | undefined) {
  const visible = useVisible();
  const recent = useStore(library, (s) => s.recent);
  const progress = useStore(library, (s) => s.progress);
  const channels = followed?.filter(visible.channel).slice(0, 6) ?? [];
  const remote = useQuery<Broadcast[]>(
    channels.length ? `resume:${channels.map((ch) => ch.slug).join(",")}` : null,
    async () => {
      const settled = await Promise.allSettled(channels.map((ch) => api.channelVideos(ch.slug)));
      return settled.flatMap((result, i) => result.status === "fulfilled"
        ? result.value.slice(0, 3).map((vod) => ({ vod, channel: channels[i] }))
        : [],
      ).sort((a, b) => Date.parse(b.vod.startedAt) - Date.parse(a.vod.startedAt));
    },
    5 * 60_000,
  );

  const pending = new Map(remote.data?.map((item) => [item.vod.id, item]));
  const started: ResumeItem[] = [];
  const fresh: ResumeItem[] = [];
  function add({ vod, channel }: Broadcast) {
    if (!visible.channel({ slug: channel.slug, category: vod.category })) return;
    const saved = progress[vod.id];
    if (saved && saved.d > 0) {
      const pct = saved.t / saved.d;
      if (pct > 0 && pct <= 0.97) started.push({ vod, channel, progress: pct });
    } else {
      fresh.push({ vod, channel, progress: null });
    }
  }
  for (const r of recent) {
    if (r.type !== "vod") continue;
    add(pending.get(r.id) ?? {
      vod: { id: r.id, title: r.title, startedAt: r.startedAt, durationMs: r.durationMs, views: 0, category: null, thumbnail: r.thumbnail },
      channel: r.channel,
    });
    pending.delete(r.id);
  }
  for (const item of pending.values()) add(item);
  return { started, fresh, loading: remote.loading && !fresh.length };
}

function Broadcasts({ title, items, loading }: { title: string; items: ResumeItem[]; loading?: boolean }) {
  const current = usePlayer((s) => (s.source?.kind === "vod" ? s.source.vod.id : null));
  if (!loading && !items.length) return null;
  return (
    <Carousel title={title} className="carousel-video">
      {loading ? <TileSkeletons n={6} /> : items.map(({ vod, channel, progress }) => (
        <VodTile
          key={vod.id}
          vod={vod}
          channel={channel}
          progress={progress}
          current={current === vod.id}
          onPlay={() => void withChannel(channel.slug, (ch) => {
            void playVod(ch, vod);
            navigate({ name: "channel", slug: ch.slug });
          })}
        />
      ))}
    </Carousel>
  );
}

export function Home() {
  const [order, setOrder] = useState(restoreOrder);
  const streams = useDiscoveryStreams();
  const { featured, popular } = useMemo(() => splitStreams(streams.items ?? []), [streams.items]);
  const shown = useMemo(() => featured.concat(popular), [featured, popular]);
  const visible = useVisible();
  const me = useMe();
  const ready = useAuthReady();
  const now = useNow();
  const followed = useFollowed();
  const cats = useQuery<Category[]>("categories", api.categoriesTop, 2 * 60_000);
  const categories = cats.data?.filter(visible.category).slice(0, 20);
  const liveFollowed = followed.data?.flatMap((ch) => ch.live && visible.channel({ slug: ch.slug, category: ch.live.category })
    ? [{ slug: ch.slug, name: ch.name, avatar: ch.avatar, ...ch.live }]
    : [],
  );
  const { started, fresh, loading } = useResume(followed.data);
  const sections = {
    featured: streams.loading ? <Skel h="var(--hero-height)" r={12} /> : <Featured streams={featured} />,
    popular: <LiveNow now={now} streams={streams} popular={popular} />,
    small: !!shown.length && <SmallChannels now={now} shown={shown} followed={followed.data} />,
    resume: <Broadcasts title={shelves.resume} items={started} />,
    recent: <Broadcasts title={shelves.recent} items={fresh} loading={loading} />,
    following: <>
        {me && (followed.loading || !!liveFollowed?.length) && (
          <Carousel title={t("Live channels you follow", "Takip ettiklerin canlı")} className="carousel-video">
            {followed.loading ? <TileSkeletons n={6} /> : liveFollowed?.map((card) => <LiveTile key={card.slug} card={card} now={now} />)}
          </Carousel>
        )}
        {me && followed.error && <ErrorState error={followed.error} onRetry={followed.reload} compact />}
        {ready && !me && <SignInLine text={t("Sign in to see the channels you follow here.", "Takip ettiğin kanalları burada görmek için giriş yap.")} />}
    </>,
    categories: <>
        {(cats.loading || !!categories?.length) && (
          <Carousel title={t("Popular categories", "Popüler kategoriler")} className="carousel-box">
            {categories ? categories.map((c) => <CategoryTile key={c.id} category={c} />) : <TileSkeletons n={12} box />}
          </Carousel>
        )}
        {cats.error && <ErrorState error={cats.error} onRetry={cats.reload} compact />}
    </>,
  };
  return (
    <Page wide>
      <div className="discovery">
        <StreamLanguages langs={streams.langs} order={order} reorder={next => {
          setOrder(next);
          save("homeOrder", next);
        }} />
        {order.map(id => <Fragment key={id}>{sections[id]}</Fragment>)}
      </div>
    </Page>
  );
}

import { api } from "../api/commands";
import type { SearchChannel, SearchResult } from "../api/types";
import { fmtCompact } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { addSearch, library, removeSearch } from "../state/library";
import { navigate, replaceRoute } from "../state/router";
import { CategoryTile, channelContext } from "../ui/cards";
import { Avatar, EmptyState, ErrorState, Section, Skel, Verified } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Page, TileSkeletons } from "./shared";

/** One channel in the results; the best match gets a larger card of its own. */
function ChannelHit({ c, top, onOpen }: { c: SearchChannel; top: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      className={`search-hit${top ? " search-top" : ""}`}
      data-live={c.isLive ? "" : undefined}
      onClick={onOpen}
      onContextMenu={channelContext(c)}
    >
      <Avatar src={c.avatar} name={c.name} size={top ? 88 : 48} onAir={c.isLive} />
      <span className="search-hit-text">
        {top && <span className="search-kicker">{t("Top result", "En iyi eşleşme")}</span>}
        <span className="search-hit-name">
          <span>{c.name}</span>
          {c.verified && <Verified size={top ? 16 : 12} />}
        </span>
        <span className="search-hit-meta">
          {c.isLive ? <span className="search-live">{t("LIVE", "CANLI")}</span> : <span>{t("Offline", "Çevrimdışı")}</span>}
          <span className="tnum"><Icon name="users" size={13} />{t(`${fmtCompact(c.followers)} ${c.followers === 1 ? "follower" : "followers"}`, `${fmtCompact(c.followers)} takipçi`)}</span>
        </span>
      </span>
      <span className="search-go">
        <Icon name={c.isLive ? "play" : "forward"} size={14} />
        {top && (c.isLive ? t("Watch", "İzle") : t("Open", "Aç"))}
      </span>
    </button>
  );
}

/** The query lives in the page's address; the command bar writes it while you type. */
export function Search({ q = "" }: { q?: string }) {
  const searches = useStore(library, (s) => s.searches);
  const res = useQuery<SearchResult>(q.length >= 2 ? `search:${q.toLowerCase()}` : null, () => api.search(q), 60_000);
  const open = (slug: string) => {
    addSearch(q);
    navigate({ name: "channel", slug });
  };

  return (
    <Page>
      {q.length < 2 ? (
        searches.length > 0 ? (
          <Section title={t("Recent searches", "Son aramalar")}>
            <div className="chips">
              {searches.map((s) => (
                <span key={s} className="chip">
                  <button type="button" onClick={() => replaceRoute({ name: "search", q: s })}>
                    <Icon name="history" size={13} />
                    {s}
                  </button>
                  <button type="button" className="chip-x" aria-label={t(`Remove ${s} from recent searches`, `${s} aramasını sil`)} onClick={() => removeSearch(s)}>
                    <Icon name="x" size={10} />
                  </button>
                </span>
              ))}
            </div>
          </Section>
        ) : (
          <EmptyState
            icon="search"
            title={t("What would you like to watch?", "Ne izlemek istersin?")}
            body={t("Enter a channel name or category to see results as you type.", "Kanal adı ya da kategori yaz; sonuçlar yazarken gelir.")}
          />
        )
      ) : res.error && !res.data ? (
        <ErrorState error={res.error} onRetry={res.reload} />
      ) : res.data && res.data.channels.length === 0 && res.data.categories.length === 0 ? (
        <EmptyState
          icon="search"
          title={t(`No results for "${q}"`, `"${q}" için sonuç yok`)}
          body={t("Check the spelling or try a shorter search.", "Yazımı kontrol et ya da daha kısa bir arama dene.")}
        />
      ) : (
        <div className="search-results" data-stale={res.loading && !!res.data ? "" : undefined}>
          {(!res.data || res.data.channels.length > 0) && (
            <Section title={t("Channels", "Kanallar")}>
              {!res.data ? (
                <div className="search-channels">
                  {[0, 1, 2, 3, 4, 5].map((i) => <Skel key={i} w="100%" h={i ? 74 : 134} r={12} className={i ? undefined : "search-top"} />)}
                </div>
              ) : (
                <div className="search-channels">
                  {res.data.channels.slice(0, 11).map((c, i) => (
                    <ChannelHit key={c.slug} c={c} top={i === 0} onOpen={() => open(c.slug)} />
                  ))}
                </div>
              )}
            </Section>
          )}
          {(!res.data || res.data.categories.length > 0) && (
            <Section title={t("Categories", "Kategoriler")}>
              <div className="grid grid-box">
                {res.data ? (
                  res.data.categories.slice(0, 12).map((c) => (
                    <span key={c.id} className="contents" onClickCapture={() => addSearch(q)}>
                      <CategoryTile category={c} />
                    </span>
                  ))
                ) : (
                  <TileSkeletons n={6} box />
                )}
              </div>
            </Section>
          )}
        </div>
      )}
    </Page>
  );
}

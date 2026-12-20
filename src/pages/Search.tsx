import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api/commands";
import type { SearchChannel, SearchResult } from "../api/types";
import { fmtCompact } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { addSearch, library, removeSearch } from "../state/library";
import { navigate, replaceRoute, useEntry } from "../state/router";
import { CategoryTile, channelContext } from "../ui/cards";
import { Avatar, EmptyState, ErrorState, Section, Skel, Verified } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Page, TileSkeletons } from "./shared";

// The page owns the active editor so the query, results and keyboard selection stay in sync.
// The header can unmount independently when entering theater mode.
const searchSlot = createStore({ target: null as HTMLDivElement | null });
const setSlot = (target: HTMLDivElement | null) => searchSlot.set({ target });

function SearchField({ q, setQ, submit, active }: {
  q: string;
  setQ: (value: string) => void;
  submit: () => void;
  active?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const label = t("Search channels or categories", "Kanal ya da kategori ara");
  return (
    <form
      role="search"
      className="rk-search"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
        input.current?.focus();
      }}
    >
      <button type="submit" aria-label={t("Search", "Ara")}>
        <Icon name="search" size={20} />
      </button>
      <input
        id="global-search"
        ref={input}
        autoFocus={active}
        value={q}
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.nativeEvent.isComposing) {
            e.stopPropagation();
            if (q) setQ("");
            else e.currentTarget.blur();
          }
        }}
      />
      {q ? (
        <button
          type="button"
          aria-label={t("Clear search", "Aramayı temizle")}
          onClick={() => {
            setQ("");
            input.current?.focus();
          }}
        >
          <Icon name="x" size={15} />
        </button>
      ) : (
        <label htmlFor="global-search"><kbd>Ctrl K</kbd></label>
      )}
    </form>
  );
}

function StartSearch() {
  const [q, setQ] = useState("");
  return <SearchField q={q} setQ={setQ} submit={() => navigate({ name: "search", q: q.trim() || undefined })} />;
}

export function SearchHeader() {
  const entry = useEntry();
  return (
    <div className="rk-search-slot" ref={setSlot}>
      {entry.route.name !== "search" && <StartSearch key={entry.key} />}
    </div>
  );
}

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

export function Search({ q: initial }: { q?: string }) {
  const [q, setQ] = useState(initial ?? "");
  const [debounced, setDebounced] = useState(q.trim());
  const target = useStore(searchSlot, (s) => s.target);
  const searches = useStore(library, (s) => s.searches);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(q.trim()), 220);
    return () => window.clearTimeout(id);
  }, [q]);

  // Keep the query in history so Back returns to the same results.
  useEffect(() => {
    if (debounced !== (initial ?? "")) replaceRoute({ name: "search", q: debounced || undefined });
  }, [debounced, initial]);

  const res = useQuery<SearchResult>(debounced.length >= 2 ? `search:${debounced.toLowerCase()}` : null, () => api.search(debounced), 60_000);
  const typing = q.trim() !== debounced;

  const open = (slug: string) => {
    addSearch(debounced);
    navigate({ name: "channel", slug });
  };

  return (
    <Page>
      {target && createPortal(
        <SearchField
          active
          q={q}
          setQ={setQ}
          submit={() => {
            if (typing) setDebounced(q.trim());
            else if (res.data?.channels[0]) open(res.data.channels[0].slug);
          }}
        />,
        target,
      )}

      {debounced.length < 2 ? (
        searches.length > 0 ? (
          <Section title={t("Recent searches", "Son aramalar")}>
            <div className="chips">
              {searches.map((s) => (
                <span key={s} className="chip">
                  <button type="button" onClick={() => setQ(s)}>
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
      ) : res.data && res.data.channels.length === 0 && res.data.categories.length === 0 && !typing ? (
        <EmptyState
          icon="search"
          title={t(`No results for "${debounced}"`, `"${debounced}" için sonuç yok`)}
          body={t("Check the spelling or try a shorter search.", "Yazımı kontrol et ya da daha kısa bir arama dene.")}
        />
      ) : (
        <div className="search-results" data-stale={typing || (res.loading && !!res.data) ? "" : undefined}>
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
                    <span key={c.id} className="contents" onClickCapture={() => addSearch(debounced)}>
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

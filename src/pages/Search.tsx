import { useEffect, useRef, useState } from "react";
import { api } from "../api/commands";
import type { SearchResult } from "../api/types";
import { fmtCompact } from "../lib/format";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { addSearch, library, removeSearch } from "../state/library";
import { navigate, replaceRoute } from "../state/router";
import { CategoryTile, channelContext, TrackIndex, TrackList, TrackRow } from "../ui/cards";
import { Avatar, EmptyState, ErrorState, LiveDot, Section, Verified } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Page, RowSkeletons, TileSkeletons } from "./shared";

export function Search({ q: initial }: { q?: string }) {
  const [q, setQ] = useState(initial ?? "");
  const [debounced, setDebounced] = useState(q.trim());
  const input = useRef<HTMLInputElement>(null);
  const searches = useStore(library, (s) => s.searches);

  useEffect(() => {
    input.current?.focus();
  }, []);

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
      <label className="search-field">
        <Icon name="search" size={16} />
        <input
          ref={input}
          value={q}
          placeholder="Kanal ya da kategori ara"
          spellCheck={false}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && q) {
              e.stopPropagation();
              setQ("");
            }
            if (e.key === "Enter" && res.data?.channels[0]) open(res.data.channels[0].slug);
          }}
        />
        {q && (
          <button type="button" className="search-clear" aria-label="Temizle" onClick={() => (setQ(""), input.current?.focus())}>
            <Icon name="x" size={12} />
          </button>
        )}
      </label>

      {debounced.length < 2 ? (
        searches.length > 0 ? (
          <Section title="Son aramalar">
            <div className="chips">
              {searches.map((s) => (
                <span key={s} className="chip">
                  <button type="button" onClick={() => setQ(s)}>
                    {s}
                  </button>
                  <button type="button" className="chip-x" aria-label={`${s} aramasını sil`} onClick={() => removeSearch(s)}>
                    <Icon name="x" size={10} />
                  </button>
                </span>
              ))}
            </div>
          </Section>
        ) : (
          <EmptyState icon="search" title="Ne izlemek istersin?" body="Kanal adı ya da kategori yaz; sonuçlar yazarken gelir." />
        )
      ) : res.error && !res.data ? (
        <ErrorState error={res.error} onRetry={res.reload} />
      ) : res.data && res.data.channels.length === 0 && res.data.categories.length === 0 && !typing ? (
        <EmptyState icon="search" title={`"${debounced}" için sonuç yok`} body="Yazımı kontrol et ya da daha kısa bir arama dene." />
      ) : (
        <div className="search-results" data-stale={typing || (res.loading && !!res.data) ? "" : undefined}>
          {(!res.data || res.data.channels.length > 0) && (
            <Section title="Kanallar">
              <TrackList cols="28px minmax(0,1fr) 120px 90px" head={["#", "Kanal", "Durum", <span className="ta-r">Takipçi</span>]}>
                {!res.data ? (
                  <RowSkeletons n={5} cols={4} />
                ) : (
                  res.data.channels.slice(0, 10).map((c, i) => (
                    <TrackRow key={c.slug} tall onClick={() => open(c.slug)} onContextMenu={channelContext(c)}>
                      <TrackIndex n={i + 1} />
                      <span className="track-main" role="cell">
                        <Avatar src={c.avatar} name={c.name} size={28} />
                        <span className="track-text">
                          <span className="track-title">
                            {c.name}
                            {c.verified && <Verified size={12} />}
                          </span>
                          <span className="track-sub">kick.com/{c.slug}</span>
                        </span>
                      </span>
                      <span className="track-muted" role="cell">
                        {c.isLive ? (
                          <>
                            <LiveDot /> Canlı
                          </>
                        ) : (
                          "Çevrimdışı"
                        )}
                      </span>
                      <span className="track-muted tnum ta-r" role="cell">
                        {fmtCompact(c.followers)}
                      </span>
                    </TrackRow>
                  ))
                )}
              </TrackList>
            </Section>
          )}
          {(!res.data || res.data.categories.length > 0) && (
            <Section title="Kategoriler">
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

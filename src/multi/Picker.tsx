import { useEffect, useState } from "react";
import { api } from "../api/commands";
import type { SearchResult } from "../api/types";
import { SearchInput } from "../browse/FilterBar";
import { useDiscoveryStreams } from "../browse/useStreams";
import { fmtCompact } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useFollowed } from "../pages/shared";
import type { ChannelRef } from "../state/library";
import { Avatar, Skel } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { addToMulti, MAX_TILES, removeFromMulti, useMulti } from "./state";

type Row = { channel: ChannelRef; note: string; viewers: number | null; live: boolean };

/** Live channels to add: the ones you follow first, then popular ones, or whatever is searched for. */
export function PickList({ limit = 40 }: { limit?: number }) {
  const [q, setQ] = useState("");
  const [find, setFind] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setFind(q.trim()), 250);
    return () => window.clearTimeout(id);
  }, [q]);
  const list = useMulti((s) => s.list);
  const followed = useFollowed();
  const popular = useDiscoveryStreams(true);
  const searching = find.length >= 2;
  const found = useQuery<SearchResult>(searching ? `search:${find.toLowerCase()}` : null, () => api.search(find), 60_000);

  const rows: Row[] = [];
  if (searching) {
    // Offline channels can be added too: their stream starts when they go live.
    for (const c of found.data?.channels ?? [])
      rows.push({ channel: c, note: c.isLive ? t("Live", "Canlı") : t("Offline", "Çevrimdışı"), viewers: null, live: c.isLive });
    rows.sort((a, b) => Number(b.live) - Number(a.live));
  } else {
    const seen = new Set<string>();
    for (const c of followed.data ?? []) {
      if (!c.live) continue;
      seen.add(c.slug);
      rows.push({ channel: c, note: c.live.category?.name ?? c.live.title, viewers: c.live.viewers, live: true });
    }
    for (const c of popular.items ?? []) {
      if (!seen.has(c.slug)) rows.push({ channel: c, note: c.category?.name ?? c.title, viewers: c.viewersHidden ? null : c.viewers, live: true });
    }
  }
  const loading = searching ? found.loading : !rows.length && (followed.loading || popular.loading);
  const full = list.length >= MAX_TILES;
  return (
    <div className="pick">
      <SearchInput value={q} placeholder={t("Find a channel", "Kanal bul")} onChange={setQ} />
      {full && (
        <p className="field-hint">
          {t(`All ${MAX_TILES} places are taken. Remove a stream to add another.`, `${MAX_TILES} yerin hepsi dolu. Yenisi için bir yayını çıkar.`)}
        </p>
      )}
      <div className="pick-list">
        {loading && [0, 1, 2, 3].map((i) => <Skel key={i} w="100%" h={48} r={8} />)}
        {!loading && !rows.length && (
          <p className="field-hint">
            {searching
              ? t(`No channel matches "${find}"`, `"${find}" ile eşleşen kanal yok`)
              : t("No live channel to show right now.", "Şu an gösterilecek canlı kanal yok.")}
          </p>
        )}
        {rows.slice(0, limit).map(({ channel, note, viewers, live }) => {
          const on = list.some((c) => c.slug === channel.slug);
          return (
            <button
              key={channel.slug}
              type="button"
              className="pick-row"
              aria-pressed={on}
              disabled={full && !on}
              onClick={() => (on ? removeFromMulti(channel.slug) : addToMulti(channel))}
            >
              <Avatar src={channel.avatar} name={channel.name} size={32} live={live} />
              <span className="pick-text">
                <strong>{channel.name}</strong>
                <span>{note}</span>
              </span>
              {viewers !== null && <span className="pick-count tnum">{fmtCompact(viewers)}</span>}
              <span className="pick-mark"><Icon name={on ? "check" : "plus"} size={14} /></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Picker({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  return (
    <Popover anchor={anchor} side="bottom" className="pick-pop" label={t("Add a stream", "Yayın ekle")} onClose={onClose}>
      <PickList />
    </Popover>
  );
}

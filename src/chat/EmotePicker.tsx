import { useEffect, useMemo, useRef, useState } from "react";
import type { Emote, EmoteSet } from "../api/types";
import type { ApiError } from "../api/commands";
import { t } from "../lib/i18n";
import { arrayOf, isNum, load, save } from "../lib/storage";
import { ErrorState, Skel } from "../ui/common";
import { GlassLens } from "../ui/Glass";
import { Icon } from "../ui/Icon";

const favoritesLabel = t("Favorites", "Favoriler");
const recentLabel = t("Recently used", "Son kullanılanlar");
const searchLabel = t("Search emotes", "Emote ara");
const tabs = [
  ["all", t("All", "Tümü")],
  ["favorites", favoritesLabel],
  ["recent", recentLabel],
] as const;

export function EmotePicker({ sets, error, onRetry, onPick, onClose, anchor, initialTab }: {
  initialTab: "all" | "favorites";
  sets: EmoteSet[] | undefined;
  error: ApiError | null;
  onRetry: () => void;
  onPick: (e: Emote) => void;
  onClose: () => void;
  anchor: HTMLElement | null;
}) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<typeof tabs[number][0]>(initialTab);
  const [favorites, setFavorites] = useState(() => load<number[]>("favoriteEmotes", [], arrayOf(isNum)));
  const [recent] = useState(() => load<number[]>("recentEmotes", [], arrayOf(isNum)));
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    const down = (e: PointerEvent) => {
      const t = e.target instanceof Node ? e.target : null;
      if (t && (ref.current?.contains(t) || anchor?.contains(t))) return;
      onClose();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [onClose, anchor]);

  useEffect(() => { scroll.current?.scrollTo(0, 0); }, [tab, q]);

  // Resolve saved ids against this room's catalog, not stale URLs from another channel.
  const catalog = useMemo(() => {
    const byId = new Map<number, Emote>();
    for (const set of sets ?? []) for (const e of set.emotes) byId.set(e.id, e);
    return byId;
  }, [sets]);
  const starred = useMemo(() => new Set(favorites), [favorites]);
  const needle = q.trim().toLowerCase();
  const groups = useMemo(() => {
    const collect = (ids: number[]) => ids.map(id => catalog.get(id)).filter((e): e is Emote => !!e);
    // The viewer's own prizes sit right under what they last used; Kick sends them at the very end.
    const mine = (s: EmoteSet) => !s.owner && s.name === "Collectibles";
    const all = [...(sets ?? [])].sort((a, b) => Number(mine(b)) - Number(mine(a)))
      .map(s => ({ name: mine(s) ? t("Your collection", "Koleksiyonun") : s.owner || s.name, emotes: s.emotes }));
    const fav = { name: favoritesLabel, emotes: collect(favorites) };
    const sections = tab === "favorites" ? [fav] : tab === "recent"
      ? [{ name: recentLabel, emotes: collect(recent) }]
      : needle ? all : [fav, { name: recentLabel, emotes: collect(recent).filter(e => !starred.has(e.id)) }, ...all];
    return sections.map(s => ({ ...s, emotes: needle ? s.emotes.filter(e => e.name.toLowerCase().includes(needle)) : s.emotes }))
      .filter(s => s.emotes.length);
  }, [sets, catalog, favorites, starred, recent, tab, needle]);

  function toggle(id: number) {
    const next = starred.has(id) ? favorites.filter(n => n !== id) : [id, ...favorites];
    save("favoriteEmotes", next);
    setFavorites(next);
  }
  function pick(e: Emote) {
    save("recentEmotes", [e.id, ...recent.filter(id => id !== e.id)].slice(0, 32));
    onPick(e);
  }

  return (
    <div ref={ref} className="emote-picker glass" role="dialog" aria-label={t("Choose an emote", "Emote seç")} onKeyDown={e => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        anchor?.focus();
      }
    }}>
      <div className="emote-search">
        <Icon name="search" size={14} />
        <input ref={input} placeholder={searchLabel} aria-label={searchLabel} value={q} spellCheck={false}
          onChange={e => setQ(e.target.value)} onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && groups[0]) {
              e.preventDefault();
              pick(groups[0].emotes[0]);
            }
          }} />
        {q && <button type="button" aria-label={t("Clear search", "Aramayı temizle")} onClick={() => { setQ(""); input.current?.focus(); }}><Icon name="x" size={12} /></button>}
      </div>
      <div className="emote-tabs">
        {tabs.map(([id, label]) => <button type="button" key={id} aria-label={label} aria-pressed={tab === id} onClick={() => setTab(id)}>
          {id !== "all" && <Icon name={id === "favorites" ? "heart" : "clock"} size={13} />}
          {id === "recent" ? t("Recent", "Son") : label}
        </button>)}
      </div>
      <div className="emote-scroll" ref={scroll}>
        {error ? <ErrorState error={error} onRetry={onRetry} compact /> : !sets ? (
          <div className="emote-grid">{Array.from({ length: 20 }, (_, i) => <Skel key={i} w={32} h={32} r={6} />)}</div>
        ) : !groups.length ? (
          <div className="emote-empty">
            {needle ? t("No matching emotes", "Eşleşen emote yok")
              : tab === "favorites" ? t("Click the heart on an emote to add it to favorites.", "Favorilere eklemek için emote’un kalbine tıkla.")
              : tab === "recent" ? t("Emotes you pick appear here.", "Seçtiğin emote’lar burada görünür.")
              : t("This channel has no emotes.", "Bu kanalda emote yok.")}
          </div>
        ) : groups.map(({ name, emotes }) => (
          <section key={name} className="emote-set">
            <h3>{name}<span>{emotes.length}</span></h3>
            <div className="emote-grid">
              {emotes.map(e => {
                const active = starred.has(e.id);
                const action = active ? t("Remove from favorites", "Favorilerden çıkar") : t("Add to favorites", "Favorilere ekle");
                return <div className="emote-cell" key={e.id} onContextMenu={ev => { ev.preventDefault(); toggle(e.id); }}>
                  <button type="button" className="emote-btn" data-locked={e.subscribersOnly ? "" : undefined}
                    data-tip={e.subscribersOnly ? `${e.name} · ${t("subscribers only", "abonelere özel")}` : e.name} onClick={() => pick(e)}>
                    <img src={e.src} alt={e.name} loading="lazy" decoding="async" draggable={false} />
                  </button>
                  <button type="button" className="emote-fav" aria-label={`${action}: ${e.name}`} data-tip={action} aria-pressed={active} onClick={() => toggle(e.id)}>
                    <Icon name={active ? "heartFill" : "heart"} size={12} />
                  </button>
                </div>;
              })}
            </div>
          </section>
        ))}
      </div>
      <GlassLens />
    </div>
  );
}

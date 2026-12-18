import { useEffect, useMemo, useRef, useState } from "react";
import type { Emote, EmoteSet } from "../api/types";
import type { ApiError } from "../api/commands";
import { arrayOf, isNum, load, save } from "../lib/storage";
import { ErrorState, Skel } from "../ui/common";
import { Icon } from "../ui/Icon";

const tabs = ["Tümü", "Favoriler", "Son kullanılanlar"] as const;

export function EmotePicker({ sets, error, onRetry, onPick, onClose, anchor }: {
  sets: EmoteSet[] | undefined;
  error: ApiError | null;
  onRetry: () => void;
  onPick: (e: Emote) => void;
  onClose: () => void;
  anchor: HTMLElement | null;
}) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<typeof tabs[number]>("Tümü");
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
    const all = (sets ?? []).map(s => ({ name: s.owner || s.name, emotes: s.emotes }));
    const fav = { name: "Favoriler", emotes: collect(favorites) };
    const sections = tab === "Favoriler" ? [fav] : tab === "Son kullanılanlar"
      ? [{ name: tab, emotes: collect(recent) }]
      : needle ? all : [fav, ...all];
    return sections.map(s => ({ ...s, emotes: needle ? s.emotes.filter(e => e.name.toLowerCase().includes(needle)) : s.emotes }))
      .filter(s => s.emotes.length);
  }, [sets, catalog, favorites, recent, tab, needle]);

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
    <div ref={ref} className="emote-picker" role="dialog" aria-label="Emote seç" onKeyDown={e => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        anchor?.focus();
      }
    }}>
      <div className="emote-search">
        <Icon name="search" size={14} />
        <input ref={input} placeholder="Emote ara" aria-label="Emote ara" value={q} spellCheck={false}
          onChange={e => setQ(e.target.value)} onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && groups[0]) {
              e.preventDefault();
              pick(groups[0].emotes[0]);
            }
          }} />
        {q && <button type="button" aria-label="Aramayı temizle" onClick={() => { setQ(""); input.current?.focus(); }}><Icon name="x" size={12} /></button>}
      </div>
      <div className="emote-tabs">
        {tabs.map(name => <button type="button" key={name} aria-label={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
          {name !== "Tümü" && <Icon name={name === "Favoriler" ? "heart" : "clock"} size={13} />}
          {name === "Son kullanılanlar" ? "Son" : name}
        </button>)}
      </div>
      <div className="emote-scroll" ref={scroll}>
        {error ? <ErrorState error={error} onRetry={onRetry} compact /> : !sets ? (
          <div className="emote-grid">{Array.from({ length: 20 }, (_, i) => <Skel key={i} w={32} h={32} r={6} />)}</div>
        ) : !groups.length ? (
          <div className="emote-empty">{needle ? "Eşleşen emote yok" : tab === "Favoriler" ? "Favorilere eklemek için emote’un kalbine tıkla." : tab === "Son kullanılanlar" ? "Seçtiğin emote’lar burada görünür." : "Bu kanalda emote yok."}</div>
        ) : groups.map(({ name, emotes }) => (
          <section key={name} className="emote-set">
            <h3>{name}<span>{emotes.length}</span></h3>
            <div className="emote-grid">
              {emotes.map(e => {
                const active = starred.has(e.id);
                const action = active ? "Favorilerden çıkar" : "Favorilere ekle";
                return <div className="emote-cell" key={e.id} onContextMenu={ev => { ev.preventDefault(); toggle(e.id); }}>
                  <button type="button" className="emote-btn" data-locked={e.subscribersOnly ? "" : undefined}
                    data-tip={e.subscribersOnly ? `${e.name} · abonelere özel` : e.name} onClick={() => pick(e)}>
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
    </div>
  );
}

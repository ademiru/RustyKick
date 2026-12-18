import { useEffect, useMemo, useRef, useState } from "react";
import type { Emote, EmoteSet } from "../api/types";
import type { ApiError } from "../api/commands";
import { ErrorState, Skel } from "../ui/common";

export function EmotePicker({
  sets,
  error,
  onRetry,
  onPick,
  onClose,
  anchor,
}: {
  sets: EmoteSet[] | undefined;
  error: ApiError | null;
  onRetry: () => void;
  onPick: (e: Emote) => void;
  onClose: () => void;
  anchor: HTMLElement | null;
}) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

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

  const filtered = useMemo(() => {
    if (!sets) return [];
    const needle = q.trim().toLowerCase();
    return sets
      .map((s) => ({ ...s, emotes: needle ? s.emotes.filter((e) => e.name.toLowerCase().includes(needle)) : s.emotes }))
      .filter((s) => s.emotes.length > 0);
  }, [sets, q]);

  return (
    <div
      ref={ref}
      className="emote-picker"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <input
        ref={input}
        className="emote-search"
        placeholder="Emote ara"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        spellCheck={false}
      />
      <div className="emote-scroll">
        {error ? (
          <ErrorState error={error} onRetry={onRetry} compact />
        ) : !sets ? (
          <div className="emote-grid">
            {Array.from({ length: 24 }, (_, i) => (
              <Skel key={i} w={32} h={32} r={6} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="emote-empty">{q ? "Eşleşen emote yok" : "Bu kanalın emote'u yok"}</div>
        ) : (
          filtered.map((s) => (
            <section key={`${s.name}-${s.owner ?? ""}`} className="emote-set">
              <h3>{s.owner ? `${s.owner}` : s.name}</h3>
              <div className="emote-grid">
                {s.emotes.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className="emote-btn"
                    data-locked={e.subscribersOnly ? "" : undefined}
                    data-tip={e.subscribersOnly ? `${e.name} · abonelere özel` : e.name}
                    onClick={() => onPick(e)}
                  >
                    <img src={e.src} alt={e.name} loading="lazy" decoding="async" draggable={false} />
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

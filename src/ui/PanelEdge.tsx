import { useLayoutEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";
import { prefs, VIEW_DEFAULTS, type Side } from "../state/prefs";

/** Preview widths locally while dragging; save only on release. */
export function PanelEdge({ panel, side }: { panel: "sidebar" | "chat"; side: Side }) {
  const chat = panel === "chat";
  const min = chat ? 260 : 196;
  const max = chat ? 640 : 340;
  const clamp = (width: number) => Math.max(min, Math.min(max, Math.round(width)));
  const commit = (width: number) => prefs.set(chat ? { chatWidth: width } : { sidebarWidth: width });
  const reset = () => commit(chat ? 0 : VIEW_DEFAULTS.sidebarWidth);
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<number>();
  useLayoutEffect(() => {
    const parent = ref.current!.parentElement!;
    const observer = new ResizeObserver(() => setSize(parent.offsetWidth));
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  const direction = side === "left" ? 1 : -1;
  const label = chat ? t("Chat width", "Sohbet genişliği") : t("Sidebar width", "Kenar çubuğu genişliği");
  return <div ref={ref} className={`${panel}-edge`} role="separator" aria-orientation="vertical" tabIndex={0}
    aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={size}
    data-tip={t(`${label} · Double-click to reset`, `${label} · Sıfırlamak için çift tıkla`)} data-tip-key="← →"
    onDoubleClick={reset}
    onKeyDown={e => {
      if (e.altKey || e.ctrlKey) return;
      if (e.key === "Enter") reset();
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        commit(clamp(e.currentTarget.parentElement!.offsetWidth + direction * (e.key === "ArrowRight" ? 10 : -10)));
      } else return;
      e.preventDefault();
    }}
    onPointerDown={e => {
      if (e.button !== 0 || !e.isPrimary) return;
      const edge = e.currentTarget;
      const parent = edge.parentElement!;
      const width = parent.offsetWidth;
      const scale = parent.getBoundingClientRect().width / width;
      let next = width;
      const move = (ev: PointerEvent) => {
        next = clamp(width + direction * (ev.clientX - e.clientX) / scale);
        parent.style.width = `${next}px`;
      };
      edge.setPointerCapture(e.pointerId);
      edge.addEventListener("pointermove", move);
      edge.addEventListener("lostpointercapture", () => {
        edge.removeEventListener("pointermove", move);
        parent.style.removeProperty("width");
        if (width !== next) commit(next);
      }, { once: true });
    }} />;
}

import { useLayoutEffect, useRef, useState } from "react";
import { usePlayer } from "../state/player";
import { prefs, usePref, VIEW_DEFAULTS, type MiniDock } from "../state/prefs";
import { PlayerBar } from "./PlayerBar";
import { VideoSurface } from "./VideoSurface";

const EDGE = 8;
const MIN_W = 240;
const DRAG_PX = 4;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, v), Math.max(lo, hi));

/** Distances from the window's right and bottom edges; growing then goes up and to the left. */
type Box = { r: number; b: number; w: number };

function fit({ r, b, w }: Box, top: number): Box {
  const width = clamp(w, MIN_W, Math.min(innerWidth * 0.7, ((innerHeight - top - 2 * EDGE) * 16) / 9));
  return {
    w: width,
    r: clamp(r, EDGE, innerWidth - width - EDGE),
    b: clamp(b, EDGE, innerHeight - top - EDGE - (width * 9) / 16),
  };
}

/** The place kept for a docked player, or null when chat or the full sidebar is not on screen. */
function dockBox(dock: MiniDock): Box | null {
  const host = dock === "float" ? null
    : document.querySelector(dock === "chat" ? ".body > .chat:not([data-overlay])" : ".rail-wrap:not([data-compact])");
  if (!host) return null;
  const rect = host.getBoundingClientRect();
  const body = host.parentElement!.getBoundingClientRect();
  if (dock === "chat") return { r: innerWidth - rect.right, b: innerHeight - body.top - (rect.width * 9) / 16, w: rect.width };
  return { r: innerWidth - rect.right + EDGE, b: innerHeight - body.bottom + EDGE, w: rect.width - 2 * EDGE };
}

/** 16:9 player while browsing away from the stage: docked above chat or under the sidebar, or dragged anywhere. */
export function MiniPlayer() {
  const source = usePlayer((s) => s.source);
  const shown = usePlayer((s) => s.slot === "mini");
  const saved = usePref("miniBox");
  const width = usePref("miniWidth");
  const dock = usePref("miniDock");
  const chatSide = usePref("chatSide");
  const [live, setLive] = useState<Box | null>(null);
  const [corner, setCorner] = useState({ right: 0, top: 0, width: 0, slot: null as Box | null });
  const moved = useRef(false);

  // Follow the actual content corner as chat, navigation and window dimensions change.
  useLayoutEffect(() => {
    if (!shown) return;
    const page = document.querySelector(".island")!;
    const measure = () => {
      const rect = page.getBoundingClientRect();
      setCorner({ right: innerWidth - rect.right, top: rect.top, width: rect.width, slot: dockBox(dock) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(page);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [shown, dock, chatSide]);
  useLayoutEffect(() => setLive(null), [source?.channel.slug]);

  // Picked up, the player leaves its place and chat or the sidebar takes the room back.
  const slot = shown && !live ? corner.slot : null;
  const height = slot && Math.round((slot.w * 9) / 16);
  useLayoutEffect(() => {
    if (!height) return;
    const root = document.documentElement;
    root.dataset.miniDock = dock;
    root.style.setProperty("--mini-h", `${height}px`);
    return () => {
      delete root.dataset.miniDock;
      root.style.removeProperty("--mini-h");
    };
  }, [dock, height]);

  if (!source) return null;
  // Until it is given a size, it leaves most of a narrow page uncovered.
  const roomy = width === VIEW_DEFAULTS.miniWidth && corner.width ? Math.min(width, corner.width * 0.42) : width;
  const box = slot ?? fit(live ?? { r: saved?.[0] ?? corner.right + 16, b: saved?.[1] ?? 16, w: roomy }, corner.top);

  const start = (e: React.PointerEvent<HTMLDivElement>, resize: boolean) => {
    moved.current = false;
    if (e.button !== 0 || (!resize && (e.target as Element).closest("button, .vc, .stats, .mini-size"))) return;
    if (resize) e.stopPropagation();
    const el = e.currentTarget;
    const { clientX: x, clientY: y, pointerId } = e;
    let next = box;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - x;
      const dy = ev.clientY - y;
      if (!moved.current) {
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        moved.current = true;
        el.setPointerCapture(pointerId);
      }
      next = fit(
        resize ? { ...box, w: box.w - (Math.abs(dx) > Math.abs(dy) ? dx : (dy * 16) / 9) } : { ...box, r: box.r - dx, b: box.b - dy },
        corner.top,
      );
      setLive(next);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (!moved.current) return;
      prefs.set(resize && !saved ? { miniWidth: Math.round(next.w) } : { miniBox: [Math.round(next.r), Math.round(next.b)], miniWidth: Math.round(next.w) });
      if (slot) prefs.set({ miniDock: "float" });
      setLive(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return (
    <div
      className="mini"
      data-shown={shown ? "" : undefined}
      data-moving={live ? "" : undefined}
      aria-hidden={!shown}
      style={{ right: box.r, bottom: box.b, width: box.w }}
      onPointerDown={(e) => start(e, false)}
      onClickCapture={(e) => {
        // Letting go after a drag is not a click on the video.
        if (moved.current) e.stopPropagation();
        moved.current = false;
      }}
    >
      <VideoSurface slot="mini" compact>
        {shown && <PlayerBar source={source} />}
      </VideoSurface>
      {!slot && <div className="mini-size" onPointerDown={(e) => start(e, true)} />}
    </div>
  );
}

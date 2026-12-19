import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { sourceTitle, stop, usePlayer } from "../state/player";
import { prefs } from "../state/prefs";
import { navigate } from "../state/router";
import { Icon } from "../ui/Icon";
import { VideoSurface } from "./VideoSurface";

const EDGE = 8;
const TOPBAR = 32;
const BAR = 66;
const MIN_W = 240;
const DRAG_PX = 4;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, v), Math.max(lo, hi));

/** Distances from the window's right and bottom edges; growing then goes up and to the left. */
type Box = { r: number; b: number; w: number };

function fit({ r, b, w }: Box): Box {
  const width = clamp(w, MIN_W, Math.min(innerWidth * 0.7, ((innerHeight - TOPBAR - BAR - 2 * EDGE) * 16) / 9));
  return {
    w: width,
    r: clamp(r, EDGE, innerWidth - width - EDGE),
    b: clamp(b, BAR + EDGE, innerHeight - TOPBAR - EDGE - (width * 9) / 16),
  };
}

/** Until it is dragged, it sits in the page's corner and leaves chat free. */
function home(w: number): Box {
  const page = document.querySelector(".island")?.getBoundingClientRect();
  return { r: innerWidth - (page?.right ?? innerWidth) + 16, b: BAR + 16, w };
}

/** Floating 16:9 player while browsing away from the stage. Drag it anywhere; its corner resizes it. */
export function MiniPlayer() {
  const source = usePlayer((s) => s.source);
  const shown = usePlayer((s) => s.slot === "mini");
  const saved = useStore(prefs, (s) => s.miniBox);
  const width = useStore(prefs, (s) => s.miniWidth);
  const [live, setLive] = useState<Box | null>(null);
  const [, relayout] = useState(0);
  const moved = useRef(false);

  // The page's corner moves with the window, the sidebar and chat.
  useEffect(() => {
    const page = document.querySelector(".island");
    const again = () => relayout((n) => n + 1);
    const ro = new ResizeObserver(again);
    if (page) ro.observe(page);
    window.addEventListener("resize", again);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", again);
    };
  }, []);
  useLayoutEffect(() => setLive(null), [source?.channel.slug]);

  if (!source) return null;
  const box = fit(live ?? (saved ? { r: saved[0], b: saved[1], w: width } : home(width)));

  const start = (e: React.PointerEvent<HTMLDivElement>, resize: boolean) => {
    moved.current = false;
    if (e.button !== 0 || (!resize && (e.target as Element).closest("button, .mini-size"))) return;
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
      next = fit(resize ? { ...box, w: box.w - (Math.abs(dx) > Math.abs(dy) ? dx : (dy * 16) / 9) } : { ...box, r: box.r - dx, b: box.b - dy });
      setLive(next);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (!moved.current) return;
      prefs.set(resize && !saved ? { miniWidth: Math.round(next.w) } : { miniBox: [Math.round(next.r), Math.round(next.b)], miniWidth: Math.round(next.w) });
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
        <div className="mini-bar">
          <button
            type="button"
            className="mini-back"
            onClick={(e) => {
              e.stopPropagation();
              navigate({ name: "channel", slug: source.channel.slug });
            }}
          >
            <Icon name="external" size={12} />
            <span>{t("back to channel", "kanala dön")}</span>
          </button>
          <button
            type="button"
            className="mini-close"
            data-tip={t("Close", "Kapat")}
            aria-label={t("Close", "Kapat")}
            onClick={(e) => {
              e.stopPropagation();
              stop();
            }}
          >
            <Icon name="x" size={12} />
          </button>
        </div>
        <div className="mini-caption">
          <span className="mini-name">{source.channel.name}</span>
          <span className="mini-title">{sourceTitle(source)}</span>
        </div>
      </VideoSurface>
      <div className="mini-size" onPointerDown={(e) => start(e, true)} />
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { pulse } from "../lib/pulse";
import { roomOf } from "../state/chat";
import { usePref } from "../state/prefs";
import { liveLatency, video } from "../state/player";

/** Pixels between two points of the curve, and between two bars. */
const STEP = 9;
const BAR_STEP = 5;
/** Assumed until the player has measured how far behind the broadcast it is. */
const USUAL_DELAY = 3;

/**
 * The chat's pulse as a soft wave standing on the live timeline: as high as chat was busy at each
 * moment that can still be rewound to, and nothing where it was quiet. `at` is how much has played, 0..1.
 */
export function ChatPulse({ slug, start, span, at }: { slug: string; start: number; span: number; at: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shape = usePref("pulseShape");
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = canvas.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The player's clock re-renders this a few times a second; each time the window has moved on.
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d");
    const { w, h } = size;
    if (!ctx || !w) return;
    const dpr = devicePixelRatio;
    if (el.width !== Math.round(w * dpr)) el.width = Math.round(w * dpr);
    if (el.height !== Math.round(h * dpr)) el.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const room = roomOf(slug);
    const own = room.chat.get().target?.slug === slug;
    // What is on screen now was said this long ago.
    const wall = (media: number) => Date.now() - ((liveLatency() ?? USUAL_DELAY) + video.currentTime - media) * 1000;
    if (!own) return;
    const n = Math.max(2, Math.round(w / (shape === "bars" ? BAR_STEP : STEP)));
    const from = wall(start);
    const raw = pulse(room.log.entries.slice(-2000).map((e) => Date.parse(e.m.at)), from, from + span * 1000, n);
    const point = (i: number) => {
      const near = ((raw[i - 1] ?? raw[i]) + raw[i] * 2 + (raw[i + 1] ?? raw[i])) / 4;
      return [(i / (n - 1)) * w, h - near * (h - 1.5)] as const;
    };
    const played = getComputedStyle(el).color;
    if (shape === "bars") {
      for (let i = 0; i < n; i++) {
        const tall = raw[i] * h;
        if (tall < 1) continue;
        ctx.fillStyle = (i + 0.5) / n <= at ? played : "rgb(255 255 255 / 0.5)";
        ctx.beginPath();
        ctx.roundRect((i * w) / n, h - tall, 3, tall, [1.5, 1.5, 0, 0]);
        ctx.fill();
      }
      return;
    }
    // Through the midpoints, so the crest is round at every width.
    const crest = new Path2D();
    let [x, y] = point(0);
    crest.moveTo(x, y);
    for (let i = 1; i < n; i++) {
      const [nx, ny] = point(i);
      crest.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      [x, y] = [nx, ny];
    }
    crest.lineTo(x, y);
    const body = new Path2D(crest);
    body.lineTo(w, h);
    body.lineTo(0, h);
    body.closePath();
    for (const [left, right, color] of [[0, at * w, played], [at * w, w, "#fff"]] as const) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, 0, right - left, h);
      ctx.clip();
      ctx.fillStyle = ctx.strokeStyle = color;
      if (shape === "wave") {
        ctx.globalAlpha = 0.3;
        ctx.fill(body);
      }
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.5;
      ctx.stroke(crest);
      ctx.restore();
    }
  });
  return <canvas ref={canvas} className="chat-pulse" aria-hidden="true" />;
}

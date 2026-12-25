import { useId, useLayoutEffect, useRef, useState } from "react";

/** How wide the bent rim is, in pixels; a small pane bends less. */
const rimOf = (w: number, h: number) => Math.min(30, Math.min(w, h) * 0.4);
/** How far the rim reaches into the page behind, as a share of its width. */
const REACH = 1.5;

const maps = new Map<string, string>();

/** The displacement map of a pane w × h: red moves a pixel sideways, green up or down, half means stay. */
function lens(w: number, h: number, top: boolean): string {
  const key = `${w}x${h}${top}`;
  const known = maps.get(key);
  if (known) return known;
  const rim = rimOf(w, h);
  // Half size is enough: the map is smooth and the filter stretches it.
  const W = Math.ceil(w / 2);
  const H = Math.ceil(h / 2);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const map = ctx.createImageData(W, H);
  // A round edge bends light hardest at the very rim.
  const bend = (distance: number) => {
    const into = Math.max(0, 1 - (distance * 2) / rim);
    return (1 - Math.sqrt(1 - into * into)) * 127;
  };
  const across = Array.from({ length: W }, (_, x) => 128 + bend(x) - bend(W - 1 - x));
  for (let y = 0, i = 0; y < H; y++) {
    const down = 128 + (top ? bend(y) : 0) - bend(H - 1 - y);
    for (let x = 0; x < W; x++, i += 4) {
      map.data[i] = across[x];
      map.data[i + 1] = down;
      map.data[i + 2] = 128;
      map.data[i + 3] = 255;
    }
  }
  ctx.putImageData(map, 0, 0);
  const url = canvas.toDataURL();
  if (maps.size > 40) maps.clear();
  maps.set(key, url);
  return url;
}

/**
 * Put last inside a `.glass` panel: bends the page behind along the panel's rim by giving it `--lens`.
 * `flush` leaves the top edge straight, for a panel that continues something above it.
 */
export function GlassLens({ flush = false }: { flush?: boolean }) {
  const el = useRef<SVGSVGElement>(null);
  const id = `glass${useId().replace(/\W/g, "")}`;
  const [pane, setPane] = useState<{ w: number; h: number; map: string } | null>(null);
  useLayoutEffect(() => {
    const panel = el.current!.parentElement!;
    let latest = "";
    const measure = () => {
      const w = panel.offsetWidth;
      const h = panel.offsetHeight;
      if (!w || !h || latest === `${w}x${h}`) return;
      const mine = (latest = `${w}x${h}`);
      // Plain frosted glass until the map for this size is ready: a filter without it would tear the pane.
      panel.style.removeProperty("--lens");
      const map = lens(w, h, !flush);
      const image = new Image();
      image.src = map;
      void image.decode().then(() => { if (latest === mine) setPane({ w, h, map }); }, () => {});
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(panel);
    return () => {
      latest = "";
      ro.disconnect();
    };
  }, [flush]);
  useLayoutEffect(() => {
    if (!pane) return;
    const panel = el.current!.parentElement!;
    // The filter reads its map a frame after it is in the page.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => panel.style.setProperty("--lens", `url(#${id})`));
    });
    return () => cancelAnimationFrame(frame);
  }, [pane, id]);
  return (
    <svg ref={el} width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
      {pane && (
        <filter id={id} x="0" y="0" width={pane.w} height={pane.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feImage href={pane.map} x="0" y="0" width={pane.w} height={pane.h} preserveAspectRatio="none" result="map" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale={rimOf(pane.w, pane.h) * REACH * 2} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      )}
    </svg>
  );
}

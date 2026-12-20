export type Rect = { x: number; y: number; w: number; h: number };
export type Layout = "grid" | "focus";

const RATIO = 16 / 9;

/** Places `n` 16:9 pictures in a box, as large as they get. In "focus" the one at `main` leads. */
export function arrange(n: number, W: number, H: number, gap: number, layout: Layout, main = 0): Rect[] {
  if (n <= 0 || W <= 0 || H <= 0) return [];
  return layout === "focus" && n > 1 ? focus(n, W, H, gap, main) : grid(n, W, H, gap);
}

function grid(n: number, W: number, H: number, gap: number): Rect[] {
  let w = 0;
  let cols = 1;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c);
    const fits = Math.min((W - gap * (c - 1)) / c, ((H - gap * (rows - 1)) / rows) * RATIO);
    if (fits > w) {
      w = fits;
      cols = c;
    }
  }
  const h = w / RATIO;
  const rows = Math.ceil(n / cols);
  const top = (H - rows * h - (rows - 1) * gap) / 2;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols;
    const left = (W - inRow * w - (inRow - 1) * gap) / 2;
    return { x: left + (i % cols) * (w + gap), y: top + row * (h + gap), w, h };
  });
}

/** One large picture with the others beside or below it, whichever leaves it larger. */
function focus(n: number, W: number, H: number, gap: number, main: number): Rect[] {
  const m = n - 1;
  const sideW = Math.min(W * 0.28, ((H - gap * (m - 1)) / m) * RATIO);
  const sideBig = Math.min(W - sideW - gap, H * RATIO);
  const rowH = Math.min(H * 0.26, (W - gap * (m - 1)) / m / RATIO);
  const rowBig = Math.min(W, (H - rowH - gap) * RATIO);
  const beside = sideBig >= rowBig;
  const bw = beside ? sideBig : rowBig;
  const bh = bw / RATIO;
  const tw = beside ? sideW : rowH * RATIO;
  const th = tw / RATIO;
  const big: Rect = beside
    ? { x: (W - bw - gap - tw) / 2, y: (H - bh) / 2, w: bw, h: bh }
    : { x: (W - bw) / 2, y: (H - bh - gap - th) / 2, w: bw, h: bh };
  const columnH = m * th + (m - 1) * gap;
  const rowW = m * tw + (m - 1) * gap;
  let k = 0;
  return Array.from({ length: n }, (_, i) => {
    if (i === main) return big;
    const at = k++;
    return beside
      ? { x: big.x + bw + gap, y: (H - columnH) / 2 + at * (th + gap), w: tw, h: th }
      : { x: (W - rowW) / 2 + at * (tw + gap), y: big.y + bh + gap, w: tw, h: th };
  });
}

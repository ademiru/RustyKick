// Chat name colors normalized for a black background:
// HSL saturation ≤ 60 %, lightness 68–80 %.

const cache = new Map<string, string>();

function hexToHsl(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hue: number;
  if (max === r) hue = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  return [hue * 60, s, l];
}

function hashHue(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 360;
}

export function nameColor(color: string | null, username: string): string {
  const key = `${color ?? ""}|${color ? "" : username}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const hsl = color ? hexToHsl(color) : null;
  const [h, s, l] = hsl ?? [hashHue(username), 0.45, 0.74];
  const sat = Math.min(s, 0.6);
  const light = Math.min(0.8, Math.max(0.68, l));
  const out = `hsl(${h.toFixed(0)} ${(sat * 100).toFixed(0)}% ${(light * 100).toFixed(0)}%)`;
  if (cache.size > 4000) cache.clear();
  cache.set(key, out);
  return out;
}

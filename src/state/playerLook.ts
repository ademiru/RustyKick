import { prefs, VIEW_DEFAULTS, type Prefs } from "./prefs";

/** Everything the "Customize player" panel changes. */
export const LOOK_KEYS = [
  "timelineOpen", "barPlace", "barLook", "barThickness", "barColor",
  "chatPulse", "pulseShape", "pulseHeight",
  "controlSize", "glassTint", "glassBlur", "playColor", "controlsHide", "playerHidden",
] as const satisfies readonly (keyof typeof VIEW_DEFAULTS)[];
type Look = Pick<Prefs, (typeof LOOK_KEYS)[number]>;

export const lookOf = (from: Look) => Object.fromEntries(LOOK_KEYS.map((k) => [k, from[k]])) as Look;

/** Black or white, whichever reads better on `hex`. */
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? "#0b0c0e" : "#fff";
}

/** The stylesheet reads the look from the root, so every surface follows without re-rendering. */
function apply() {
  const s = prefs.get();
  const root = document.documentElement;
  const own = (color: string) => (color === "accent" ? "var(--accent)" : color);
  root.dataset.barPlace = s.barPlace;
  root.dataset.barLook = s.barLook;
  for (const [name, value] of [
    ["--pl-hit", `${s.controlSize}px`],
    ["--pl-tint", String(s.glassTint)],
    ["--pl-blur", `${s.glassBlur}px`],
    ["--pl-bar-h", `${s.barThickness}px`],
    ["--pl-bar", own(s.barColor)],
    ["--pl-pulse-h", `${s.pulseHeight}px`],
    ["--pl-play", own(s.playColor)],
    ["--pl-play-ink", s.playColor === "accent" ? "var(--accent-ink)" : inkOn(s.playColor)],
  ]) root.style.setProperty(name, value);
}
apply();
let last = lookOf(prefs.get());
prefs.subscribe(() => {
  const now = lookOf(prefs.get());
  if (LOOK_KEYS.every((k) => now[k] === last[k])) return;
  last = now;
  apply();
});

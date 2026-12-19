import { arrayOf, isNum, load, save } from "../lib/storage";
import { createStore, useStore } from "../lib/store";
import { xpStats, type XpSample } from "./xpMath";

const KEEP_MS = 8 * 86_400_000;
const MAX_SAMPLES = 3000;
const isSample = (v: unknown): v is XpSample => Array.isArray(v) && v.length === 4 && v.every(isNum);

/** Kick keeps no history of XP; this is ours, from every level reading the app makes. */
export const xpHistory = createStore({ samples: load("xpLog", [] as XpSample[], arrayOf(isSample)) });

export function recordXp(level: number, xp: number | null, left: number | null) {
  if (xp == null || left == null) return;
  const now = Date.now();
  const samples = xpHistory.get().samples;
  const last = samples[samples.length - 1];
  if (last && last[1] === level && last[2] === xp) return;
  const next = [...samples.filter((s) => now - s[0] < KEEP_MS), [now, level, xp, left] as XpSample].slice(-MAX_SAMPLES);
  xpHistory.set({ samples: next });
  save("xpLog", next);
}

export function useXpStats() {
  const samples = useStore(xpHistory, (s) => s.samples);
  return xpStats(samples);
}

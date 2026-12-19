/** One reading of Kick's level counter: [time ms, level, XP into the level, XP still needed]. */
export type XpSample = [number, number, number, number];

/** Measured: 4 XP every two minutes of watching. */
export const XP_PER_HOUR = 120;

/** XP gained from one reading to the next; a level-up counts what was left plus the new progress. */
export function gains(samples: XpSample[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < samples.length; i++) {
    const [, lvA, xpA, leftA] = samples[i - 1];
    const [t, lvB, xpB] = samples[i];
    const gained = lvB === lvA ? xpB - xpA : lvB === lvA + 1 ? leftA + xpB : 0;
    if (gained > 0) out.push([t, gained]);
  }
  return out;
}

export type XpStats = {
  today: number;
  lastHour: number;
  /** XP per hour for the last 24 hours, oldest first. */
  hours: number[];
  /** Hours of watching to the next level at Kick's rate. */
  etaHours: number | null;
};

export function xpStats(samples: XpSample[], now = Date.now()): XpStats {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const hours = Array.from({ length: 24 }, () => 0);
  let today = 0;
  let lastHour = 0;
  for (const [t, xp] of gains(samples)) {
    if (t >= midnight) today += xp;
    if (now - t < 3_600_000) lastHour += xp;
    const slot = 23 - Math.floor((now - t) / 3_600_000);
    if (slot >= 0) hours[slot] += xp;
  }
  const left = samples.length ? samples[samples.length - 1][3] : 0;
  return { today, lastHour, hours, etaHours: left ? left / XP_PER_HOUR : null };
}

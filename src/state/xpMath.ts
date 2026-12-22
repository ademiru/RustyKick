import type { Challenge } from "../api/types";

/** Media time that went by while playing. Neither a jump nor waking up after suspension moves it. */
export function playbackMs(elapsed: number, moved: number, media: Pick<HTMLMediaElement, "paused" | "ended" | "seeking" | "readyState" | "playbackRate">) {
  if (media.paused || media.ended || media.seeking || media.readyState < 2 || media.playbackRate <= 0) return 0;
  const played = moved * 1000 / media.playbackRate;
  // The live player nudges its speed by up to a tenth between two samples.
  return elapsed > 0 && played > 0 && played <= elapsed * 1.1 + 250 ? Math.min(played, elapsed) : 0;
}

// Daily and weekly challenges measure the same account minutes. Compare like windows
// only, and never sum overlapping counters, even if one updates later than the other.
export function watchEvidence() {
  const counters = new Map<string, { high: number; gained: number; segment: number }>();
  let minutes = 0;
  return (list: Challenge[], segment = 0) => {
    let available = false;
    for (const c of list) {
      if (c.recurrence !== "daily" && c.recurrence !== "weekly") continue;
      if (c.threshold <= 0 || c.progress < 0) continue;
      const key = `${c.id}:${c.recurrence}:${c.endsAt}:${c.threshold}`;
      const counter = counters.get(key);
      const open = c.status === "in_progress" && c.progress < c.threshold;
      if (open) available = true;
      if (!counter) {
        if (open) counters.set(key, { high: c.progress, gained: 0, segment });
        continue;
      }
      const high = Math.max(counter.high, Math.min(c.progress, c.threshold));
      if (counter.segment === segment) counter.gained += high - counter.high;
      counter.high = high;
      counter.segment = segment;
      minutes = Math.max(minutes, counter.gained);
    }
    return minutes || (available ? 0 : null);
  };
}

/** One reading of Kick's level counter: [time ms, level, XP into the level, XP still needed]. */
export type XpSample = [number, number, number, number];

/** Measured: 4 XP every two minutes of watching. */
export const XP_PER_HOUR = 120;

export type XpGain = { amount: number; at: number; level: number | null };

/** Ignore backwards readings rather than crediting the recovery as a second gain. */
export function xpEvidence() {
  let high: XpSample | undefined;
  return (sample: XpSample, baseline = false): XpGain | null => {
    const previous = high;
    if (previous && (sample[1] < previous[1] || (sample[1] === previous[1] && sample[2] <= previous[2]))) return null;
    high = sample;
    if (!previous || baseline) return null;
    const amount = sample[1] === previous[1] ? sample[2] - previous[2] : sample[1] === previous[1] + 1 ? previous[3] + sample[2] : 0;
    return amount > 0 ? { amount, at: sample[0], level: sample[1] > previous[1] ? sample[1] : null } : null;
  };
}

/** XP gained from one reading to the next; a level-up counts what was left plus the new progress. */
export function gains(samples: XpSample[]): [number, number][] {
  const out: [number, number][] = [];
  const read = xpEvidence();
  for (const sample of samples) {
    const gain = read(sample);
    if (gain) out.push([gain.at, gain.amount]);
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

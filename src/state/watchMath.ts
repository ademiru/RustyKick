/** Milliseconds played, per local day and channel. */
export type WatchLog = Record<string, Record<string, { name: string; ms: number }>>;

/** Enough for this week and the one it is compared with. */
export const KEEP_DAYS = 14;

export function dayKey(at: number) {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The last `n` days ending today. Built from calendar days: a clock change makes some of them 23 or 25 hours. */
export function lastDays(n: number, now: number) {
  const d = new Date(now);
  return Array.from({ length: n }, (_, i) => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (n - 1 - i), 12).getTime()));
}

export function addWatch(log: WatchLog, channel: { slug: string; name: string }, ms: number, now: number): WatchLog {
  const day = dayKey(now);
  const today = log[day];
  const next: WatchLog = { ...log, [day]: { ...today, [channel.slug]: { name: channel.name, ms: (today?.[channel.slug]?.ms ?? 0) + ms } } };
  if (!today) {
    const keep = new Set(lastDays(KEEP_DAYS, now));
    for (const key of Object.keys(next)) if (!keep.has(key)) delete next[key];
  }
  return next;
}

const sum = (day: WatchLog[string] | undefined) => Object.values(day ?? {}).reduce((n, c) => n + c.ms, 0);

export function watchStats(log: WatchLog, now: number) {
  const span = lastDays(KEEP_DAYS, now);
  const week = span.slice(-7);
  const channels = new Map<string, { slug: string; name: string; ms: number }>();
  for (const day of week) {
    for (const [slug, { name, ms }] of Object.entries(log[day] ?? {})) {
      channels.set(slug, { slug, name, ms: (channels.get(slug)?.ms ?? 0) + ms });
    }
  }
  const days = week.map((day) => ({ day, ms: sum(log[day]) }));
  return {
    days,
    today: days[6].ms,
    week: days.reduce((n, d) => n + d.ms, 0),
    before: span.slice(0, 7).reduce((n, day) => n + sum(log[day]), 0),
    channels: [...channels.values()].sort((a, b) => b.ms - a.ms),
  };
}

/** A moment chat reacted to: when it began, how much faster than usual it got, and what it said. */
export type Moment = { at: number; factor: number; count: number; word: string | null; image?: string };
export type Said = { at: number; user: number; word: string | null; image?: string };

/** The burst is judged over this long, against what was usual in the minutes before it. */
const BURST = 6_000;
const USUAL = 180_000;
/** Less than this heard so far says nothing about what is usual. */
const ENOUGH = 45_000;
/** Bursts closer together than this are one moment. */
const APART = 40_000;

/**
 * Watches one chat. `hear` returns the moment under way when a message starts or raises one, and
 * null otherwise; the same `at` means the same moment.
 */
export function momentDetector() {
  let heard: Said[] = [];
  let since = 0;
  let open: (Moment & { last: number }) | null = null;

  return function hear(said: Said): Moment | null {
    const { at } = said;
    if (!Number.isFinite(at)) return null;
    // A gap in listening makes everything before it useless as "usual".
    if (!heard.length || at - heard[heard.length - 1].at > 120_000) {
      heard = [];
      since = at;
    }
    heard.push(said);
    if (heard[0].at < at - USUAL - BURST - 10_000) heard = heard.filter((m) => m.at >= at - USUAL - BURST);
    const burst = heard.filter((m) => m.at > at - BURST);
    // One person repeating themselves is not a crowd: nobody counts more than twice.
    const voices = new Map<number, number>();
    for (const m of burst) voices.set(m.user, Math.min(2, (voices.get(m.user) ?? 0) + 1));
    const count = [...voices.values()].reduce((a, b) => a + b, 0);
    if (count < 10 || voices.size < 6) return null;
    const from = Math.max(since, at - BURST - USUAL);
    const listened = at - BURST - from;
    if (listened < ENOUGH) return null;
    const usual = ((heard.length - burst.length) / listened) * BURST;
    if (count < usual * 2.5 || count - usual < 8) return null;

    const factor = count / Math.max(1, usual);
    if (open && at - open.last < APART) {
      open.last = at;
      if (count <= open.count) return null;
      open = { ...open, count, factor: Math.max(open.factor, factor), ...mostSaid(burst) };
    } else open = { at: burst[0].at, count, factor, last: at, ...mostSaid(burst) };
    const { last: _, ...moment } = open;
    return moment;
  };
}

/** What most of them said, once per person; null when they all said something else. */
function mostSaid(burst: Said[]): Pick<Moment, "word" | "image"> {
  const by = new Map<string, { users: Set<number>; word: string; image?: string }>();
  for (const { word, user, image } of burst) {
    if (!word) continue;
    const key = word.toLocaleLowerCase();
    const entry = by.get(key) ?? { users: new Set(), word, image };
    entry.users.add(user);
    by.set(key, entry);
  }
  const top = [...by.values()].sort((a, b) => b.users.size - a.users.size)[0];
  return top && top.users.size >= 3 ? { word: top.word, image: top.image } : { word: null, image: undefined };
}

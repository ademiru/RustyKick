// Pure rules behind the stream filters. Kick's list only filters by category and language,
// so everything else runs here, over the streams read so far.

export type Age = "any" | "fresh" | "mid" | "long";
export type Mature = "any" | "hide" | "only";
export type Follow = "any" | "only" | "new";
export type Sort = "viewers" | "fewest" | "newest" | "longest";

export type StreamFilters = {
  min: number;
  /** 0 = no upper limit. */
  max: number;
  /** Compare the range with the average this app has seen instead of the current count. */
  average: boolean;
  langs: string[];
  age: Age;
  mature: Mature;
  follow: Follow;
  words: string[];
  without: string[];
  sort: Sort;
};

export const NO_FILTERS: StreamFilters = {
  min: 0,
  max: 0,
  average: false,
  langs: [],
  age: "any",
  mature: "any",
  follow: "any",
  words: [],
  without: [],
  sort: "viewers",
};

export type Stream = {
  slug: string;
  name: string;
  title: string;
  viewers: number;
  viewersHidden: boolean;
  mature: boolean;
  startedAt: string;
};

export type Context = {
  now: number;
  query: string;
  followed: ReadonlySet<string>;
  average: (slug: string) => number | null;
};

const HOUR = 3_600_000;
// Titles can be English or Turkish regardless of the interface language.
const fold = (s: string) => s.replace(/[İı]/g, "i").toLowerCase();

export const viewersOf = (s: Stream, f: StreamFilters, ctx: Context): number =>
  (f.average ? ctx.average(s.slug) : null) ?? s.viewers;

export const ranged = (f: StreamFilters) => f.min > 0 || f.max > 0;

/** A hidden count cannot be placed in a range, so such streams leave the list while one is set. */
export function inRange(s: Stream, f: StreamFilters, ctx: Context): boolean {
  if (!ranged(f)) return true;
  if (s.viewersHidden) return false;
  const v = viewersOf(s, f, ctx);
  return v >= f.min && (f.max === 0 || v <= f.max);
}

/** Everything except the viewer range, which the histogram needs to see past. */
export function matchesRest(s: Stream, f: StreamFilters, ctx: Context): boolean {
  if (f.mature !== "any" && s.mature !== (f.mature === "only")) return false;
  if (f.follow !== "any" && ctx.followed.has(s.slug) !== (f.follow === "only")) return false;
  if (f.age !== "any") {
    const h = (ctx.now - Date.parse(s.startedAt)) / HOUR;
    if (f.age === "fresh" ? h >= 1 : f.age === "mid" ? h < 1 || h >= 4 : h < 4) return false;
  }
  const query = ctx.query.trim();
  if (!query && !f.words.length && !f.without.length) return true;
  const text = fold(`${s.title} ${s.name}`);
  if (query && !text.includes(fold(query))) return false;
  if (f.words.length && !f.words.some((w) => text.includes(fold(w)))) return false;
  return !f.without.some((w) => text.includes(fold(w)));
}

export function sortStreams<T extends Stream>(list: T[], f: StreamFilters, ctx: Context): T[] {
  const start = (s: Stream) => Date.parse(s.startedAt);
  const by: Record<Sort, (a: T, b: T) => number> = {
    viewers: (a, b) => viewersOf(b, f, ctx) - viewersOf(a, f, ctx),
    fewest: (a, b) => viewersOf(a, f, ctx) - viewersOf(b, f, ctx),
    newest: (a, b) => start(b) - start(a),
    longest: (a, b) => start(a) - start(b),
  };
  return [...list].sort(by[f.sort]);
}

/**
 * The list arrives by current viewers, highest first. Any other order is only right once all of it
 * was read; with this one, reading can stop as soon as the counts drop below the range.
 */
export function exhausted(last: Stream | undefined, f: StreamFilters): boolean {
  return !!last && !last.viewersHidden && f.sort === "viewers" && !f.average && f.min > 0 && last.viewers < f.min;
}
export const needsAll = (f: StreamFilters) => f.sort !== "viewers" || (f.average && ranged(f));

/** How many filters are set, without the sort order. */
export function countActive(f: StreamFilters): number {
  return (
    Number(ranged(f)) +
    Number(f.langs.length > 0) +
    Number(f.age !== "any") +
    Number(f.mature !== "any") +
    Number(f.follow !== "any") +
    Number(f.words.length > 0) +
    Number(f.without.length > 0)
  );
}

// ---------------------------------------------------------------- viewer scale

/** Slider stops; the last position means "no limit". */
export const STOPS = [0, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000];
export const BUCKETS = STOPS.length;

/** Streams per bucket, where bucket i covers STOPS[i] up to the next stop. */
export function histogram(values: number[]): number[] {
  const out = new Array<number>(BUCKETS).fill(0);
  for (const v of values) {
    let i = BUCKETS - 1;
    while (i > 0 && v < STOPS[i]) i--;
    out[i]++;
  }
  return out;
}

/** Position (0..BUCKETS) of a count on the uneven scale, so typed values land between stops. */
export function positionOf(v: number): number {
  for (let i = 1; i < STOPS.length; i++) {
    if (v < STOPS[i]) return i - 1 + (v - STOPS[i - 1]) / (STOPS[i] - STOPS[i - 1]);
  }
  return STOPS.length - 1;
}

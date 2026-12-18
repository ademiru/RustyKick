import { arrayOf, isBool, isNum, isObj, isStr, load, persist } from "../lib/storage";
import { createStore } from "../lib/store";
import { NO_FILTERS, type StreamFilters } from "./filters";

export type SavedFilter = { name: string; filters: StreamFilters };
export type BrowseView = "grid" | "list";

const strings = arrayOf(isStr);
const one = (v: unknown, ...values: string[]) => isStr(v) && values.includes(v);
const isFilters = (v: unknown): v is StreamFilters =>
  isObj(v) &&
  isNum(v.min) &&
  isNum(v.max) &&
  isBool(v.average) &&
  strings(v.langs) &&
  strings(v.words) &&
  strings(v.without) &&
  one(v.age, "any", "fresh", "mid", "long") &&
  one(v.mature, "any", "hide", "only") &&
  one(v.follow, "any", "only", "new") &&
  one(v.sort, "viewers", "fewest", "newest", "longest");
const isSaved = (v: unknown): v is SavedFilter => isObj(v) && isStr(v.name) && isFilters(v.filters);

/** Filters stay the same from one category to the next. */
export const browse = createStore({
  streamFilters: load("streamFilters", NO_FILTERS, isFilters),
  savedFilters: load("savedFilters", [] as SavedFilter[], arrayOf(isSaved)),
  browseView: load<BrowseView>("browseView", "grid", (v): v is BrowseView => one(v, "grid", "list")),
});
persist(browse);

export const setFilters = (patch: Partial<StreamFilters>) =>
  browse.set({ streamFilters: { ...browse.get().streamFilters, ...patch } });
export const clearFilters = () => browse.set({ streamFilters: { ...NO_FILTERS, sort: browse.get().streamFilters.sort } });

export function saveFilters(name: string) {
  const rest = browse.get().savedFilters.filter((s) => s.name !== name);
  browse.set({ savedFilters: [...rest, { name, filters: browse.get().streamFilters }].slice(-20) });
}
export const removeSaved = (name: string) =>
  browse.set({ savedFilters: browse.get().savedFilters.filter((s) => s.name !== name) });

// ---------------------------------------------------------------- averages

/** [sum, samples, last sample time] per channel. Kick publishes no averages, so we keep our own. */
type Seen = Record<string, [number, number, number]>;
const isSeen = (v: unknown): v is Seen =>
  isObj(v) && Object.values(v).every((e) => Array.isArray(e) && e.length === 3 && e.every(isNum));

const store = createStore({ viewerSamples: load("viewerSamples", {} as Seen, isSeen) });
persist(store);

const SAMPLE_GAP = 10 * 60_000;
const KEEP = 3000;

export function noteViewers(list: { slug: string; viewers: number; viewersHidden: boolean }[]) {
  const now = Date.now();
  const seen = { ...store.get().viewerSamples };
  let changed = false;
  for (const { slug, viewers, viewersHidden } of list) {
    const e = seen[slug];
    if (viewersHidden || (e && now - e[2] < SAMPLE_GAP)) continue;
    seen[slug] = e ? [e[0] + viewers, e[1] + 1, now] : [viewers, 1, now];
    changed = true;
  }
  if (!changed) return;
  const keys = Object.keys(seen);
  if (keys.length > KEEP) {
    keys.sort((a, b) => seen[a][2] - seen[b][2]);
    for (const k of keys.slice(0, keys.length - KEEP)) delete seen[k];
  }
  store.set({ viewerSamples: seen });
}

export function averageViewers(slug: string): number | null {
  const e = store.get().viewerSamples[slug];
  return e ? Math.round(e[0] / e[1]) : null;
}

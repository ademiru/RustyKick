import { useMemo } from "react";
import { createStore, useStore } from "../lib/store";
import { arrayOf, isNum, isObj, isStr, load, persist } from "../lib/storage";

export type ChannelRef = { slug: string; name: string; avatar: string | null };
export const isChannelRef = (v: unknown): v is ChannelRef =>
  isObj(v) && isStr(v.slug) && isStr(v.name) && (v.avatar === null || isStr(v.avatar));

export type RecentItem =
  | ({ type: "channel"; at: number } & ChannelRef)
  | {
      type: "vod";
      at: number;
      id: string;
      title: string;
      thumbnail: string | null;
      durationMs: number;
      startedAt: string;
      channel: ChannelRef;
    }
  | {
      type: "clip";
      at: number;
      id: string;
      title: string;
      thumbnail: string | null;
      durationS: number;
      channel: ChannelRef;
    };

const isRecent = (v: unknown): v is RecentItem =>
  isObj(v) &&
  isNum(v.at) &&
  ((v.type === "channel" && isChannelRef(v)) ||
    ((v.type === "vod" || v.type === "clip") && isStr(v.id) && isStr(v.title) && isChannelRef(v.channel)));

type Progress = Record<string, { t: number; d: number; at: number }>;
const isProgress = (v: unknown): v is Progress =>
  isObj(v) && Object.values(v).every((p) => isObj(p) && isNum(p.t) && isNum(p.d) && isNum(p.at));

export type HiddenCategory = { slug: string; name: string };
const isHiddenCategory = (v: unknown): v is HiddenCategory => isObj(v) && isStr(v.slug) && isStr(v.name);
const isNotes = (v: unknown): v is Record<string, string> => isObj(v) && Object.values(v).every(isStr);

export const library = createStore({
  pinned: load("pinned", [] as ChannelRef[], arrayOf(isChannelRef)),
  /** Custom order is independent of the original pin dates. New pins follow the ordered ones. */
  pinOrder: load("pinOrder", [] as string[], arrayOf(isStr)),
  bells: load("bells", [] as ChannelRef[], arrayOf(isChannelRef)),
  recent: load("recent", [] as RecentItem[], arrayOf(isRecent)),
  searches: load("searches", [] as string[], arrayOf(isStr)),
  progress: load("progress", {} as Progress, isProgress),
  hiddenChannels: load("hiddenChannels", [] as ChannelRef[], arrayOf(isChannelRef)),
  hiddenCategories: load("hiddenCategories", [] as HiddenCategory[], arrayOf(isHiddenCategory)),
  /** Private notes about chatters, by lowercase username. */
  notes: load("notes", {} as Record<string, string>, isNotes),
});

persist(library);

const ref = (c: ChannelRef): ChannelRef => ({ slug: c.slug, name: c.name, avatar: c.avatar });

export function togglePin(c: ChannelRef): boolean {
  const { pinned, pinOrder } = library.get();
  const on = pinned.some((p) => p.slug === c.slug);
  library.set({
    pinned: on ? pinned.filter((p) => p.slug !== c.slug) : [...pinned, ref(c)],
    pinOrder: on && pinOrder.length ? pinOrder.filter((slug) => slug !== c.slug) : pinOrder,
  });
  return !on;
}

export function movePin(list: readonly ChannelRef[], from: number, to: number) {
  if (from === to || !list[from] || !list[to]) return;
  const pinOrder = list.map((channel) => channel.slug);
  pinOrder.splice(to, 0, ...pinOrder.splice(from, 1));
  library.set({ pinOrder });
}

export function toggleBell(c: ChannelRef): boolean {
  const { bells } = library.get();
  const on = bells.some((p) => p.slug === c.slug);
  library.set({ bells: on ? bells.filter((p) => p.slug !== c.slug) : [...bells, ref(c)] });
  return !on;
}

export function hideChannel(c: ChannelRef, hidden = true) {
  const rest = library.get().hiddenChannels.filter((h) => h.slug !== c.slug);
  library.set({ hiddenChannels: hidden ? [...rest, ref(c)] : rest });
}

export function hideCategory(c: HiddenCategory, hidden = true) {
  const rest = library.get().hiddenCategories.filter((h) => h.slug !== c.slug);
  library.set({ hiddenCategories: hidden ? [...rest, { slug: c.slug, name: c.name }] : rest });
}

/** Keeps what the user chose not to see out of browse lists. */
export function useVisible() {
  const channels = useStore(library, (s) => s.hiddenChannels);
  const categories = useStore(library, (s) => s.hiddenCategories);
  return useMemo(() => {
    const ch = new Set(channels.map((c) => c.slug));
    const cat = new Set(categories.map((c) => c.slug));
    return {
      channel: (c: { slug: string; category?: { slug: string } | null }) =>
        !ch.has(c.slug) && !(c.category && cat.has(c.category.slug)),
      category: (c: { slug: string }) => !cat.has(c.slug),
    };
  }, [channels, categories]);
}

export function setNote(username: string, note: string) {
  const notes = { ...library.get().notes };
  const key = username.toLowerCase();
  if (note.trim()) notes[key] = note;
  else delete notes[key];
  library.set({ notes });
}

/** Keeps pinned/bell entries' names and avatars fresh when the channel is fetched again. */
export function refreshRef(c: ChannelRef) {
  const { pinned, bells } = library.get();
  const fix = (list: ChannelRef[]) =>
    list.some((p) => p.slug === c.slug && (p.name !== c.name || p.avatar !== c.avatar))
      ? list.map((p) => (p.slug === c.slug ? ref(c) : p))
      : list;
  library.set({ pinned: fix(pinned), bells: fix(bells) });
}

function recentKey(r: RecentItem) {
  return r.type === "channel" ? `c:${r.slug}` : `${r.type}:${r.id}`;
}

export function addRecent(item: RecentItem) {
  const key = recentKey(item);
  const rest = library.get().recent.filter((r) => recentKey(r) !== key);
  library.set({ recent: [item, ...rest].slice(0, 60) });
}

export function clearRecent() {
  library.set({ recent: [] });
}

export function addSearch(q: string) {
  const query = q.trim();
  if (query.length < 2) return;
  const rest = library.get().searches.filter((s) => s.toLowerCase() !== query.toLowerCase());
  library.set({ searches: [query, ...rest].slice(0, 8) });
}

export function removeSearch(q: string) {
  library.set({ searches: library.get().searches.filter((s) => s !== q) });
}

export function setProgress(id: string, t: number, d: number) {
  const progress = { ...library.get().progress, [id]: { t, d, at: Date.now() } };
  const keys = Object.keys(progress);
  if (keys.length > 200) {
    keys.sort((a, b) => progress[a].at - progress[b].at);
    for (const k of keys.slice(0, keys.length - 200)) delete progress[k];
  }
  library.set({ progress });
}

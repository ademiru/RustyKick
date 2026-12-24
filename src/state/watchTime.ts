import { isNum, isObj, isStr, load, save } from "../lib/storage";
import { createStore, useStore } from "../lib/store";
import { auth } from "./auth";
import { addWatch, watchStats, type WatchLog } from "./watchMath";

const SAVE_EVERY = 15_000;
const isLog = (v: unknown): v is WatchLog => isObj(v) && Object.values(v).every((day) =>
  isObj(day) && Object.values(day).every((c) => isObj(c) && isStr(c.name) && isNum(c.ms) && c.ms >= 0));

/** What really played in KickFlex, per account. Kick keeps no such list; its own count is on the chests. */
const watched = createStore({ viewer: null as number | null, log: {} as WatchLog });
let savedAt = 0;

function select(viewer: number | null) {
  if (viewer === watched.get().viewer) return;
  saveWatched();
  watched.set({ viewer, log: viewer === null ? {} : load(`watched:${viewer}`, {} as WatchLog, isLog) });
}

export function saveWatched() {
  const { viewer, log } = watched.get();
  if (viewer === null || !savedAt) return;
  savedAt = 0;
  save(`watched:${viewer}`, log);
}

export function recordWatched(viewer: number, channel: { slug: string; name: string }, ms: number) {
  if (viewer !== watched.get().viewer) return;
  const now = Date.now();
  watched.set((s) => ({ log: addWatch(s.log, channel, ms, now) }));
  savedAt ||= now;
  if (now - savedAt >= SAVE_EVERY) saveWatched();
}

const follow = () => select(auth.get().me?.id ?? null);
auth.subscribe(follow);
follow();

export function useWatched() {
  return watchStats(useStore(watched, (s) => s.log), Date.now());
}

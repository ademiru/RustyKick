import type { Activity } from "../api/types";
import { createStore } from "../lib/store.ts";

/** Something for the streamer's strip; a follow without a name is a rise in the follower count. */
export type StreamEvent = { id: string; a: Activity & { kind: Exclude<Activity["kind"], "reward"> }; at: number };

const MAX_EVENTS = 200;

/** One channel's follows, subs, gifts, KICKs and raids, newest first, as they happen. */
export function createEvents() {
  const events = createStore<{ entries: readonly StreamEvent[] }>({ entries: [] });
  let seq = 0;
  let followers: number | null = null;
  const watchers = new Set<(e: StreamEvent) => void>();

  /** Rewards belong to the chat and the request queue: a busy channel redeems several every second. */
  function add(a: Activity, at: number) {
    const { kind } = a;
    if (kind === "reward") return;
    const event: StreamEvent = { id: `event-${++seq}`, a: { ...a, kind }, at };
    events.set((s) => ({ entries: [event, ...s.entries].slice(0, MAX_EVENTS) }));
    watchers.forEach((fn) => fn(event));
  }

  /** The follower count as Kick reports it now. Rises in a row share one entry, so they don't push subs away. */
  function countFollowers(count: number, at: number) {
    const gained = followers === null ? 0 : count - followers;
    followers = count;
    if (gained <= 0) return;
    const [last, ...rest] = events.get().entries;
    if (last?.a.kind === "follow" && !last.a.user) {
      events.set({ entries: [{ ...last, a: { ...last.a, amount: (last.a.amount ?? 0) + gained }, at }, ...rest] });
      const event: StreamEvent = { id: `event-${++seq}`, a: { ...last.a, amount: gained }, at };
      watchers.forEach((fn) => fn(event));
    } else add({ kind: "follow", user: null, title: null, text: null, amount: gained, names: [] }, at);
  }

  /** Calls `fn` for each event as it happens; a merged rise passes only what was gained. */
  function onEvent(fn: (e: StreamEvent) => void) {
    watchers.add(fn);
    return () => void watchers.delete(fn);
  }

  function reset() {
    followers = null;
    events.set({ entries: [] });
  }

  return { events, add, countFollowers, onEvent, reset };
}

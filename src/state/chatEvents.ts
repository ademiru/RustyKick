import type { Activity } from "../api/types";
import { createStore } from "../lib/store.ts";

/** Something for the streamer's strip; a follow without a name is a rise in the follower count. */
export type StreamEvent = { id: string; a: Activity & { kind: Exclude<Activity["kind"], "reward"> }; at: number };

const MAX_EVENTS = 200;

/** What the session brought in, whether or not its events still fit the list. */
export type Totals = { follows: number; subs: number; gifts: number; kicks: number; raids: number };
export const NO_TOTALS: Totals = { follows: 0, subs: 0, gifts: 0, kicks: 0, raids: 0 };

function counted(t: Totals, { kind, amount }: StreamEvent["a"]): Totals {
  switch (kind) {
    case "follow": return { ...t, follows: t.follows + (amount ?? 1) };
    case "sub": case "resub": return { ...t, subs: t.subs + 1 };
    case "gift": return { ...t, gifts: t.gifts + (amount ?? 1) };
    case "kicks": return { ...t, kicks: t.kicks + (amount ?? 0) };
    case "raid": return { ...t, raids: t.raids + 1 };
  }
}

/** One channel's follows, subs, gifts, KICKs and raids, newest first, as they happen. */
export function createEvents() {
  const events = createStore<{ entries: readonly StreamEvent[]; totals: Totals; since: number }>({ entries: [], totals: NO_TOTALS, since: Date.now() });
  let seq = 0;
  // Restored events keep their ids, so a new one also carries its time.
  const nextId = (at: number) => `event-${at}-${++seq}`;
  let followers: number | null = null;
  const watchers = new Set<(e: StreamEvent) => void>();

  /** Rewards belong to the chat and the request queue: a busy channel redeems several every second. */
  function add(a: Activity, at: number) {
    const { kind } = a;
    if (kind === "reward") return;
    const event: StreamEvent = { id: nextId(at), a: { ...a, kind }, at };
    events.set((s) => ({ entries: [event, ...s.entries].slice(0, MAX_EVENTS), totals: counted(s.totals, event.a) }));
    watchers.forEach((fn) => fn(event));
  }

  /** The follower count as Kick reports it now. Rises in a row share one entry, so they don't push subs away. */
  function countFollowers(count: number, at: number) {
    const gained = followers === null ? 0 : count - followers;
    followers = count;
    if (gained <= 0) return;
    const [last, ...rest] = events.get().entries;
    if (last?.a.kind === "follow" && !last.a.user) {
      events.set((s) => ({
        entries: [{ ...last, a: { ...last.a, amount: (last.a.amount ?? 0) + gained }, at }, ...rest],
        totals: { ...s.totals, follows: s.totals.follows + gained },
      }));
      const event: StreamEvent = { id: nextId(at), a: { ...last.a, amount: gained }, at };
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
    startOver();
  }

  /** A new session: the counts start at zero, the follower count stays the one to measure from. */
  function startOver() {
    events.set({ entries: [], totals: NO_TOTALS, since: Date.now() });
  }

  /** Follows gained while away count too: they are the rise from the count kept with the rest. */
  function restore(saved: { events: readonly StreamEvent[]; totals: Totals; since: number; followers: number | null }) {
    followers = saved.followers;
    events.set({ entries: saved.events, totals: saved.totals, since: saved.since });
  }

  return { events, add, countFollowers, onEvent, reset, startOver, restore, followers: () => followers };
}

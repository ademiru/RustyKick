import { api } from "../api/commands";
import { fetchQuery } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { auth } from "./auth";
import { presence } from "./presence";
import { recordXp, xpHistory } from "./xpHistory";
import { gains } from "./xpMath";

/** Kick counts watch time in steps of two minutes from the moment it hears about the stream. */
export const XP_STEP_MS = 120_000;
/** A step shows on the account a moment later; look again once if it did not yet. */
const LOOK_MS = [8_000, 40_000];

export type XpGain = { amount: number; at: number; /** The level just reached, if this reached one. */ level: number | null };

/** XP that arrived on the account while this stream was earning: always read from Kick, never estimated. */
export const xpSession = createStore({ since: 0, total: 0, last: null as XpGain | null });
export const useXpSession = () => useStore(xpSession, (s) => s);

export function initXpSession(): () => void {
  let from: string | null = null;
  /** The level was read since earning began, so what comes on top of it is from now. */
  let based = false;
  let timers: number[] = [];

  const read = async () => {
    const me = auth.get().me;
    if (!me) return;
    const level = await fetchQuery(`level:${me.id}`, api.viewerLevel);
    recordXp(level.level, level.progressXp, level.xpToNextLevel);
  };
  const stop = () => {
    timers.forEach((id) => window.clearTimeout(id));
    timers = [];
  };
  const step = (since: number, n: number) => {
    const due = since + n * XP_STEP_MS;
    const before = xpSession.get().last?.at;
    timers = LOOK_MS.map((after, i) =>
      window.setTimeout(() => {
        if (i === 0 || xpSession.get().last?.at === before) void read().catch(() => {});
        if (i === LOOK_MS.length - 1) step(since, n + 1);
      }, Math.max(0, due + after - Date.now())),
    );
  };
  const follow = () => {
    const now = presence.get();
    const { since } = xpSession.get();
    if (now.active === !!since && (!now.active || now.from === from)) return;
    stop();
    if (!now.active) {
      xpSession.set({ since: 0 });
      return;
    }
    const start = Date.now();
    // A dropped connection goes on with its total; another stream starts its own.
    xpSession.set(now.from === from ? { since: start } : { since: start, total: 0, last: null });
    from = now.from;
    based = false;
    void read().then(() => (based = true), () => {});
    step(start, 1);
  };

  let seen = xpHistory.get().samples;
  const gained = () => {
    const { samples } = xpHistory.get();
    if (samples === seen) return;
    seen = samples;
    const [gain] = gains(samples.slice(-2));
    if (!based || !gain || !xpSession.get().since) return;
    const [a, b] = samples.slice(-2);
    xpSession.set((s) => ({ total: s.total + gain[1], last: { amount: gain[1], at: gain[0], level: b[1] > a[1] ? b[1] : null } }));
  };
  const offs = [presence.subscribe(follow), xpHistory.subscribe(gained)];
  follow();
  return () => {
    stop();
    offs.forEach((off) => off());
  };
}

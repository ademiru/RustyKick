import { api } from "../api/commands";
import { fetchQuery } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { auth } from "./auth";
import { presence } from "./presence";
import { recordXp, selectXpViewer } from "./xpHistory";
import { watchEvidence, xpEvidence, type XpGain } from "./xpMath";

type Check = "pending" | "unavailable" | "error";
const empty = {
  total: 0, minutes: 0, last: null as XpGain | null,
  xp: "pending" as Check, watch: "pending" as Check,
};
const xpSession = createStore(empty);
export const useXpSession = () => useStore(xpSession, (s) => s);

let check: (() => void) | undefined;
export function refreshProgress() {
  check?.();
}

/** Only compare fresh account readings within one uninterrupted playback interval.
 * The viewer socket can reconnect independently; it proves neither XP nor minutes. */
export function initXpSession(): () => void {
  let key = "";
  let segment = 0;
  let levelGain = xpEvidence();
  let watchGain = watchEvidence();
  let timer: number | undefined;
  const viewer = () => selectXpViewer(auth.get().me?.id ?? null);
  const stop = () => {
    window.clearInterval(timer);
    check = undefined;
  };
  const follow = () => {
    const now = presence.get();
    if (key === now.key && now.playing === !!check) return;
    stop();
    if (key !== now.key) {
      xpSession.set(empty);
      levelGain = xpEvidence();
      watchGain = watchEvidence();
    }
    key = now.key;
    const id = auth.get().me?.id;
    if (!now.playing || id == null) return;
    segment++;
    let baseline = true;
    xpSession.set({ xp: "pending", watch: "pending" });
    // A shared in-flight request might predate this segment. Do not use it as
    // the baseline for a new stream or include changes made while paused.
    let first = true;
    const fresh = async <T,>(key: string, fetch: () => Promise<T>): Promise<T> => {
      if (!first) return fetchQuery(key, fetch);
      let started = false;
      const request = fetchQuery(key, () => {
        started = true;
        return fetch();
      });
      if (started) return request;
      const result = await request;
      return check === poll ? fetchQuery(key, fetch) : result;
    };
    const poll = () => {
      void fresh(`level:${id}`, api.viewerLevel).then(({ level, progressXp, xpToNextLevel }) => {
        if (check !== poll) return;
        if (progressXp == null || xpToNextLevel == null) {
          xpSession.set({ xp: "unavailable" });
          return;
        }
        recordXp(id, level, progressXp, xpToNextLevel);
        const last = levelGain([Date.now(), level, progressXp, xpToNextLevel], baseline);
        baseline = false;
        xpSession.set(last ? { xp: "pending", last, total: xpSession.get().total + last.amount } : { xp: "pending" });
      }, () => {
        if (check === poll) xpSession.set({ xp: "error" });
      });
      void fresh(`challenges:${id}`, api.challenges).then((list) => {
        if (check !== poll) return;
        const minutes = watchGain(list, segment);
        xpSession.set({ watch: minutes == null ? "unavailable" : "pending", minutes: minutes ?? 0 });
      }, () => {
        if (check === poll) xpSession.set({ watch: "error" });
      });
      first = false;
    };
    check = poll;
    poll();
    // Check shortly after each two-minute watch report without replaying missed ticks after sleep.
    timer = window.setInterval(poll, 65_000);
  };
  const offs = [presence.subscribe(follow), auth.subscribe(viewer)];
  viewer();
  follow();
  return () => {
    stop();
    offs.forEach((off) => off());
    xpSession.set(empty);
  };
}

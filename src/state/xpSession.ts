import { api } from "../api/commands";
import { fetchQuery } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { auth } from "./auth";
import { presence, renewPresence } from "./presence";
import { recordXp, selectXpViewer } from "./xpHistory";
import { watchEvidence, xpEvidence, type XpGain } from "./xpMath";

/** Kick adds the XP of a report within a few seconds. */
const SETTLE_MS = 6_000;
/** Kick can lag, or refuse a reading: look again before the next report. */
const AGAIN_MS = 30_000;
/** Reports in a row without XP before the connection is replaced. */
const BARREN = 4;

const empty = {
  total: 0, minutes: 0, last: null as XpGain | null,
  /** Kick gives this account no XP counter. */
  unavailable: false,
  /** Reported again and again, and Kick added nothing. */
  barren: false,
};
const xpSession = createStore(empty);
export const useXpSession = () => useStore(xpSession, (s) => s);

let check: (() => void) | undefined;
export function refreshProgress() {
  check?.();
}

/** Reads the account right after each watch report, and only compares fresh readings within one
 * uninterrupted playback interval. The viewer socket proves neither XP nor minutes. */
export function initXpSession(): () => void {
  let key = "";
  let segment = 0;
  let levelGain = xpEvidence();
  let watchGain = watchEvidence();
  let timer: number | undefined;
  let reports = 0;
  let barren = 0;
  const viewer = () => selectXpViewer(auth.get().me?.id ?? null);
  const stop = () => {
    window.clearTimeout(timer);
    check = undefined;
  };
  const follow = () => {
    const now = presence.get();
    if (key === now.key && now.playing === !!check) {
      if (check && now.reports !== reports) {
        reports = now.reports;
        // The first report only opens the count; each one after it is worth XP.
        if (reports > 1) {
          barren++;
          later(SETTLE_MS, true);
        }
      }
      return;
    }
    stop();
    if (key !== now.key) {
      barren = 0;
      xpSession.set(empty);
      levelGain = xpEvidence();
      watchGain = watchEvidence();
    }
    key = now.key;
    reports = now.reports;
    const id = auth.get().me?.id;
    if (!now.playing || id == null) return;
    segment++;
    let baseline = true;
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
          xpSession.set({ unavailable: true });
          return;
        }
        recordXp(id, level, progressXp, xpToNextLevel);
        const last = levelGain([Date.now(), level, progressXp, xpToNextLevel], baseline);
        baseline = false;
        if (last) {
          barren = 0;
          window.clearTimeout(timer);
          xpSession.set({ last, total: xpSession.get().total + last.amount, unavailable: false, barren: false });
        } else if (barren >= BARREN) {
          barren = 0;
          xpSession.set({ barren: true });
          renewPresence();
        }
      }, () => {});
      void fresh(`challenges:${id}`, api.challenges).then((list) => {
        if (check !== poll) return;
        xpSession.set({ minutes: watchGain(list, segment) ?? 0 });
      }, () => {});
      first = false;
    };
    check = poll;
    poll();
  };
  /** One reading after `wait`, and a second one unless the first already found the XP. */
  const later = (wait: number, again: boolean) => {
    window.clearTimeout(timer);
    const poll = check;
    timer = window.setTimeout(() => {
      if (again) later(AGAIN_MS, false);
      poll?.();
    }, wait);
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

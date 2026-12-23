import { arrayOf, isBool, isNum, isObj, isStr, load, save } from "../lib/storage.ts";
import type { CapturedLink } from "./chatLinks";
import { NO_TOTALS, type StreamEvent, type Totals } from "./chatEvents.ts";

/** What streamer mode must not lose to a crash, an update or a glance at another channel. */
export type Desk = {
  savedAt: number;
  since: number;
  links: readonly CapturedLink[];
  /** Messages already taken in, so the history read on return adds only what was missed. */
  handled: readonly string[];
  accepting: boolean;
  events: readonly StreamEvent[];
  totals: Totals;
  followers: number | null;
};

/** Longer than a break in a stream, shorter than the time to the next one. */
export const DESK_HOURS = 10;
const PREFIX = "desk:";

const orNull = <T,>(valid: (v: unknown) => v is T) => (v: unknown): v is T | null => v === null || valid(v);
const isLink = (v: unknown): v is CapturedLink => {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.username) || !isStr(v.at) || !isBool(v.song)) return false;
  if (v.url === null) return v.song && isStr(v.request);
  // It is opened in the browser, so a damaged entry must not become some other kind of address.
  return isStr(v.url) && /^https?:\/\//.test(v.url) && URL.canParse(v.url);
};
const KINDS = ["follow", "sub", "resub", "gift", "kicks", "raid"];
const isEvent = (v: unknown): v is StreamEvent =>
  isObj(v) && isStr(v.id) && isNum(v.at) && isObj(v.a) && isStr(v.a.kind) && KINDS.includes(v.a.kind) &&
  orNull(isStr)(v.a.user) && orNull(isStr)(v.a.title) && orNull(isStr)(v.a.text) && orNull(isNum)(v.a.amount) && arrayOf(isStr)(v.a.names);
const isTotals = (v: unknown): v is Totals => isObj(v) && Object.keys(NO_TOTALS).every((k) => isNum(v[k]));

export const isDesk = (v: unknown): v is Desk =>
  isObj(v) && isNum(v.savedAt) && isNum(v.since) && arrayOf(isLink)(v.links) && arrayOf(isStr)(v.handled) &&
  isBool(v.accepting) && arrayOf(isEvent)(v.events) && isTotals(v.totals) && orNull(isNum)(v.followers);

export const fresh = (desk: Desk, now: number) => now >= desk.savedAt && now - desk.savedAt < DESK_HOURS * 3_600_000;

/** The channel's desk from earlier today. Old ones are dropped on the way. */
export function openDesk(channelId: number, now = Date.now()): Desk | null {
  let found: Desk | null = null;
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(`kicik.${PREFIX}`)) continue;
    const name = key.slice("kicik.".length);
    const desk = load<Desk | null>(name, null, isDesk);
    if (!desk || !fresh(desk, now)) localStorage.removeItem(key);
    else if (name === `${PREFIX}${channelId}`) found = desk;
  }
  return found;
}

export const keepDesk = (channelId: number, desk: Desk) => save(`${PREFIX}${channelId}`, desk);

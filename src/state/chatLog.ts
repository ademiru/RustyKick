import type { ChatMessage } from "../api/types";
import type { ModRow } from "./chat";
import { createStore } from "../lib/store";

/** Everything seen in an open chat since joining it. Kept in memory only, outside the rendered list. */
export type Entry = { m: ChatMessage; deleted: boolean };
export type Person = { username: string; count: number; replies: number; last: number; role: Role; color: string | null };
export type Role = "broadcaster" | "moderator" | "vip" | "og" | "subscriber" | "viewer";

const MAX = 8000;

const ROLES: Role[] = ["broadcaster", "moderator", "vip", "og", "subscriber"];
export const roleOf = (m: ChatMessage): Role =>
  ROLES.find((r) => m.badges.some((b) => b.type === r || (r === "subscriber" && b.type === "founder"))) ?? "viewer";

export function createLog() {
  const log = {
    entries: [] as Entry[],
    byId: new Map<string, Entry>(),
    people: new Map<string, Person>(),
    emotes: new Map<number, { name: string; src: string; count: number }>(),
    actions: [] as ModRow[],
    /** Messages per minute since joining, oldest first. */
    minutes: [] as number[],
    since: Date.now(),
    total: 0,
  };

  /** Bumped at most twice a second, so open panels refresh without following every message. */
  const logVersion = createStore({ v: 0 });
  let timer = 0;
  const changed = () => {
    timer ||= window.setTimeout(() => {
      timer = 0;
      logVersion.set((s) => ({ v: s.v + 1 }));
    }, 500);
  };

  let channel: number | null = null;
  function resetLog(channelId: number | null) {
    if (channelId === channel && channelId !== null) return;
    channel = channelId;
    log.entries = [];
    log.byId.clear();
    log.people.clear();
    log.emotes.clear();
    log.actions = [];
    log.minutes = [];
    log.since = Date.now();
    log.total = 0;
    changed();
  }

  function logMessage(m: ChatMessage) {
    if (log.byId.has(m.id)) return;
    const entry = { m, deleted: false };
    log.entries.push(entry);
    log.byId.set(m.id, entry);
    if (log.entries.length > MAX + 500) {
      for (const old of log.entries.splice(0, 500)) log.byId.delete(old.m.id);
    }
    log.total++;
    const minute = Math.floor((Date.now() - log.since) / 60_000);
    while (log.minutes.length <= minute) log.minutes.push(0);
    log.minutes[minute]++;
    const key = m.user.username.toLowerCase();
    const p = log.people.get(key) ?? { username: m.user.username, count: 0, replies: 0, last: 0, role: "viewer", color: null };
    p.count++;
    if (m.replyTo) p.replies++;
    p.last = Date.now();
    p.role = roleOf(m);
    p.color = m.user.color;
    log.people.set(key, p);
    for (const t of m.tokens) {
      if (!("emote" in t)) continue;
      const e = log.emotes.get(t.emote.id) ?? { name: t.emote.name, src: t.emote.src, count: 0 };
      e.count++;
      log.emotes.set(t.emote.id, e);
    }
    changed();
  }

  function logDeleted(id: string) {
    const e = log.byId.get(id);
    if (e) e.deleted = true;
    changed();
  }

  /** Return the retired row so the chat timeline also stops its countdown. */
  function logAction(row: ModRow): ModRow | undefined {
    const key = row.user.toLowerCase();
    const index = log.actions.findIndex((a) => a.user.toLowerCase() === key);
    const prior = log.actions[index];
    let retired: ModRow | undefined;
    if (prior && prior.action !== "unban" && (prior.until == null || prior.until > row.at)) {
      retired = { ...prior, ended: row.action === "unban" ? "lifted" : "replaced" };
      log.actions[index] = retired;
    }
    log.actions.unshift(row);
    if (log.actions.length > 500) log.actions.pop();
    if (row.action !== "unban") {
      for (const e of log.entries) if (e.m.user.username.toLowerCase() === key) e.deleted = true;
    }
    changed();
    return retired;
  }

  return { log, logVersion, resetLog, logMessage, logDeleted, logAction };
}

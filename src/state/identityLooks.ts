import type { ChatIdentity } from "../api/types";
import { createStore } from "../lib/store.ts";

/** `saved` is what Kick has, `now` what is shown; they differ only until a save is answered. */
export type Look = { saved: ChatIdentity | null; now: ChatIdentity | null; busy: boolean; error: unknown };

/** Kick shows this many badges of the channel, and as many of the others. */
const PER_SECTION = 4;
const SETTLE_MS = 700;
/** Kick soon refuses to answer when a look is asked for often. */
const FRESH_MS = 60_000;

/**
 * Your look, which Kick keeps per channel, color included. Choices show at once and are saved together shortly after the last one;
 * saves never overlap, and a refused one returns to what Kick has.
 */
export function createLooks({ read, write, refused }: {
  read: (channelId: number, userId: number) => Promise<ChatIdentity>;
  write: (channelId: number, userId: number, color: string | null, badges: string[]) => Promise<ChatIdentity>;
  refused: (error: unknown) => void;
}) {
  const store = createStore({ map: {} as Record<string, Look> });
  const jobs = new Map<string, { timer?: ReturnType<typeof setTimeout>; running: boolean; readAt?: number }>();
  const keyOf = (channelId: number, userId: number) => `${userId}:${channelId}`;
  const put = (key: string, patch: Partial<Look>) => store.set((s) => ({
    map: { ...s.map, [key]: { ...(s.map[key] ?? { saved: null, now: null, busy: false, error: null }), ...patch } },
  }));
  const jobOf = (key: string) => {
    let job = jobs.get(key);
    if (!job) jobs.set(key, (job = { running: false }));
    return job;
  };

  /** Reads it again after a while, since it may have changed on kick.com, but never over an unsaved choice. */
  async function open(channelId: number, userId: number) {
    const key = keyOf(channelId, userId);
    const job = jobOf(key);
    if (store.get().map[key]?.busy || (job.readAt !== undefined && Date.now() - job.readAt < FRESH_MS)) return;
    put(key, { busy: true, error: null });
    try {
      const saved = await read(channelId, userId);
      job.readAt = Date.now();
      const look = store.get().map[key];
      put(key, { saved, now: look.now === look.saved ? saved : look.now, busy: false });
    } catch (error) {
      put(key, { busy: false, error });
    }
    if (pending(key)) schedule(channelId, userId, 0);
  }

  const pending = (key: string) => {
    const look = store.get().map[key];
    return !!look?.now && look.now !== look.saved;
  };

  function schedule(channelId: number, userId: number, wait = SETTLE_MS) {
    const job = jobOf(keyOf(channelId, userId));
    clearTimeout(job.timer);
    job.timer = setTimeout(() => void run(channelId, userId), wait);
  }

  async function run(channelId: number, userId: number) {
    const key = keyOf(channelId, userId);
    const job = jobOf(key);
    const look = store.get().map[key];
    if (job.running || look?.busy || !look?.saved || !look.now || !pending(key)) return;
    const sent = look.now;
    job.running = true;
    put(key, { busy: true });
    try {
      const saved = await write(channelId, userId, sent.color !== look.saved.color ? sent.color : null, sent.badges.filter((b) => b.selected).map((b) => b.key));
      put(key, { saved, now: store.get().map[key].now === sent ? saved : store.get().map[key].now, busy: false });
    } catch (error) {
      const now = store.get().map[key];
      put(key, { now: now.now === sent ? now.saved : now.now, busy: false });
      job.readAt = undefined;
      refused(error);
    } finally {
      job.running = false;
    }
    if (pending(key)) schedule(channelId, userId);
  }

  function edit(channelId: number, userId: number, change: (now: ChatIdentity) => ChatIdentity | null) {
    const key = keyOf(channelId, userId);
    const look = store.get().map[key];
    const next = look?.now && change(look.now);
    if (!look || !next) return;
    put(key, { now: look.saved && same(next, look.saved) ? look.saved : next });
    if (pending(key)) schedule(channelId, userId);
  }

  const setColor = (channelId: number, userId: number, color: string) =>
    edit(channelId, userId, (now) => (now.color === color ? null : { ...now, color }));

  const worn = (id: ChatIdentity, channel: boolean) => id.badges.filter((b) => b.selected && b.channel === channel).length;

  /** Puts a badge on or takes it off; a full section takes no more. */
  const toggleBadge = (channelId: number, userId: number, key: string) =>
    edit(channelId, userId, (now) => {
      const badge = now.badges.find((b) => b.key === key);
      if (!badge || (!badge.selected && worn(now, badge.channel) >= PER_SECTION)) return null;
      return { ...now, badges: now.badges.map((b) => (b === badge ? { ...b, selected: !b.selected } : b)) };
    });

  return { store, open, setColor, toggleBadge, worn, PER_SECTION };
}

/** Back to what is saved: nothing to send. */
const same = (a: ChatIdentity, b: ChatIdentity) =>
  a.color === b.color && a.badges.every((x, i) => x.key === b.badges[i]?.key && x.selected === b.badges[i].selected);

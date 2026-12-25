import { createContext, useContext } from "react";
import { api, toApiError, type ApiError } from "../api/commands";
import { on } from "../api/events";
import type { Activity, ChannelStanding, ChatMessage, ChatModes, ChatStatus } from "../api/types";
import { t } from "../lib/i18n";
import { invalidate } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { auth } from "./auth";
import { createChatLinks, type ActivityPart } from "./chatLinks";
import { createEvents } from "./chatEvents";
import { createLog } from "./chatLog";
import { keepDesk, openDesk } from "./desk";
import { createTools } from "./chatTools";
import { addNote, claimInbox } from "./inbox";
import { chime, isMention } from "./mentions";
import { multiLatency } from "../multi/state";
import { createOutbox, tokensOf, type Fate } from "./outbox";
import { liveLatency, player, type Source } from "./player";
import { prefs } from "./prefs";
import { redemptionSeen } from "./redemptions";

export type Row =
  | { kind: "msg"; id: string; m: ChatMessage; deleted?: boolean; fate?: Fate; odd: boolean }
  | { kind: "sys"; id: string; text: string; link?: { label: string; slug: string } }
  | ActivityRow
  | ModRow;

export type ActivityRow = { kind: "activity"; id: string; a: Activity; at: number; parts?: ActivityPart[] };

/** A ban, timeout or lift as it happened in chat; `until` is when a timeout runs out (ms). */
export type ModRow = {
  kind: "mod";
  id: string;
  action: "ban" | "timeout" | "unban";
  user: string;
  moderator: string | null;
  minutes: number | null;
  reason: string | null;
  ended?: "lifted" | "replaced";
  until: number | null;
  /** When it happened (ms). */
  at: number;
  /** The last thing they wrote here, when it is still on screen. */
  lastMessage: string | null;
};

/** You, timed out or banned in this channel: shown over the message box until it runs out. */
type MyMute = Pick<ModRow, "user" | "until" | "moderator" | "reason" | "at" | "minutes"> & {
  permanent: boolean;
  /** Learned from Kick on entering, not from the action itself: no moderator or reason is known. */
  earlier?: boolean;
};

export type ChatTarget = { channelId: number; chatroomId: number; slug: string; name: string; modes: ChatModes };

export type ChatState = {
  target: ChatTarget | null;
  rows: Row[];
  /** Rows that arrived while the user scrolled up; appended when they jump back down. */
  pending: Row[];
  paused: boolean;
  pinned: { message: ChatMessage; finishAt: string | null } | null;
  modes: ChatModes | null;
  status: ChatStatus;
  history: "loading" | "ready" | "error";
  historyError: ApiError | null;
  muted: MyMute | null;
};

/** DOM cap: rendering more than this hurts scroll and insert smoothness at busy chats. */
export const MAX_ROWS = 200;

let sysSeq = 0;
const isMe = (username: string) => auth.get().me?.username.toLowerCase() === username.toLowerCase();
const joinError = t("Couldn't connect to chat", "Sohbete bağlanılamadı");

function modesText(prev: ChatModes | null, next: ChatModes): string[] {
  const out: string[] = [];
  if ((prev?.slow ?? null) !== next.slow)
    out.push(next.slow ? t(`Slow mode enabled: ${next.slow}s`, `Yavaş mod açıldı: ${next.slow} sn`) : t("Slow mode disabled", "Yavaş mod kapatıldı"));
  if ((prev?.followersOnly ?? null) !== next.followersOnly)
    out.push(next.followersOnly !== null ? t("Followers-only mode enabled", "Takipçi modu açıldı") : t("Followers-only mode disabled", "Takipçi modu kapatıldı"));
  if (!!prev?.subscribersOnly !== next.subscribersOnly)
    out.push(next.subscribersOnly ? t("Subscribers-only mode enabled", "Abone modu açıldı") : t("Subscribers-only mode disabled", "Abone modu kapatıldı"));
  if (!!prev?.emotesOnly !== next.emotesOnly)
    out.push(next.emotesOnly ? t("Emote-only mode enabled", "Yalnızca emote modu açıldı") : t("Emote-only mode disabled", "Yalnızca emote modu kapatıldı"));
  return out;
}

/** One open chat: its messages, log and tools, whatever other chat is open next to it. */
function createRoom(id: number) {
  const { log, logVersion, resetLog, logMessage, logDeleted, logAction } = createLog();
  const feed = createChatLinks(() => prefs.get().songLimit);
  const strip = createEvents();
  const tools = createTools();

  const chat = createStore<ChatState>({
    target: null,
    rows: [],
    pending: [],
    paused: false,
    pinned: null,
    modes: null,
    status: "offline",
    history: "loading",
    historyError: null,
    muted: null,
  });

  let seq = 0;
  let parity = false;
  /** Alternates with every message, so stripes stay put while old rows drop off the top. */
  const msgRow = (m: ChatMessage): Extract<Row, { kind: "msg" }> => ({ kind: "msg", id: m.id, m, odd: (parity = !parity) });
  let historyDone = false;

  // ---------------------------------------------------------------- frame batching

  type Op =
    | { t: "add"; row: Row }
    | { t: "delete"; id: string; fate: Fate }
    /** A row that turned out to be wrong. */
    | { t: "drop"; id: string }
    | { t: "ban"; username: string }
    | { t: "retire"; row: ModRow }
    | { t: "clear" };

  /** Deletions of messages not on screen (yet): Kick can remove one before the feed brings it. */
  const gone = new Map<string, Fate>();

  let queue: Op[] = [];
  let frame = 0;

  function enqueue(op: Op) {
    queue.push(op);
    if (!frame && historyDone) frame = requestAnimationFrame(flush);
  }

  function flush() {
    frame = 0;
    if (!queue.length) return;
    const ops = queue;
    queue = [];
    const s = chat.get();
    let rows = s.rows;
    let pending = s.pending;
    let copied = false;
    const own = () => {
      if (!copied) {
        rows = rows.slice();
        pending = pending.slice();
        copied = true;
      }
    };
    for (const op of ops) {
      own();
      if (op.t === "add") {
        if (rows.some((r) => r.id === op.row.id) || pending.some((r) => r.id === op.row.id)) continue;
        let row = op.row;
        const fate = gone.get(row.id);
        if (row.kind === "msg" && fate) row = { ...row, deleted: true, fate };
        if (row.kind === "msg" && !row.deleted) feed.capture(row.m);
        if (row.kind === "activity") row.parts = feed.captureActivity(row.id, row.a, row.at);
        (s.paused ? pending : rows).push(row);
      } else if (op.t === "retire") {
        for (const list of [rows, pending]) {
          const index = list.findIndex((r) => r.id === op.row.id);
          if (index >= 0) list[index] = op.row;
        }
      } else if (op.t === "drop") {
        rows = rows.filter((r) => r.id !== op.id);
        pending = pending.filter((r) => r.id !== op.id);
      } else if (op.t === "delete") {
        feed.deleted(op.id);
        gone.set(op.id, op.fate);
        if (gone.size > 200) gone.delete(gone.keys().next().value!);
        const mark = (r: Row): Row => (r.kind === "msg" && r.id === op.id ? { ...r, deleted: true, fate: r.fate ?? op.fate } : r);
        rows = rows.map(mark);
        pending = pending.map(mark);
      } else if (op.t === "ban") {
        const name = op.username.toLowerCase();
        feed.banned(name);
        const mark = (r: Row): Row =>
          r.kind === "msg" && r.m.user.username.toLowerCase() === name ? { ...r, deleted: true } : r;
        rows = rows.map(mark);
        pending = pending.map(mark);
      } else {
        feed.chatCleared();
        rows = [];
        pending = [];
      }
    }
    if (rows.length > MAX_ROWS) rows = rows.slice(-MAX_ROWS);
    if (pending.length > MAX_ROWS) pending = pending.slice(-MAX_ROWS);
    feed.publish();
    chat.set({ rows, pending });
  }

  // ---------------------------------------------------------------- video sync

  let waiting: { due: number; run: () => void }[] = [];
  let syncTimer = 0;

  /** Runs a chat event now, or when the video reaches the moment it happened. Order is kept. */
  function atVideoTime(run: () => void) {
    const { source } = player.get();
    const target = chat.get().target;
    const behind = !target ? null : source?.kind === "live" && source.channel.id === target.channelId ? liveLatency() : multiLatency(target.channelId);
    const delay = prefs.get().chatSync ? (behind ?? 0) : 0;
    const last = waiting.length ? waiting[waiting.length - 1].due : 0;
    const due = Math.max(last, performance.now() + Math.min(delay, 60) * 1000);
    if (delay <= 0 && !waiting.length) run();
    else {
      waiting.push({ due, run });
      if (!syncTimer) syncTimer = window.setTimeout(release, Math.max(0, waiting[0].due - performance.now()));
    }
  }

  function release() {
    syncTimer = 0;
    const now = performance.now();
    while (waiting.length && waiting[0].due <= now + 5) waiting.shift()!.run();
    if (waiting.length) syncTimer = window.setTimeout(release, Math.max(0, waiting[0].due - performance.now()));
  }

  function dropWaiting() {
    window.clearTimeout(syncTimer);
    syncTimer = 0;
    waiting = [];
  }

  function sys(text: string, link?: { label: string; slug: string }) {
    enqueue({ t: "add", row: { kind: "sys", id: `sys-${++sysSeq}`, text, link } });
  }

  // ---------------------------------------------------------------- your own messages

  const outbox = createOutbox({
    show: (m, fate) => enqueue({ t: "add", row: { ...msgRow(m), deleted: true, fate } }),
    drop: (id) => enqueue({ t: "drop", id }),
    async history() {
      const my = seq;
      const target = chat.get().target;
      const msgs = target && (await api.chatHistory(target.channelId).catch(() => null));
      if (!msgs || my !== seq) return null;
      const me = auth.get().me?.id;
      const have = new Set([...chat.get().rows, ...chat.get().pending].map((r) => r.id));
      for (const m of msgs) {
        if (m.user.id !== me || have.has(m.id) || log.byId.has(m.id)) continue;
        logMessage(m);
        enqueue({ t: "add", row: msgRow(m) });
        outbox.arrived(m);
      }
      return msgs;
    },
  });

  /** Keeps a message in sight until chat shows it. Returns the reference to send it with. */
  function sending(content: string, reply: ChatMessage | null): string {
    const id = crypto.randomUUID();
    const me = auth.get().me!;
    // Name color and badges as chat last showed them; Kick alone knows what you wear here.
    let last: ChatMessage | undefined;
    for (let i = log.entries.length - 1; i >= 0 && !last; i--) if (log.entries[i].m.user.id === me.id) last = log.entries[i].m;
    outbox.open({
      id, at: new Date().toISOString(), badges: last?.badges ?? [], tokens: tokensOf(content),
      user: last?.user ?? { id: me.id, username: me.username, slug: me.username.toLowerCase(), color: null },
      replyTo: reply && { id: reply.id, user: reply.user.username, text: reply.tokens.map((tk) => ("emote" in tk ? tk.emote.name : tk.text)).join("") },
    });
    return id;
  }

  /** What `username` last wrote among the rows still kept, as plain text. */
  function lastSaid(username: string): string | null {
    const name = username.toLowerCase();
    const { rows, pending } = chat.get();
    for (const list of [queue, pending, rows]) {
      for (let i = list.length - 1; i >= 0; i--) {
        const entry = list[i];
        const r = "t" in entry ? (entry.t === "add" ? entry.row : null) : entry;
        if (r?.kind !== "msg" || r.deleted || r.m.user.username.toLowerCase() !== name) continue;
        return r.m.tokens.map((tk) => ("emote" in tk ? tk.emote.name : tk.text)).join("").trim() || null;
      }
    }
    return null;
  }

  function modRow(event: Omit<ModRow, "kind" | "id" | "lastMessage">) {
    const lastMessage = event.action === "unban" ? null : lastSaid(event.user);
    const row: ModRow = { kind: "mod", id: `mod-${++sysSeq}`, lastMessage, ...event };
    const retired = logAction(row);
    if (retired) enqueue({ t: "retire", row: retired });
    enqueue({ t: "add", row });
  }

  /** The page shows your restriction too, and a kept answer must not bring an old one back. */
  const recheckStanding = () => invalidate(`standing:${chat.get().target?.slug}:`);

  // ---------------------------------------------------------------- desk

  /** The channel whose queue and events are written to disk; set once streamer mode opens on it. */
  let kept: number | null = null;
  let saving = 0;

  function saveDesk() {
    window.clearTimeout(saving);
    saving = 0;
    if (kept === null || chat.get().target?.channelId !== kept) return;
    const { entries, totals, since } = strip.events.get();
    const { entries: links, accepting } = feed.links.get();
    keepDesk(kept, { savedAt: Date.now(), since, links, handled: feed.handled(), accepting, events: entries, totals, followers: strip.followers() });
  }
  const changed = () => {
    if (kept !== null) saving ||= window.setTimeout(saveDesk, 1000);
  };
  feed.links.subscribe(changed);
  strip.events.subscribe(changed);

  function keep() {
    const id = chat.get().target?.channelId ?? null;
    if (id === kept) return;
    kept = id;
    changed();
  }

  function startSession() {
    strip.startOver();
    feed.clearOpened();
  }

  // ---------------------------------------------------------------- a break in the connection

  /** When the last message came in, so the ones missed during a break can be told from old ones. */
  let heardAt = 0;
  let joined = false;
  let brokeAt: number | null = null;

  function onStatus(state: ChatStatus) {
    chat.set({ status: state });
    if (state !== "connected") {
      if (joined) brokeAt ??= heardAt;
      return;
    }
    joined = true;
    const since = brokeAt;
    brokeAt = null;
    const target = chat.get().target;
    if (since === null || !target) return;
    void fillGap(target.channelId, since, seq, 3);
  }

  /** Kick replays nothing after a reconnect; its recent history fills the hole. */
  async function fillGap(channelId: number, since: number, my: number, tries: number): Promise<void> {
    const msgs = await api.chatHistory(channelId).catch(() => null);
    if (my !== seq) return;
    if (!msgs) {
      // Right after a break the network, or Kick's rate limit, may need a moment more.
      if (tries > 1) window.setTimeout(() => my === seq && void fillGap(channelId, since, my, tries - 1), 6000);
      return;
    }
    const { rows, pending } = chat.get();
    const have = new Set([...rows, ...pending].map((r) => r.id));
    for (const m of msgs) {
      if (have.has(m.id) || log.byId.has(m.id) || Date.parse(m.at) < since) continue;
      if (m.user.id === auth.get().me?.id) outbox.arrived(m);
      logMessage(m);
      enqueue({ t: "add", row: msgRow(m) });
    }
  }

  // ---------------------------------------------------------------- target

  function setTarget(t: ChatTarget | null) {
    const prev = chat.get().target;
    if (prev?.channelId === t?.channelId) {
      if (t && prev) chat.set({ target: t });
      return;
    }
    saveDesk();
    kept = null;
    joined = false;
    brokeAt = null;
    heardAt = 0;
    const my = ++seq;
    if (prev) api.chatLeave(prev.channelId).catch(() => {});
    queue = [];
    gone.clear();
    outbox.reset();
    dropWaiting();
    resetLog(t?.channelId ?? null);
    feed.reset();
    strip.reset();
    const desk = t && openDesk(t.channelId);
    if (desk) {
      feed.restore(desk);
      strip.restore(desk);
      kept = t.channelId;
    }
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    historyDone = false;
    chat.set({
      target: t,
      rows: [],
      pending: [],
      paused: false,
      pinned: null,
      muted: null,
      modes: t?.modes ?? null,
      status: t ? "connecting" : "offline",
      history: "loading",
      historyError: null,
    });
    if (!t) return;
    api
      .chatHistory(t.channelId)
      .then((msgs) => {
        if (my !== seq) return;
        for (const m of msgs) {
          feed.capture(m);
          heardAt = Math.max(heardAt, Date.parse(m.at) || 0);
        }
        feed.publish();
        chat.set({
          rows: msgs.slice(-MAX_ROWS).map(msgRow),
          history: "ready",
        });
      })
      .catch((e: unknown) => {
        if (my !== seq) return;
        chat.set({ history: "error", historyError: toApiError(e) });
      })
      .finally(() => {
        if (my !== seq) return;
        historyDone = true;
        if (queue.length) frame = requestAnimationFrame(flush);
        api.chatJoin(t.channelId, t.chatroomId).catch((e: unknown) => {
          if (my === seq) {
            chat.set({ status: "offline" });
            if (toApiError(e).kind !== "network") sys(joinError);
          }
        });
      });
  }

  /** What Kick says about you on entering. A restriction seen happening just now is newer than that answer. */
  function applyOwnBan(channelId: number, ban: ChannelStanding["ban"]) {
    const me = auth.get().me;
    if (!me || !mine(channelId)) return;
    const now = Date.now();
    const { muted } = chat.get();
    if (muted && !muted.earlier && now - muted.at < 15_000) return;
    const until = ban?.until ? Date.parse(ban.until) : null;
    if (!ban || (!ban.permanent && (until === null || !(until > now)))) {
      if (muted) chat.set({ muted: null });
      return;
    }
    // The live event names the moderator and the reason; keep it while it is the same restriction.
    if (muted && !muted.earlier && muted.permanent === ban.permanent && Math.abs((muted.until ?? 0) - (ban.permanent ? 0 : until!)) < 5_000) return;
    const at = ban.since ? Date.parse(ban.since) : now;
    chat.set({
      muted: {
        user: me.username, permanent: ban.permanent, until: ban.permanent ? null : until, at, earlier: true,
        minutes: ban.permanent || !ban.since ? null : Math.max(1, Math.round((until! - at) / 60_000)), moderator: null, reason: null,
      },
    });
  }

  function retryChat() {
    const t = chat.get().target;
    if (!t) return;
    const { muted } = chat.get();
    setTarget(null);
    setTarget(t);
    chat.set({ muted });
  }

  function setPaused(paused: boolean) {
    const s = chat.get();
    if (s.paused === paused) return;
    if (paused) chat.set({ paused });
    else chat.set({ paused, rows: [...s.rows, ...s.pending].slice(-MAX_ROWS), pending: [] });
  }

  // ---------------------------------------------------------------- events

  const mine = (channelId: number) => chat.get().target?.channelId === channelId;

  /** Shows the modes Kick reports and notes what changed. */
  function applyModes(channelId: number, next: ChatModes) {
    if (!mine(channelId)) return;
    const prev = chat.get().modes;
    chat.set({ modes: next });
    for (const line of modesText(prev, next)) sys(line);
  }

  function markDeleted(channelId: number, id: string, fate: Fate = { by: "you", rules: [] }) {
    if (!mine(channelId)) return;
    logDeleted(id);
    enqueue({ t: "delete", id, fate });
  }

  function listen() {
    return [
      on("chat:message", (p) => {
        if (!mine(p.channelId)) return;
        heardAt = Math.max(heardAt, Date.parse(p.message.at) || 0);
        hearMessage(p.channelId, p.message);
        const add = () => {
          logMessage(p.message);
          enqueue({ t: "add", row: msgRow(p.message) });
          if (!isMention(p.message, auth.get().me?.username ?? null)) return;
          const target = chat.get().target;
          if (target) {
            const { id, user, tokens } = p.message;
            const text = tokens.map((tk) => ("emote" in tk ? tk.emote.name : tk.text)).join("").trim();
            addNote({ id: `mention:${id}`, kind: "mention", title: `${user.username} · ${target.name}`, text, slug: target.slug, image: null }, Date.now(), document.hasFocus());
          }
          if (prefs.get().chatSound) chime();
        };
        // Your own words should appear when you send them, not when the video catches up.
        if (p.message.user.id === auth.get().me?.id) {
          outbox.arrived(p.message);
          add();
        } else atVideoTime(add);
      }),
      on("chat:deleted", (p) => {
        if (!mine(p.channelId)) return;
        const remove = () => markDeleted(p.channelId, p.messageId, { by: p.automatic ? "automatic" : "person", rules: p.rules });
        if (log.byId.get(p.messageId)?.m.user.id === auth.get().me?.id) remove();
        else atVideoTime(remove);
      }),
      on("chat:withheld", (p) => {
        if (mine(p.channelId)) outbox.withheld(p.clientRef);
      }),
      on("chat:userBanned", (p) => {
        if (!mine(p.channelId)) return;
        // Input restrictions take effect immediately, even with video-delayed chat.
        const at = Date.now();
        const parsed = p.expiresAt ? Date.parse(p.expiresAt) : NaN;
        const until = p.permanent ? null : Number.isFinite(parsed) ? parsed : p.minutes ? at + p.minutes * 60_000 : null;
        const info = { at, user: p.username, moderator: p.moderator, reason: p.reason, minutes: p.minutes, until };
        if (isMe(p.username)) {
          chat.set({ muted: { ...info, permanent: p.permanent } });
          recheckStanding();
        }
        atVideoTime(() => {
          modRow({ ...info, action: p.permanent ? "ban" : "timeout" });
          enqueue({ t: "ban", username: p.username });
        });
      }),
      on("chat:userUnbanned", (p) => {
        if (!mine(p.channelId)) return;
        const at = Date.now();
        if (isMe(p.username)) {
          chat.set({ muted: null });
          recheckStanding();
        }
        atVideoTime(() => modRow({ at, action: "unban", user: p.username, moderator: p.moderator, reason: null, minutes: null, until: null }));
      }),
      on("chat:cleared", (p) => {
        if (!mine(p.channelId)) return;
        // Nothing to keep in step with the video: what still waits for it was cleared too.
        dropWaiting();
        enqueue({ t: "clear" });
        sys(t("A moderator cleared the chat", "Sohbet bir moderatör tarafından temizlendi"));
      }),
      on("chat:activity", (p) => {
        if (!mine(p.channelId)) return;
        strip.add(p.activity, Date.now());
        const slug = chat.get().target?.slug;
        if (p.activity.kind === "reward" && slug) redemptionSeen(slug);
        // Kick doesn't announce follows in chat, and renewals already have their own message.
        if (p.activity.kind === "follow" || p.activity.kind === "resub") return;
        const add = () => enqueue({ t: "add", row: { kind: "activity", id: `act-${++sysSeq}`, a: p.activity, at: Date.now() } });
        if (p.activity.user && isMe(p.activity.user)) add();
        else atVideoTime(add);
      }),
      on("chat:pinned", (p) => {
        if (mine(p.channelId)) chat.set({ pinned: p.message ? { message: p.message, finishAt: p.finishAt } : null });
      }),
      on("chat:modes", (p) => applyModes(p.channelId, p.chatModes)),
      on("chat:status", (p) => {
        if (mine(p.channelId)) onStatus(p.state);
      }),
      on("channel:host", (p) => {
        if (mine(p.channelId)) sys(t(`Redirecting to ${p.target.name}`, `Yayın ${p.target.name} kanalına yönlendiriliyor`), {
          label: t("Go to channel", "Kanala git"),
          slug: p.target.slug,
        });
      }),
    ];
  }

  return {
    id, chat, log, logVersion, tools, setTarget, setPaused, retryChat, applyModes, applyOwnBan, markDeleted, listen,
    sending, accepted: outbox.accepted, refused: outbox.cancel,
    links: feed.links, dismissLink: feed.dismissLink, clearLinks: feed.clearLinks, markOpened: feed.markOpened,
    promote: feed.promote, clearOpened: feed.clearOpened, setAccepting: feed.setAccepting,
    events: strip.events, countFollowers: strip.countFollowers, onEvent: strip.onEvent,
    keep, saveDesk, startSession,
  };
}

export type Room = ReturnType<typeof createRoom>;

export const ROOMS: readonly [Room, Room] = [createRoom(0), createRoom(1)];
export const chat = ROOMS[0].chat;

/** Which room is the first chat and which the one split off below it. */
export type ReplaySource = Extract<Source, { kind: "vod" }>;
const order = createStore({ first: 0 as 0 | 1, replay: null as ReplaySource | null });
export const useReplaySource = () => useStore(order, (s) => s.replay);
const placed = (first: 0 | 1) => [ROOMS[first], ROOMS[1 - first]] as const;
export const useRooms = () => placed(useStore(order, (s) => s.first));

/**
 * Sets the open chat and, when split, the one below it. A chat that only changes places moves with
 * its messages and the words being typed in it.
 */
export function setChatTargets(first: ChatTarget | null, second: ChatTarget | null, replay: ReplaySource | null = null) {
  order.set({ replay });
  const [a, b] = placed(order.get().first);
  const shows = (room: Room, target: ChatTarget | null) => !!target && room.chat.get().target?.channelId === target.channelId;
  const swap = shows(b, first) || shows(a, second);
  if (swap) order.set((s) => ({ first: s.first ? 0 : 1 }));
  const [top, bottom] = swap ? [b, a] : [a, b];
  top.setTarget(first);
  bottom.setTarget(second);
}
export const setChatTarget = (target: ChatTarget | null) => setChatTargets(target, null);

/** The room showing a channel; the first one when none does. */
export const roomOf = (slug: string): Room => ROOMS.find((r) => r.chat.get().target?.slug === slug) ?? placed(order.get().first)[0];
const open = (r: Room) => r.chat.get().target !== null;
export const isChatOpen = () => order.get().replay !== null || ROOMS.some(open);
export function useChatOpen() {
  const a = useStore(ROOMS[0].chat, (s) => s.target !== null);
  const b = useStore(ROOMS[1].chat, (s) => s.target !== null);
  const replay = useReplaySource();
  return replay !== null || a || b;
}

/** Shows the modes Kick reports, in whichever chat is this channel's. */
export const applyModes = (channelId: number, modes: ChatModes) => ROOMS.forEach((r) => r.applyModes(channelId, modes));

export function initChatEvents(): () => void {
  const claim = () => claimInbox(auth.get().me?.id ?? null);
  claim();
  const save = () => ROOMS.forEach((r) => r.saveDesk());
  window.addEventListener("pagehide", save);
  const offs = [auth.subscribe(claim), () => window.removeEventListener("pagehide", save), ...ROOMS.flatMap((r) => r.listen())];
  return () => offs.forEach((off) => off());
}

/** The chat a component belongs to. */
export const RoomContext = createContext<Room>(ROOMS[0]);
export const useRoom = () => useContext(RoomContext);

export function useChat<T>(select: (s: ChatState) => T): T {
  return useStore(useRoom().chat, select);
}import { hearMessage } from "./moments";


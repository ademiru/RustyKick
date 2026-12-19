import { api, toApiError, type ApiError } from "../api/commands";
import { on } from "../api/events";
import type { ChatMessage, ChatModes, ChatStatus } from "../api/types";
import { t } from "../lib/i18n";
import { createStore, useStore } from "../lib/store";
import { auth } from "./auth";
import { logAction, logDeleted, logMessage, resetLog } from "./chatLog";
import { chime, isMention } from "./mentions";
import { liveLatency, player } from "./player";
import { prefs } from "./prefs";

export type Row =
  | { kind: "msg"; id: string; m: ChatMessage; deleted?: boolean; odd: boolean }
  | { kind: "sys"; id: string; text: string; link?: { label: string; slug: string } };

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
};

/** DOM cap: rendering more than this hurts scroll and insert smoothness at busy chats. */
const MAX_ROWS = 200;

export const chat = createStore<ChatState>({
  target: null,
  rows: [],
  pending: [],
  paused: false,
  pinned: null,
  modes: null,
  status: "offline",
  history: "loading",
  historyError: null,
});

let seq = 0;
let sysSeq = 0;
let parity = false;
/** Alternates with every message, so stripes stay put while old rows drop off the top. */
const msgRow = (m: ChatMessage): Row => ({ kind: "msg", id: m.id, m, odd: (parity = !parity) });
let historyDone = false;

// ---------------------------------------------------------------- frame batching

type Op =
  | { t: "add"; row: Row }
  | { t: "delete"; id: string }
  | { t: "ban"; username: string }
  | { t: "clear" };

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
      (s.paused ? pending : rows).push(op.row);
    } else if (op.t === "delete") {
      const mark = (r: Row): Row => (r.kind === "msg" && r.id === op.id ? { ...r, deleted: true } : r);
      rows = rows.map(mark);
      pending = pending.map(mark);
    } else if (op.t === "ban") {
      const name = op.username.toLowerCase();
      const mark = (r: Row): Row =>
        r.kind === "msg" && r.m.user.username.toLowerCase() === name ? { ...r, deleted: true } : r;
      rows = rows.map(mark);
      pending = pending.map(mark);
    } else {
      rows = [];
      pending = [];
    }
  }
  if (rows.length > MAX_ROWS) rows = rows.slice(-MAX_ROWS);
  if (pending.length > MAX_ROWS) pending = pending.slice(-MAX_ROWS);
  chat.set({ rows, pending });
}

// ---------------------------------------------------------------- video sync

let waiting: { due: number; run: () => void }[] = [];
let syncTimer = 0;

/** Runs a chat event now, or when the video reaches the moment it happened. Order is kept. */
function atVideoTime(run: () => void) {
  const { source } = player.get();
  const target = chat.get().target;
  const delay =
    prefs.get().chatSync && source?.kind === "live" && source.channel.id === target?.channelId ? (liveLatency() ?? 0) : 0;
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

// ---------------------------------------------------------------- target

const joinError = t("Couldn't connect to chat", "Sohbete bağlanılamadı");

export function setChatTarget(t: ChatTarget | null) {
  const prev = chat.get().target;
  if (prev?.channelId === t?.channelId) {
    if (t && prev) chat.set({ target: t });
    return;
  }
  const my = ++seq;
  if (prev) api.chatLeave(prev.channelId).catch(() => {});
  queue = [];
  dropWaiting();
  resetLog(t?.channelId ?? null);
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  historyDone = false;
  chat.set({
    target: t,
    rows: [],
    pending: [],
    paused: false,
    pinned: null,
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

export function retryChat() {
  const t = chat.get().target;
  if (!t) return;
  setChatTarget(null);
  setChatTarget(t);
}

export function setPaused(paused: boolean) {
  const s = chat.get();
  if (s.paused === paused) return;
  if (paused) chat.set({ paused });
  else chat.set({ paused, rows: [...s.rows, ...s.pending].slice(-MAX_ROWS), pending: [] });
}

// ---------------------------------------------------------------- events

const mine = (channelId: number) => chat.get().target?.channelId === channelId;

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

export function initChatEvents(): () => void {
  const offs = [
    on("chat:message", (p) => {
      if (!mine(p.channelId)) return;
      const add = () => {
        logMessage(p.message);
        enqueue({ t: "add", row: msgRow(p.message) });
        if (prefs.get().chatSound && isMention(p.message, auth.get().me?.username ?? null)) chime();
      };
      // Your own words should appear when you send them, not when the video catches up.
      if (p.message.user.id === auth.get().me?.id) add();
      else atVideoTime(add);
    }),
    on("chat:deleted", (p) => {
      if (!mine(p.channelId)) return;
      atVideoTime(() => {
        logDeleted(p.messageId);
        enqueue({ t: "delete", id: p.messageId });
      });
    }),
    on("chat:userBanned", (p) => {
      if (!mine(p.channelId)) return;
      atVideoTime(() => {
        logAction(p.username, p.permanent, p.expiresAt);
        enqueue({ t: "ban", username: p.username });
        sys(p.permanent
          ? t(`${p.username} was permanently banned`, `${p.username} kalıcı olarak yasaklandı`)
          : t(`${p.username} was timed out`, `${p.username} geçici olarak susturuldu`));
      });
    }),
    on("chat:cleared", (p) => {
      if (!mine(p.channelId)) return;
      atVideoTime(() => {
        enqueue({ t: "clear" });
        sys(t("A moderator cleared the chat", "Sohbet bir moderatör tarafından temizlendi"));
      });
    }),
    on("chat:pinned", (p) => {
      if (mine(p.channelId)) chat.set({ pinned: p.message ? { message: p.message, finishAt: p.finishAt } : null });
    }),
    on("chat:modes", (p) => {
      if (!mine(p.channelId)) return;
      const prev = chat.get().modes;
      chat.set({ modes: p.chatModes });
      for (const line of modesText(prev, p.chatModes)) sys(line);
    }),
    on("chat:status", (p) => {
      if (mine(p.channelId)) chat.set({ status: p.state });
    }),
    on("channel:host", (p) => {
      if (mine(p.channelId)) sys(t(`Redirecting to ${p.target.name}`, `Yayın ${p.target.name} kanalına yönlendiriliyor`), {
        label: t("Go to channel", "Kanala git"),
        slug: p.target.slug,
      });
    }),
  ];
  return () => offs.forEach((off) => off());
}

export function useChat<T>(select: (s: ChatState) => T): T {
  return useStore(chat, select);
}

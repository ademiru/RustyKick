import type { ChatMessage } from "../api/types";
import { momentDetector, type Moment } from "../lib/moments";
import { arrayOf, isNum, isObj, isStr, load, save } from "../lib/storage";
import { createStore, useStore } from "../lib/store";
import { usePlayer, type Source } from "./player";

export type { Moment };

/** Kept for this long, so today's recording still knows them tomorrow. */
const KEPT_MS = 3 * 24 * 3600_000;
const MAX = 60;

const isMoment = (v: unknown): v is Moment => isObj(v) && isNum(v.at) && isNum(v.factor) && isNum(v.count) && (v.word === null || isStr(v.word));
type Book = Record<string, readonly Moment[]>;
const isBook = (v: unknown): v is Book => isObj(v) && Object.values(v).every(arrayOf(isMoment));

/** Moments heard in each channel's chat, oldest first. Only what this app was there for. */
const moments = createStore<{ by: Book }>({ by: load("moments", {}, isBook) });
const ears = new Map<number, ReturnType<typeof momentDetector>>();

/** A whole short message or an emote can be what everybody says; a sentence is one person's. */
function word(m: ChatMessage): { word: string | null; image?: string } {
  const emote = m.tokens.find((t) => "emote" in t);
  if (emote && "emote" in emote) return { word: emote.emote.name, image: emote.emote.src };
  const text = m.tokens.map((t) => ("text" in t ? t.text : "")).join("").trim();
  return { word: text && text.length <= 18 ? text : null };
}

export function hearMessage(channelId: number, m: ChatMessage) {
  let hear = ears.get(channelId);
  if (!hear) ears.set(channelId, (hear = momentDetector()));
  const found = hear({ at: Date.parse(m.at), user: m.user.id, ...word(m) });
  if (!found) return;
  const { by } = moments.get();
  const rest = (by[channelId] ?? []).filter((o) => o.at !== found.at);
  const next: Book = {};
  const old = Date.now() - KEPT_MS;
  for (const [id, list] of Object.entries<readonly Moment[]>({ ...by, [channelId]: [...rest, found] })) {
    const kept = list.filter((o) => o.at > old).slice(-MAX);
    if (kept.length) next[id] = kept;
  }
  moments.set({ by: next });
  save("moments", next);
}

const NONE: readonly Moment[] = [];
/** When the broadcast being played ran; a clip has no place in time. */
function span(source: Source | null): [number, number] | null {
  if (source?.kind === "live") return [Date.parse(source.live.startedAt), Infinity];
  if (source?.kind === "vod") {
    const start = Date.parse(source.vod.startedAt);
    return [start, start + source.vod.durationMs];
  }
  return null;
}

/** The moments of what is playing now. */
export function useMoments(): readonly Moment[] {
  const source = usePlayer((s) => s.source);
  const all = useStore(moments, (s) => (source ? s.by[source.channel.id] : undefined)) ?? NONE;
  const range = span(source);
  return range ? all.filter((m) => m.at >= range[0] && m.at <= range[1]) : NONE;
}

import type { ChatMessage } from "../api/types";
import type { Row } from "../state/chat";

// Retained chat rows are immutable. Token normalization should only run once per message.
const cache = new WeakMap<ChatMessage, { key: string; at: number; wall: boolean }>();
function describe(message: ChatMessage) {
  const saved = cache.get(message);
  if (saved) return saved;
  let emotes = 0;
  let hasText = false;
  const body = message.tokens.map(token => {
    if ("emote" in token) {
      emotes++;
      return `\u0000${token.emote.id}\u0000`;
    }
    if (token.text.trim()) hasText = true;
    return token.text;
  }).join("").trim().replace(/\s+/g, " ").toLowerCase();
  const result = { key: `${message.user.username.toLowerCase()}:${body}`, at: Date.parse(message.at), wall: !hasText && emotes >= 5 };
  cache.set(message, result);
  return result;
}

/** Presentation only: the underlying chat log, moderation and notifications are untouched. */
export function quietRows(rows: Row[], protect: (message: ChatMessage) => boolean): Row[] {
  const seen = new Map<string, number>();
  return rows.filter(row => {
    if (row.kind === "sys" || row.deleted || row.m.replyTo) return true;
    const { key, at, wall } = describe(row.m);
    const last = seen.get(key);
    if (wall || (last != null && at >= last && at - last < 15_000)) return protect(row.m);
    seen.set(key, at);
    return true;
  });
}

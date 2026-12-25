import type { ChatMessage } from "../api/types";

/** What became of a message that chat doesn't show, or no longer does. */
export type Fate = {
  /**
   * `withheld`: Kick took it and kept it from everyone. `automatic`: Kick's moderation removed it.
   * `person`: a moderator or bot did. `you`: deleted from here. `missing`: Kick took it, but it is
   * neither in the feed nor in the history. `unconfirmed`: the history could not be read either.
   */
  by: "withheld" | "automatic" | "person" | "you" | "missing" | "unconfirmed";
  rules: string[];
};

/** How long a sent message may take to show up in the feed before the history is asked. */
export const ECHO_MS = 6_000;

const EMOTE = /\[emote:(\d+):([^\][]+)\]/g;

/** Splits text as it is sent into the tokens the feed would bring. */
export function tokensOf(content: string): ChatMessage["tokens"] {
  const tokens: ChatMessage["tokens"] = [];
  let last = 0;
  for (const m of content.matchAll(EMOTE)) {
    if (m.index > last) tokens.push({ text: content.slice(last, m.index) });
    tokens.push({ emote: { id: Number(m[1]), name: m[2], src: `https://files.kick.com/emotes/${m[1]}/fullsize` } });
    last = m.index + m[0].length;
  }
  if (last < content.length) tokens.push({ text: content.slice(last) });
  return tokens;
}

const textOf = (m: ChatMessage) =>
  m.tokens.map((t) => ("emote" in t ? `[emote:${t.emote.id}:${t.emote.name}]` : t.text)).join("").replace(/\s+/g, " ").trim();

/**
 * Your messages between sending and seeing them in chat. Kick accepts some that it never shows;
 * `m.id` is the reference they were sent with, until the real one arrives.
 */
export function createOutbox({ show, drop, history }: {
  show: (m: ChatMessage, fate: Fate) => void;
  /** It turned up after all. */
  drop: (id: string) => void;
  /** Recent messages, handed to `arrived` by the caller; null when Kick doesn't answer. */
  history: () => Promise<ChatMessage[] | null>;
}) {
  const waiting = new Map<string, { m: ChatMessage; timer?: ReturnType<typeof setTimeout> }>();
  const told = new Map<string, ChatMessage>();

  function settle(ref: string) {
    clearTimeout(waiting.get(ref)?.timer);
    waiting.delete(ref);
  }

  function tell(ref: string, fate: Fate) {
    const sent = waiting.get(ref);
    if (!sent) return;
    settle(ref);
    told.set(ref, sent.m);
    show(sent.m, fate);
  }

  function find(list: Iterable<[string, ChatMessage]>, m: ChatMessage) {
    const text = textOf(m);
    let same: string | undefined;
    for (const [ref, sent] of list) {
      if (ref === m.clientRef) return ref;
      if (same === undefined && !m.clientRef && textOf(sent) === text) same = ref;
    }
    return same;
  }

  /** A message of yours came in. */
  function arrived(m: ChatMessage) {
    const ref = find([...waiting].map(([ref, sent]) => [ref, sent.m]), m);
    if (ref !== undefined) return settle(ref);
    const late = find(told, m);
    if (late === undefined) return;
    told.delete(late);
    drop(late);
  }

  return {
    open: (m: ChatMessage) => void waiting.set(m.id, { m }),
    /** Kick refused it; the composer says why. */
    cancel: settle,
    /** Kick took it. It should be in the feed any moment. */
    accepted(ref: string) {
      const sent = waiting.get(ref);
      if (!sent) return;
      sent.timer = setTimeout(async () => {
        const answer = await history();
        tell(ref, { by: answer ? "missing" : "unconfirmed", rules: [] });
      }, ECHO_MS);
    },
    withheld: (ref: string) => tell(ref, { by: "withheld", rules: [] }),
    arrived,
    reset() {
      for (const ref of [...waiting.keys()]) settle(ref);
      told.clear();
    },
  };
}

import type { Activity, ChatMessage } from "../api/types";
import { createStore } from "../lib/store.ts";

export type CapturedLink = {
  id: string;
  username: string;
  at: string;
  opened?: boolean;
} & ({ url: string; song: boolean } | { url: null; song: true; request: string });

const MAX_LINKS = 200;
const MAX_RECENT = 2000;
/** Enough to recognise the history Kick returns after a break. */
const KEPT_IDS = 500;
const REQUEST = /^\s*(?:!?[şs]ark[ıi]\s+[iİı]ste(?:k|[ğg][iİı])|!?[iİı]stek\s+[şs]ark[ıi]|!(?:sr|songrequest|[iİı]stek|[şs]ark[ıi])|[iİı]stek(?=\s*:)|song request)(?:\s*[:–-]\s*|\s+)(.+)$/isu;

function songRequest(tokens: ChatMessage["tokens"]) {
  const first = tokens.find((token) => "text" in token && /\S/.test(token.text));
  if (!first || !("text" in first)) return;
  const match = REQUEST.exec(first.text);
  if (!match) return;
  let title = match[1];
  for (let i = tokens.indexOf(first) + 1; i < tokens.length; i++) {
    const token = tokens[i];
    if ("text" in token) title += ` ${token.text.trim()}`;
  }
  title = title.trim();
  if (/[\p{L}\p{N}]/u.test(title) && !title.includes("://")) return title;
}

export function isSongReward(title: string | null) {
  return !!title && /(?:[iİı]stek[\s_-]*(?:[şs]ark[ıi]|m[uü]zik)|(?:[şs]ark[ıi]|m[uü]zik)[\s_-]*(?:[iİı]ste(?:k|[ğg][iİı])|a[çc])|song[\s_-]*request|request a song)/iu.test(title);
}

export type ActivityPart = string | CapturedLink;

// Match a click in the original message even when the same URL occurs twice.
export const chatLinkId = (message: string, token: number, offset: number) => `${message}:${token}:${offset}`;
const HTTP = /^https?:\/\/(?!\/)/i;
const DOMAIN = /^(?:[\p{L}\p{N}-]+\.)+(?:\p{L}{2,63}|xn--[a-z0-9-]+)(?::\d+)?(?:[/?#]|$)/iu;
/**
 * People forget the space after a full stop ("bitti.sonra", "10.sınıfta"), so a bare word needs an ending
 * websites really use, or an address-like start or path. Endings that are also everyday words need the path.
 */
const ENDINGS = new Set(("com net org tr gg tv io co app dev xyz info biz edu gov ly uk fr nl eu us ru az live stream shop store " +
  "site online club pro games art fm ai cc link page pw su ws cz pl se fi dk ch jp kr cn au ca br mx es pt gr ro ua kz bio blog news wiki cloud tech space fun").split(" "));
function likelyAddress(url: URL) {
  if (/^www\./i.test(url.hostname)) return true;
  const ending = url.hostname.slice(url.hostname.lastIndexOf(".") + 1);
  return ENDINGS.has(ending) || (/^[a-z]{2,}$/.test(ending) && /^\/[^/]/.test(url.pathname));
}
const WORD = /[^\s<>|]+/gu;
const SEPARATOR = /[,;](?=https?:\/\/|[\p{L}\p{N}-]+\.\p{L})/iu;

/** Discard sentence punctuation and wrappers, not the ')' in e.g. a Wikipedia URL. */
function unquote(word: string) {
  const text = word.replace(/^[([{"'`“‘«]+/, "");
  let end = text.length;
  let round = 0, square = 0, brace = 0;
  if (/[)\]}][.,!?;:…"'`”’»]*$/.test(text)) {
    for (const c of text) {
      if (c === "(") round++;
      if (c === ")") round--;
      if (c === "[") square++;
      if (c === "]") square--;
      if (c === "{") brace++;
      if (c === "}") brace--;
    }
  }
  while (end) {
    const c = text[end - 1];
    if (/[.,!?;:…"'`”’»]/.test(c) || (c === ")" && round++ < 0) || (c === "]" && square++ < 0) || (c === "}" && brace++ < 0)) end--;
    else break;
  }
  return text.slice(0, end);
}

function parseLink(word: string): URL | null {
  const text = unquote(word);
  const explicit = HTTP.test(text);
  if ((!explicit && !DOMAIN.test(text)) || text.includes("\\")) return null;
  try {
    const url = new URL(explicit ? text : `https://${text}`);
    if (!explicit && !likelyAddress(url)) return null;
    if (url.username || url.password || /(?:^|\.)-|-(?:\.|$)|\.\.|^\./.test(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

const musicHosts: Record<string, true> = {
  "spotify.link": true, "spotify.app.link": true, "youtu.be": true, "on.soundcloud.com": true,
  "music.apple.com": true, "itunes.apple.com": true, "deezer.com": true, "link.deezer.com": true,
  "deezer.page.link": true, "dzr.page.link": true, "tidal.com": true, "listen.tidal.com": true,
  "music.amazon.com": true, "music.yandex.com": true, "music.yandex.ru": true, "audiomack.com": true,
  "song.link": true, "album.link": true,
};

function isSong(url: URL) {
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname;
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    return (path === "/watch" && !!url.searchParams.get("v")) || (path === "/playlist" && !!url.searchParams.get("list")) ||
      /^\/(?:shorts|live|embed|v)\/[^/]+/.test(path);
  }
  if (host === "open.spotify.com" || host === "spotify.com") return /^\/(?:intl-[a-z]+\/)?(?:embed\/)?(?:track|album|playlist)\/[^/]+/i.test(path);
  if (host === "soundcloud.com" || host === "m.soundcloud.com") return /^\/[^/]+\/[^/]+/.test(path);
  if (host.endsWith(".bandcamp.com")) return /^\/(?:track|album)\/[^/]+/.test(path);
  return path.length > 1 && musicHosts[host] === true;
}

/** The same song asked for twice, however it was typed. */
export const requestKey = (e: CapturedLink) => e.url ?? e.request.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * One independent queue per open channel. Publish history or a whole chat frame at once.
 * `limit`: how many songs one viewer may have waiting; 0 is no limit.
 */
export function createChatLinks(limit: () => number = () => 0) {
  const links = createStore<{ entries: readonly CapturedLink[]; accepting: boolean }>({ entries: [], accepting: true });
  let draft: CapturedLink[] | null = null;
  // Keep recently handled IDs even after dismissal, moderation or scrolling past the chat row cap.
  const recent = new Set<string>();
  function remember(id: string) {
    recent.add(id);
    if (recent.size > MAX_RECENT) recent.delete(recent.values().next().value!);
  }

  function capture(m: ChatMessage) {
    if (!recent.has(m.id)) collect(m.id, m.user.username, m.at, m.tokens);
  }

  function captureActivity(id: string, a: Activity, at: number): ActivityPart[] | undefined {
    if (!a.text || !a.user) return;
    const text = a.text.replace(/\[emote:\d+:([^\]]*)\]/g, "$1").trim();
    const parts: ActivityPart[] = [];
    collect(id, a.user, new Date(at).toISOString(), [{ text }], a.kind === "reward" && isSongReward(a.title), parts);
    return parts.length ? parts : [text];
  }

  /** Closed requests and full viewers wait outside; a song paid for with points always gets in. */
  function mayAsk(username: string, paid: boolean) {
    if (paid) return true;
    if (!links.get().accepting) return false;
    const max = limit();
    if (!max) return true;
    const name = username.toLowerCase();
    return (draft ?? links.get().entries).filter((e) => e.song && !e.opened && e.username.toLowerCase() === name).length < max;
  }

  function collect(message: string, username: string, at: string, tokens: ChatMessage["tokens"], reward = false, parts?: ActivityPart[]) {
    let found = false;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (!("text" in token) || (!token.text.includes(".") && !token.text.includes("://"))) continue;
      let cursor = 0;
      for (const match of token.text.matchAll(WORD)) {
        const word = match[0];
        if (!word.includes(".") && !word.includes("://")) continue;
        // Don't reinterpret a scheme's comma-separated payload as another URL.
        if (/^[([{"'`“‘«]*(?!https?:)[a-z][a-z\d+-]*:/i.test(word)) continue;
        let offset = match.index;
        for (const part of word.split(SEPARATOR)) {
          const url = parseLink(part);
          if (url) {
            const start = offset + part.search(/[\p{L}\p{N}]/u);
            const id = chatLinkId(message, i, start);
            const entry = { id, url: url.href, username, at, song: (reward || isSong(url)) && mayAsk(username, reward) };
            draft ??= links.get().entries.slice();
            draft.push(entry);
            if (parts) {
              const before = token.text.slice(cursor, start).trim();
              if (before) parts.push(before);
              parts.push(entry);
              cursor = start + unquote(part).length;
            }
            found = true;
          }
          offset += part.length + 1;
        }
      }
      if (parts && cursor) {
        const after = token.text.slice(cursor).trim();
        if (after) parts.push(after);
      }
    }
    if (!found) {
      const first = tokens[0];
      const request = songRequest(tokens) ?? (reward && first && "text" in first ? first.text : undefined);
      if (!request) return;
      if (!mayAsk(username, reward)) return remember(message);
      const entry: CapturedLink = { id: `${message}:request`, url: null, request, username, at, song: true };
      draft ??= links.get().entries.slice();
      draft.push(entry);
      parts?.push(entry);
    }
    remember(message);
  }

  function markOpened(entry: CapturedLink) {
    if (entry.opened) return;
    const entries = draft ?? links.get().entries;
    const index = entries.indexOf(entry);
    // An opener may resolve after a dismissal, moderation action or channel switch.
    if (index === -1) return;
    draft ??= entries.slice();
    draft[index] = { ...entry, opened: true };
    publish();
  }

  function remove(matches: (entry: CapturedLink) => boolean) {
    const entries = draft ?? links.get().entries;
    if (entries.some(matches)) draft = entries.filter((entry) => !matches(entry));
  }

  function deleted(id: string) {
    remember(id);
    const prefix = `${id}:`;
    remove((entry) => entry.id.startsWith(prefix));
  }

  function banned(name: string) {
    remove((entry) => entry.username.toLowerCase() === name);
  }

  /** A moderator emptied the chat: its links go with it, the songs people are waiting for don't. */
  function chatCleared() {
    remove((entry) => !entry.song);
  }

  /** Next in line, ahead of everyone still waiting. */
  function promote(id: string) {
    const entries = draft ?? links.get().entries;
    const at = entries.findIndex((e) => e.id === id);
    const first = entries.findIndex((e) => e.song && !e.opened);
    if (at <= first || first < 0) return;
    draft ??= entries.slice();
    draft.splice(first, 0, ...draft.splice(at, 1));
    publish();
  }

  /** Forgets the songs already opened. */
  function clearOpened() {
    remove((entry) => entry.song && !!entry.opened);
    publish();
  }

  const setAccepting = (accepting: boolean) => links.set({ accepting });

  function publish() {
    if (!draft) return;
    // A burst of text requests must not evict the channel's last 200 URLs.
    let entries = draft;
    if (entries.length > MAX_LINKS) {
      let urls = 0, requests = 0;
      for (const entry of entries) entry.url === null ? requests++ : urls++;
      if (urls > MAX_LINKS || requests > MAX_LINKS) {
        entries = entries.filter((entry) => entry.url === null ? requests-- <= MAX_LINKS : urls-- <= MAX_LINKS);
      }
    }
    draft = null;
    links.set({ entries });
  }

  function dismissLink(id: string) {
    remove((entry) => entry.id === id);
    publish();
  }

  /** Empties one list: song requests, or links; a music link is in both. */
  function clearLinks(song: boolean) {
    remove((entry) => song ? entry.song : entry.url !== null);
    publish();
  }

  function reset() {
    recent.clear();
    draft = null;
    links.set({ entries: [], accepting: true });
  }

  const handled = () => [...recent].slice(-KEPT_IDS);
  function restore(saved: { links: readonly CapturedLink[]; handled: readonly string[]; accepting: boolean }) {
    for (const id of saved.handled) remember(id);
    links.set({ entries: saved.links, accepting: saved.accepting });
  }

  return {
    links, capture, captureActivity, deleted, banned, chatCleared, publish, dismissLink, clearLinks, markOpened, reset,
    promote, clearOpened, setAccepting, handled, restore,
  };
}

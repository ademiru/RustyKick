import type { Route } from "../state/router";

/** What a kick.com address leads to, when KickFlex has a place for it. */
export type KickTarget = { url: string } & (
  | { kind: "page"; route: Route }
  /** `at`: seconds into the broadcast. */
  | { kind: "vod"; slug: string; id: string; at: number | null }
  | { kind: "clip"; id: string }
);

const HOST = /^(?:www\.|m\.|player\.)?kick\.com$/;
const BARE = /^(?:www\.|m\.|player\.)?kick\.com(?:[/?#]|$)/i;
const NAME = /^[a-z0-9_-]{1,100}$/i;
const CLIP = /^clip_[a-z0-9]{10,40}$/i;
/** kick.com's own pages, which are not channels. */
const RESERVED = new Set(("about account api app auth blog browse careers categories category clip clips community-guidelines contact cookie-policy creator " +
  "creators dashboard discover dmca dmca-policy download drops emotes explore feed following help home jobs kicks legal live login logout " +
  "messages moderator notifications popout press privacy privacy-policy profile register rewards rules search settings signin signup sitemap " +
  "stream subscriptions support terms terms-of-service transactions user users video videos wallet").split(" "));

/** Share links count seconds, or read like `1h2m3s`. */
function seconds(t: string | null): number | null {
  const m = t && /^(?:(\d{1,3})h)?(?:(\d{1,4})m)?(?:(\d{1,6})s?)?$/i.exec(t);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) || null : null;
}

function read(text: string): URL | null {
  // Wrappers and sentence punctuation around an address in running text.
  const word = text.trim().replace(/^[<([{"'“‘«]+|[>)\]}.,!?;:…"'”’»]+$/g, "");
  if (/\s/.test(word) || (!/^https?:\/\//i.test(word) && !BARE.test(word))) return null;
  try {
    const url = new URL(/^https?:/i.test(word) ? word : `https://${word}`);
    return HOST.test(url.hostname) && !url.port && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** Reads one kick.com address. Null for other sites and for the pages only kick.com has. */
export function parseKickLink(text: string): KickTarget | null {
  const url = read(text);
  if (!url) return null;
  const [first, second, third, ...rest] = url.pathname.split("/").filter(Boolean);
  const page = (route: Route): KickTarget => ({ url: url.href, kind: "page", route });
  const channel = (slug: string) => page({ name: "channel", slug: slug.toLowerCase() });
  if (!first) return page({ name: "home" });
  if (rest.length || !NAME.test(first)) return null;

  const head = first.toLowerCase();
  if (url.hostname.startsWith("player.")) return second ? null : channel(first);
  switch (head) {
    case "browse":
      if (!second || second === "channels") return page({ name: "home" });
      return second === "categories" ? page({ name: "categories" }) : second === "clips" ? page({ name: "clips" }) : null;
    case "categories":
    case "category": {
      // Older addresses name the parent first: /categories/games/minecraft.
      const slug = third && !["clips", "videos"].includes(third) ? third : second;
      return !slug ? page({ name: "categories" }) : NAME.test(slug) ? page({ name: "category", slug: slug.toLowerCase() }) : null;
    }
    case "following":
      return second && second !== "live" && second !== "channels" ? null : page({ name: "following" });
    case "search": {
      const q = (url.searchParams.get("query") ?? url.searchParams.get("q") ?? "").trim();
      return page(q ? { name: "search", q } : { name: "search" });
    }
    case "clip":
    case "clips":
      return second && CLIP.test(second) ? { url: url.href, kind: "clip", id: second } : second ? null : page({ name: "clips" });
    case "popout":
      return second && NAME.test(second) ? channel(second) : null;
  }
  if (RESERVED.has(head)) return null;

  const clip = second === "clips" ? third : second ? undefined : url.searchParams.get("clip");
  if (clip) return CLIP.test(clip) ? { url: url.href, kind: "clip", id: clip } : null;
  if (second === "videos" && third) {
    return NAME.test(third) ? { url: url.href, kind: "vod", slug: head, id: third, at: seconds(url.searchParams.get("t")) } : null;
  }
  return !second || (!third && ["about", "videos", "clips", "chatroom", "chat"].includes(second)) ? channel(first) : null;
}

/** What Windows passes on: `kickflex:https://kick.com/xqc`, or `kickflex://xqc` for short. */
export function parseHandoff(text: string): KickTarget | null {
  const rest = text.trim().replace(/^kickflex:(?:\/\/)?/i, "");
  return parseKickLink(/^https?:/i.test(rest) || BARE.test(rest) ? rest : `https://kick.com/${rest}`);
}

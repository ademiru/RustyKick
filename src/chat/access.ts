import type { ChannelStanding, ChatModes } from "../api/types";

/** Why the channel's chat mode keeps you from writing; `until` is when a too recent follow is old enough (ms). */
export type ChatLock = { kind: "subscribers" | "followers" } | { kind: "followAge"; minutes: number; until: number } | null;

/** The same rules, in the same order, as kick.com's own message box. Unknown standing never locks. */
export function chatLock(modes: ChatModes | null, standing: ChannelStanding | undefined, now: number): ChatLock {
  if (!modes || !standing || standing.moderator || standing.broadcaster) return null;
  if (modes.subscribersOnly && !standing.subscription) return { kind: "subscribers" };
  if (modes.followersOnly === null) return null;
  if (!standing.followingSince) return { kind: "followers" };
  const until = Date.parse(standing.followingSince) + modes.followersOnly * 60_000;
  return until > now ? { kind: "followAge", minutes: modes.followersOnly, until } : null;
}

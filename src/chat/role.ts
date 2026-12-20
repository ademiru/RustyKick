import { api } from "../api/commands";
import type { ChannelUser } from "../api/types";
import { useQuery } from "../lib/query";
import { useMe } from "../state/auth";

/** Whether Kick lists you as this channel's owner or a moderator. Only decides what is shown; Kick checks every action. */
export function useCanModerate(slug: string | undefined): boolean {
  const me = useMe();
  const { data } = useQuery<ChannelUser>(
    slug && me ? `chat-role:${slug}:${me.id}` : null,
    () => api.channelUser(slug!, me!.username),
    5 * 60_000,
  );
  return !!me && data?.id === me.id && (data.owner || data.moderator);
}

import { api } from "../api/commands";
import type { ChannelStanding } from "../api/types";
import { invalidate, useQuery, type Query } from "../lib/query";
import { useMe } from "../state/auth";
import { useChat } from "../state/chat";

/** You in one channel: follow, subscription, role and ban. One shared request serves the page and its chat. */
export function useStanding(channel: { id: number; slug: string } | null): Query<ChannelStanding> {
  const me = useMe();
  return useQuery<ChannelStanding>(
    channel && me ? `standing:${channel.slug}:${me.username}` : null,
    () => api.channelStanding(channel!.id, channel!.slug, me!.username),
    60_000,
  );
}

export const refreshStanding = (slug: string) => invalidate(`standing:${slug}:`);

export function useChatStanding(): ChannelStanding | undefined {
  const id = useChat((s) => s.target?.channelId);
  const slug = useChat((s) => s.target?.slug);
  return useStanding(id && slug ? { id, slug } : null).data;
}

/** Whether Kick lists you as this channel's owner or a moderator. Only decides what is shown; Kick checks every action. */
export function useCanModerate(): boolean {
  const s = useChatStanding();
  return !!s && (s.broadcaster || s.moderator);
}

import { invoke } from "@tauri-apps/api/core";
import { language } from "../lib/i18n";
import type {
  AdStatus,
  ApiErrorKind,
  Category,
  Channel,
  ChannelAbout,
  ChannelStanding,
  Challenge,
  ChannelReward,
  DropCampaign,
  InventoryItem,
  Reveal,
  Streak,
  ChannelUser,
  ChatIdentity,
  ClipSort,
  ClipSource,
  ClipTime,
  Clip,
  ChatMessage,
  ChatModes,
  EmoteSet,
  FollowedChannel,
  GrabTarget,
  LiveCard,
  Me,
  Page,
  RedemptionList,
  SearchResult,
  StreamInfo,
  Vod,
  VodSource,
} from "./types";

const KINDS: readonly ApiErrorKind[] = [
  "network",
  "notFound",
  "unauthorized",
  "blocked",
  "rateLimited",
  "invalid",
  "internal",
];

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  constructor(kind: ApiErrorKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = "ApiError";
  }
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e && typeof e === "object" && "kind" in e) {
    const kind = KINDS.find((k) => k === e.kind);
    const message = "message" in e && typeof e.message === "string" ? e.message : "";
    if (kind) return new ApiError(kind, message);
  }
  return new ApiError("internal", e instanceof Error ? e.message : String(e));
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw toApiError(e);
  }
}

export const api = {
  challenges: () => call<Challenge[]>("rewards_challenges"),
  claimChallenge: (id: string) => call<Reveal>("rewards_claim_challenge", { id }),
  streak: () => call<Streak>("rewards_streak"),
  drops: () => call<DropCampaign[]>("rewards_drops"),
  claimDrop: (campaignId: string, rewardId: string) => call<void>("rewards_claim_drop", { campaignId, rewardId }),
  inventory: () => call<InventoryItem[]>("rewards_inventory"),
  markRewardsSeen: (ids: string[]) => call<void>("rewards_mark_seen", { ids }),
  channelRewards: (slug: string) => call<ChannelReward[]>("channel_rewards", { slug }),
  redeemReward: (slug: string, rewardId: string, message: string, transactionId: string) =>
    call<void>("redeem_reward", { slug, rewardId, message, transactionId }),
  channelStanding: (channelId: number, slug: string, username: string) =>
    call<ChannelStanding>("channel_standing", { channelId, slug, username }),
  /** `fresh` replaces a connection that brings no XP. */
  watchPresence: (channelId: number | null, livestreamId: number | null, fresh = false) => call<void>("watch_presence", { channelId, livestreamId, fresh }),
  viewerLevel: () => call<{ level: number; progressXp: number | null; xpToNextLevel: number | null; badge: string | null }>("viewer_level"),
  channelPoints: (slug: string) => call<number>("channel_points", { slug }),
  channelGet: (slug: string) => call<Channel>("channel_get", { slug }),
  /** Just the live stream's address; `notFound` when the channel is offline. */
  livePlayback: (slug: string) => call<string>("live_playback", { slug }),
  /** What YouTube, Spotify or SoundCloud calls a song link. */
  linkTitle: (url: string) => call<{ title: string; author: string | null }>("link_title", { url }),
  channelVideos: (slug: string) => call<Vod[]>("channel_videos", { slug }),
  channelAbout: (slug: string) => call<ChannelAbout>("channel_about", { slug }),
  liveRecording: (channelId: number) => call<Vod>("live_recording", { channelId }),
  vodSource: (channelId: number, id: string) => call<VodSource>("vod_source", { channelId, id }),
  vodChat: (channelId: number, startMs: number) => call<ChatMessage[]>("vod_chat", { channelId, startMs }),
  channelClips: (slug: string, sort: ClipSort, time: ClipTime) =>
    call<Clip[]>("channel_clips", { slug, sort, time }),
  clipSource: (id: string) => call<ClipSource>("clip_source", { id }),
  clipGet: (id: string) => call<Clip>("clip_get", { id }),
  /** `id` as in the broadcast's kick.com address. */
  vodGet: (slug: string, id: string) => call<Vod>("vod_get", { slug, id }),
  /** The address KickFlex was opened with from outside, once. */
  linkTake: () => call<string | null>("link_take"),
  livestreams: (opts: { category?: string; language?: string; cursor?: string } = {}) =>
    call<Page<LiveCard>>("livestreams", opts),
  categoriesTop: () => call<Category[]>("categories_top", {}),
  search: (query: string) => call<SearchResult>("search", { query }),
  chatHistory: (channelId: number) => call<ChatMessage[]>("chat_history", { channelId }),
  channelEmotes: (slug: string) => call<EmoteSet[]>("channel_emotes", { slug }),

  channelUser: (slug: string, username: string) => call<ChannelUser>("channel_user", { slug, username }),
  fontFamilies: () => call<string[]>("font_families", {}),
  chatRules: (slug: string) => call<string>("chat_rules", { slug }),

  grabStart: (id: number, target: GrabTarget, name: string[], height: number | null) =>
    call<null>("grab_start", { id, target, name, height }),
  grabControl: (id: number, action: "stop" | "pause" | "resume") => call<null>("grab_control", { id, action }),
  /** `name` must be ASCII: it travels as a header next to the raw image. */
  screenshotSave: (name: string, png: ArrayBuffer) =>
    invoke<string>("screenshot_save", png, { headers: { "x-name": name } }).catch((e: unknown) => {
      throw toApiError(e);
    }),

  authStatus: () => call<Me | null>("auth_status", {}),
  authLogin: (google: boolean) => call<Me>("auth_login", { language, google }),
  authLogout: () => call<null>("auth_logout", {}),
  followedList: () => call<FollowedChannel[]>("followed_list", {}),
  followSet: (slug: string, follow: boolean) => call<null>("follow_set", { slug, follow }),
  followConfirm: (slug: string, follow: boolean) => call<null>("follow_confirm", { slug, follow, language }),
  /** `clientRef` is a UUID that comes back with the message. */
  chatSend: (channelId: number, content: string, clientRef: string, replyTo?: string) =>
    call<null>("chat_send", { channelId, content, clientRef, replyTo: replyTo ?? null }),
  chatIdentity: (channelId: number, userId: number) => call<ChatIdentity>("chat_identity", { channelId, userId }),
  /** `color: null` keeps the current one. `badges` are the keys worn from now on. */
  setChatIdentity: (channelId: number, userId: number, color: string | null, badges: string[]) =>
    call<ChatIdentity>("chat_identity_set", { channelId, userId, color, badges }),
  moderate: (slug: string, username: string, action: "timeout" | "ban" | "unban", minutes: number | null, reason: string | null) =>
    call<null>("moderate", { slug, username, action, minutes, reason }),
  chatClear: (slug: string) => call<null>("chat_clear", { slug }),
  chatDelete: (channelId: number, messageId: string) => call<null>("chat_delete", { channelId, messageId }),
  /** `value`: seconds for slow mode, minutes followed for followers mode. Returns the modes Kick reports. */
  chatMode: (channelId: number, mode: "slow" | "followers" | "subscribers" | "emotes", on: boolean, value: number | null) =>
    call<ChatModes>("chat_mode", { channelId, mode, on, value }),

  streamInfo: (slug: string) => call<StreamInfo>("stream_info", { slug }),
  /** Only the given parts change. */
  setStreamInfo: (slug: string, change: { title?: string; categoryId?: number; mature?: boolean }) =>
    call<StreamInfo>("stream_info_set", { slug, ...change }),
  redemptions: (slug: string) => call<RedemptionList>("redemptions", { slug }),
  /** Rejecting gives the points back. Returns the ids Kick could not settle. */
  decideRedemptions: (slug: string, ids: string[], accept: boolean) => call<string[]>("redemptions_decide", { slug, ids, accept }),
  subscriberCount: (slug: string) => call<number>("subscriber_count", { slug }),
  adStatus: () => call<AdStatus>("ad_status", {}),
  adBreak: (slug: string, seconds: number) => call<null>("ad_break", { slug, id: crypto.randomUUID(), seconds }),

  chatJoin: (channelId: number, chatroomId: number) => call<null>("chat_join", { channelId, chatroomId }),
  chatLeave: (channelId: number) => call<null>("chat_leave", { channelId }),
};

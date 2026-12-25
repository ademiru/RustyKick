// Mirrors docs/CONTRACT.md "Types". Keep in sync with the contract, not with Kick.

export type ApiErrorKind =
  | "network"
  | "notFound"
  | "unauthorized"
  | "blocked"
  | "rateLimited"
  | "invalid"
  | "internal";

export type Category = {
  id: number;
  slug: string;
  name: string;
  thumbnail: string | null;
  viewers?: number;
  tags?: string[];
};

export type Live = {
  id: number;
  title: string;
  viewers: number;
  startedAt: string;
  category: Category | null;
  language: string | null;
  tags: string[];
  mature: boolean;
  thumbnail: string | null;
  playbackUrl: string | null;
};

export type ChatModes = {
  slow: number | null;
  followersOnly: number | null;
  subscribersOnly: boolean;
  emotesOnly: boolean;
};

export type Channel = {
  id: number;
  userId: number;
  slug: string;
  name: string;
  verified: boolean;
  followers: number;
  bio: string;
  socials: Social[];
  affiliate: boolean;
  recentCategories: Category[];
  avatar: string | null;
  banner: string | null;
  chatroomId: number;
  chatModes: ChatModes;
  subscriberBadges: SubscriberBadge[];
  live: Live | null;
  following: boolean | null;
};

export type LiveCard = {
  slug: string;
  name: string;
  avatar: string | null;
  title: string;
  category: Category | null;
  language: string | null;
  viewers: number;
  /** The streamer chose not to show the count. */
  viewersHidden: boolean;
  mature: boolean;
  startedAt: string;
  thumbnail: string | null;
};

export type Page<T> = { items: T[]; nextCursor: string | null };

export type Vod = {
  id: string;
  title: string;
  startedAt: string;
  durationMs: number;
  views: number;
  category: Category | null;
  thumbnail: string | null;
};

export type VodSource = { id: string; playbackUrl: string; durationMs: number };

export type Clip = {
  id: string;
  title: string;
  durationS: number;
  views: number;
  createdAt: string;
  creator: string;
  category: Category | null;
  thumbnail: string | null;
  channelSlug: string;
};

export type ClipSource = { id: string; videoUrl: string };

export type SubscriberBadge = { months: number; src: string };
export type Social = { platform: "instagram" | "x" | "youtube" | "tiktok" | "discord" | "facebook"; handle: string; url: string };
export type ChannelPanel = { id: number; title: string; description: string; link: string | null; image: string | null };
export type ChannelStanding = {
  followingSince: string | null;
  subscription: "paid" | "gift" | string | null;
  subscribedSince: string | null;
  subscriptionEnds: string | null;
  subscribedMonths: number;
  giftedSubs: number;
  kicks: number;
  broadcaster: boolean;
  moderator: boolean;
  /** Your own ban or timeout in this channel's chat. */
  ban: { permanent: boolean; since: string | null; until: string | null } | null;
};
export type Prize = {
  id: string;
  name: string | null;
  kind: string | null;
  rarity: string | null;
  card: string | null;
  thumbnail: string | null;
};
export type Challenge = {
  id: string;
  name: string;
  description: string;
  status: "in_progress" | "claimable" | "claimed";
  progress: number;
  threshold: number;
  recurrence: string;
  endsAt: string | null;
  featured: boolean;
  claimedAt: string | null;
  animation: string | null;
  won: Prize | null;
};
export type Reveal = { roulette: Prize[]; winner: Prize | null };
export type Streak = { days: number; claimedToday: boolean; windowStart: number; windowEnd: number; cells: { number: number; status: string }[] };
export type DropReward = { id: string; name: string; image: string | null; minutes: number; progress: number; claimed: boolean };
export type DropCampaign = {
  id: string;
  name: string;
  category: string | null;
  categorySlug: string | null;
  image: string | null;
  endsAt: string | null;
  connectUrl: string | null;
  connected: boolean;
  url: string | null;
  minutes: number;
  rewards: DropReward[];
};
export type InventoryItem = { id: string; name: string; kind: string; rarity: string | null; thumbnail: string | null; source: string | null; new: boolean };
/** What a viewer did for the channel; `user` is null for an anonymous gifter. `amount` is months for `resub`. */
export type PresenceStatus = {
  /** The playing stream is being reported to Kick right now. It proves no XP. */
  active: boolean;
  /** Watch reports sent since the app started. */
  reports: number;
  /** After a refusal or a drop: milliseconds until the next attempt. */
  retryMs: number | null;
};

export type Activity = {
  kind: "follow" | "reward" | "sub" | "resub" | "gift" | "kicks" | "raid";
  user: string | null;
  title: string | null;
  text: string | null;
  amount: number | null;
  names: string[];
};
export type ChannelReward = {
  id: string;
  title: string;
  description: string;
  cost: number;
  inputRequired: boolean;
  prompt: string;
  paused: boolean;
};
export type GiftPeriod = "week" | "month" | "all";
export type GiftBoard = { period: GiftPeriod; entries: { username: string; quantity: number }[] };
export type ChannelAbout = { panels: ChannelPanel[]; gifters: GiftBoard[] };

export type Badge = {
  type: string;
  text: string;
  count: number | null;
  src: string | null;
  tier: string | null;
  sortOrder: number | null;
};

export type IdentityBadge = { key: string; selected: boolean; channel: boolean; badge: Badge };
/** How you appear in one channel's chat: name color and the badges you may wear there. */
export type ChatIdentity = { color: string | null; badges: IdentityBadge[] };

/** What a stream is called and filed under, as its owner and moderators edit it. */
export type StreamInfo = { title: string; category: Category | null; language: string | null; mature: boolean };
/** A channel-point request waiting for the streamer. */
export type Redemption = { id: string; reward: string; username: string; color: string | null; text: string | null; at: string };
export type RedemptionList = { items: Redemption[]; more: boolean };
export type AdStatus = { optedIn: boolean; blocked: boolean; remaining: number; max: number; periodSeconds: number };

export type EmoteRef = { id: number; name: string; src: string };
export type Token = { text: string } | { emote: EmoteRef };

export type ChatUser = { id: number; username: string; slug: string; color: string | null };

export type ChatMessage = {
  id: string;
  at: string;
  user: ChatUser;
  badges: Badge[];
  replyTo: { id: string; user: string; text: string } | null;
  tokens: Token[];
  /** The reference its sender's client gave it. */
  clientRef?: string;
};

export type Emote = { id: number; name: string; src: string; subscribersOnly: boolean };
export type EmoteSet = { name: string; owner: string | null; emotes: Emote[] };

export type SearchChannel = {
  slug: string;
  name: string;
  avatar: string | null;
  followers: number;
  verified: boolean;
  isLive: boolean;
};

export type SearchResult = { channels: SearchChannel[]; categories: Category[] };

export type Me = { id: number; username: string; slug: string; avatar: string | null };

export type FollowedLive = {
  title: string;
  viewers: number;
  category: Category | null;
  thumbnail: string | null;
  startedAt: string;
};

export type FollowedChannel = {
  slug: string;
  name: string;
  avatar: string | null;
  live: FollowedLive | null;
};

export type ClipSort = "view" | "date";
export type ClipTime = "day" | "week" | "month" | "all";

export type ChatStatus = "connecting" | "connected" | "reconnecting" | "offline";

export type ChannelUser = {
  id: number;
  username: string;
  slug: string;
  avatar: string | null;
  createdAt: string | null;
  followingSince: string | null;
  subscribedMonths: number;
  moderator: boolean;
  owner: boolean;
  banned: boolean;
};

export type GrabTarget =
  | { kind: "live"; slug: string }
  | { kind: "vod"; channelId: number; id: string; range?: [number, number] }
  | { kind: "clip"; id: string };

export type GrabUpdate = {
  id: number;
  state: "running" | "done" | "failed";
  bytes: number;
  seconds: number;
  total: number | null;
  path: string | null;
};

export type EventMap = {
  "grab:update": GrabUpdate;
  "chat:message": { channelId: number; message: ChatMessage };
  /** `automatic`: Kick's own moderation did it, for breaking `rules`. */
  "chat:deleted": { channelId: number; messageId: string; automatic: boolean; rules: string[] };
  /** Kick accepted your message but kept it from the chat. */
  "chat:withheld": { channelId: number; clientRef: string };
  "chat:userBanned": {
    channelId: number;
    username: string;
    permanent: boolean;
    expiresAt: string | null;
    minutes: number | null;
    moderator: string | null;
    reason: string | null;
  };
  "chat:userUnbanned": { channelId: number; username: string; moderator: string | null };
  "chat:cleared": { channelId: number };
  "chat:activity": { channelId: number; activity: Activity };
  "chat:pinned": { channelId: number; message: ChatMessage | null; finishAt: string | null };
  "chat:modes": { channelId: number; chatModes: ChatModes };
  "chat:status": { channelId: number; state: ChatStatus };
  "channel:live": { channelId: number; live: boolean };
  "channel:host": { channelId: number; target: { slug: string; name: string } };
  "auth:changed": Me | null;
  /** An address from outside waits in `link_take`. */
  "link:open": null;
  presence: PresenceStatus;
};

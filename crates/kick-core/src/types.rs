//! The contract types (`docs/CONTRACT.md`), serialized camelCase.

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: u64,
    pub slug: String,
    pub name: String,
    pub thumbnail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub viewers: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Live {
    pub id: u64,
    pub title: String,
    pub viewers: u64,
    pub started_at: String,
    pub category: Option<Category>,
    pub language: Option<String>,
    pub tags: Vec<String>,
    pub mature: bool,
    pub thumbnail: Option<String>,
    /// Signed HLS master playlist. A credential: never log it.
    pub playback_url: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatModes {
    /// Seconds between messages.
    pub slow: Option<u64>,
    /// Minutes a viewer must have followed.
    pub followers_only: Option<u64>,
    pub subscribers_only: bool,
    pub emotes_only: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Channel {
    pub id: u64,
    pub user_id: u64,
    pub slug: String,
    pub name: String,
    pub verified: bool,
    pub followers: u64,
    pub bio: String,
    /// Profile social accounts as opened links, in a fixed platform order.
    pub socials: Vec<Social>,
    /// Kick affiliate: the channel can earn from subscriptions.
    pub affiliate: bool,
    /// What the channel streamed lately, newest first.
    pub recent_categories: Vec<Category>,
    pub avatar: Option<String>,
    pub banner: Option<String>,
    pub chatroom_id: u64,
    pub chat_modes: ChatModes,
    /// Highest month threshold first, so gaps and months beyond the last tier resolve correctly.
    pub subscriber_badges: Vec<SubscriberBadge>,
    pub live: Option<Live>,
    pub following: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveCard {
    pub slug: String,
    pub name: String,
    pub avatar: Option<String>,
    pub title: String,
    pub category: Option<Category>,
    pub language: Option<String>,
    pub viewers: u64,
    /// The streamer chose not to show the count.
    pub viewers_hidden: bool,
    pub mature: bool,
    pub started_at: String,
    pub thumbnail: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page<T> {
    pub items: Vec<T>,
    pub next_cursor: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Vod {
    pub id: String,
    pub title: String,
    pub started_at: String,
    pub duration_ms: u64,
    pub views: u64,
    pub category: Option<Category>,
    pub thumbnail: Option<String>,
}

/// What a music site calls a link.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkTitle {
    pub title: String,
    pub author: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VodSource {
    pub id: String,
    pub playback_url: String,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Clip {
    pub id: String,
    pub title: String,
    pub duration_s: u64,
    pub views: u64,
    pub created_at: String,
    pub creator: String,
    pub category: Option<Category>,
    pub thumbnail: Option<String>,
    pub channel_slug: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipSource {
    pub id: String,
    pub video_url: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Social {
    /// `instagram` | `x` | `youtube` | `tiktok` | `discord` | `facebook`
    pub platform: String,
    /// What the streamer wrote, without a leading `@` (shown as the label).
    pub handle: String,
    pub url: String,
}

/// Everything the channel's About section shows beyond the channel itself.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelAbout {
    pub panels: Vec<ChannelPanel>,
    /// Sub gift leaderboards the streamer left switched on: `week`, `month`, `all`.
    pub gifters: Vec<GiftBoard>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GiftBoard {
    pub period: String,
    pub entries: Vec<Gifter>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gifter {
    pub username: String,
    pub quantity: u64,
}

/// One of the streamer's About panels.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelPanel {
    pub id: u64,
    pub title: String,
    pub description: String,
    /// `http(s)` only; anything else is dropped.
    pub link: Option<String>,
    pub image: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriberBadge {
    pub months: u64,
    pub src: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Badge {
    #[serde(rename = "type")]
    pub kind: String,
    pub text: String,
    /// Subscription months, gift count, or level depending on the badge.
    pub count: Option<u64>,
    pub src: Option<String>,
    pub tier: Option<String>,
    pub sort_order: Option<u64>,
}

/// What a stream is called and filed under, as its owner and moderators edit it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamInfo {
    pub title: String,
    pub category: Option<Category>,
    /// Kick's English name for it, like `Turkish`.
    pub language: Option<String>,
    pub mature: bool,
}

/// A channel-point request waiting for the streamer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Redemption {
    pub id: String,
    pub reward: String,
    pub username: String,
    pub color: Option<String>,
    pub text: Option<String>,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RedemptionList {
    pub items: Vec<Redemption>,
    /// Kick has more than were read.
    pub more: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdStatus {
    /// Ads are switched on for the channel.
    pub opted_in: bool,
    /// Kick currently allows none.
    pub blocked: bool,
    pub remaining: u64,
    pub max: u64,
    /// The time `max` counts for.
    pub period_seconds: u64,
}

/// A badge the viewer may wear in this chat.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdentityBadge {
    pub key: String,
    pub selected: bool,
    /// Belongs to this channel; the others can be worn everywhere.
    pub channel: bool,
    pub badge: Badge,
}

/// How the viewer appears in one channel's chat.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatIdentity {
    pub color: Option<String>,
    pub badges: Vec<IdentityBadge>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmoteRef {
    pub id: u64,
    pub name: String,
    pub src: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum Token {
    Text { text: String },
    Emote { emote: EmoteRef },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatUser {
    pub id: u64,
    pub username: String,
    pub slug: String,
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplyTo {
    pub id: String,
    pub user: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub at: String,
    pub user: ChatUser,
    pub badges: Vec<Badge>,
    pub reply_to: Option<ReplyTo>,
    pub tokens: Vec<Token>,
    /// The reference its sender's client gave it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_ref: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Emote {
    pub id: u64,
    pub name: String,
    pub src: String,
    pub subscribers_only: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmoteSet {
    pub name: String,
    pub owner: Option<String>,
    pub emotes: Vec<Emote>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchChannel {
    pub slug: String,
    pub name: String,
    pub avatar: Option<String>,
    pub followers: u64,
    pub verified: bool,
    pub is_live: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub channels: Vec<SearchChannel>,
    pub categories: Vec<Category>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Me {
    pub id: u64,
    pub username: String,
    pub slug: String,
    pub avatar: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FollowedLive {
    pub title: String,
    pub viewers: u64,
    pub category: Option<Category>,
    pub thumbnail: Option<String>,
    pub started_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FollowedChannel {
    pub slug: String,
    pub name: String,
    pub avatar: Option<String>,
    pub live: Option<FollowedLive>,
}

/// The current pin of a chat (`chat:pinned`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pin {
    pub message: Option<ChatMessage>,
    pub finish_at: Option<String>,
}

/// Messages and the current pin, as `chat_history` reads them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatHistory {
    pub messages: Vec<ChatMessage>,
    pub pin: Pin,
}

/// A chatter as seen from one channel.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelUser {
    pub id: u64,
    pub username: String,
    pub slug: String,
    pub avatar: Option<String>,
    pub created_at: Option<String>,
    pub following_since: Option<String>,
    pub subscribed_months: u64,
    pub moderator: bool,
    pub owner: bool,
    pub banned: bool,
}

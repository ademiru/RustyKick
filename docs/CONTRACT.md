# KickFlex: frontend ↔ backend contract

KickFlex is a Windows desktop client for Kick: live video, chat, followed channels, past broadcasts, clips, categories and search, signed in with the user's own kick.com account.

- **Backend:** `crates/kick-core` is UI-agnostic Rust that talks to Kick. `src-tauri` exposes it as Tauri commands and events.
- **Frontend:** React and TypeScript in `src/`, rendered in WebView2. All Kick data comes through the commands below.
- **The frontend never calls Kick itself**, with one exception: media URLs (images, VOD/clip HLS playlists) load directly in the webview. Live HLS goes through `media_stream` (see "Live media"), because the live playlist's token only allows kick.com origins.

Field names are camelCase in JSON; on the Rust side use `#[serde(rename_all = "camelCase")]`. Times are ISO 8601 UTC strings. Image fields are absolute `https://` URLs, or `null`.

## Errors

Every command returns `Result<T, ApiError>`. `ApiError` is `{ kind, message }`, where `kind` is one of:

| `kind` | Meaning |
|---|---|
| `network` | The request failed or timed out |
| `notFound` | The channel, video or clip doesn't exist (404) |
| `unauthorized` | Needs sign-in, or the session expired |
| `blocked` | 403 or a security policy refusal |
| `rateLimited` | 429 |
| `invalid` | Bad input |
| `internal` | Anything else |

The frontend shows its own toast or inline state for each kind; it never shows a raw message.

## Types (TypeScript view, the source of truth for both sides)

```ts
type Category = { id: number; slug: string; name: string; thumbnail: string | null; viewers?: number; tags?: string[] };
type Live = {
  id: number; title: string; viewers: number; startedAt: string;
  category: Category | null; language: string | null; tags: string[]; mature: boolean;
  thumbnail: string | null;   // current frame
  playbackUrl: string | null; // signed HLS master playlist; treat as secret: never log it
};
type ChatModes = { slow: number | null /* seconds */; followersOnly: number | null /* minutes */; subscribersOnly: boolean; emotesOnly: boolean };
type Channel = {
  id: number; userId: number; slug: string; name: string; verified: boolean;
  followers: number; bio: string; avatar: string | null; banner: string | null;
  chatroomId: number; chatModes: ChatModes; live: Live | null;
  subscriberBadges: { months: number; src: string }[]; // highest matching month threshold first
  following: boolean | null; // null when signed out
};
type LiveCard = { slug: string; name: string; avatar: string | null; title: string; category: Category | null; language: string | null; viewers: number; viewersHidden: boolean /* the streamer hides the count: never show it */; mature: boolean; startedAt: string; thumbnail: string | null };
type Page<T> = { items: T[]; nextCursor: string | null };
type Vod = { id: string /* uuid */; title: string; startedAt: string; durationMs: number; views: number; category: Category | null; thumbnail: string | null };
type VodSource = { id: string; playbackUrl: string; durationMs: number };
type Clip = { id: string; title: string; durationS: number; views: number; createdAt: string; creator: string; category: Category | null; thumbnail: string | null; channelSlug: string };
type ClipSource = { id: string; videoUrl: string }; // HLS playlist (.m3u8), like live and VOD
type Badge = { type: string; text: string; count: number | null; src: string | null; tier: string | null; sortOrder: number | null };
type Token = { text: string } | { emote: { id: number; name: string; src: string } };
type ChatUser = { id: number; username: string; slug: string; color: string | null };
type ChatMessage = {
  id: string; at: string; user: ChatUser; badges: Badge[];
  replyTo: { id: string; user: string; text: string } | null;
  tokens: Token[];
};
type Emote = { id: number; name: string; src: string; subscribersOnly: boolean };
type EmoteSet = { name: string; owner: string | null; emotes: Emote[] }; // channel set, then global/emoji sets
type SearchResult = { channels: { slug: string; name: string; avatar: string | null; followers: number; verified: boolean; isLive: boolean }[]; categories: Category[] };
type Me = { id: number; username: string; slug: string; avatar: string | null };
type FollowedChannel = { slug: string; name: string; avatar: string | null; live: { title: string; viewers: number; category: Category | null; thumbnail: string | null; startedAt: string } | null };
```

## Commands (`invoke(name, args)`)

### Public: no sign-in needed

| Command | Arguments | Returns |
|---|---|---|
| `channel_get` | `{ slug }` | `Channel` |
| `live_playback` | `{ slug }` | `string`: the live stream's playlist address, for muted previews. One request that skips the shared read queue, and the channel's own address when Kick refuses it; `notFound` when nothing is playing |
| `link_title` | `{ url }` | `{ title, author: string \| null }` from YouTube, Spotify or SoundCloud oEmbed. Only those three fixed pages are asked; `notFound` for any other link |
| `channel_videos` | `{ slug }` | `Vod[]` (newest first; finished broadcasts only) |
| `live_recording` | `{ channelId }` | `Vod`: the running broadcast from its start, `notFound` when the streamer keeps no recording. Its playlist is a snapshot, so the player asks for it again at the end |
| `vod_source` | `{ channelId, id }` | `VodSource`. Kick serves a VOD's playlist per channel, so the channel id is required |
| `channel_clips` | `{ slug, sort: "view" \| "date", time: "day" \| "week" \| "month" \| "all" }` | `Clip[]` |
| `clip_source` | `{ id }` | `ClipSource` |
| `clip_get` | `{ id }` | `Clip`, for a clip known only by its address |
| `vod_get` | `{ slug, id }` | `Vod` for the id in a kick.com address. Older broadcasts have another id there than `vod_source` takes; the start time joins the two. `notFound` once Kick no longer lists it |
| `link_take` | `{}` | `string \| null`: the `kickflex:` or kick.com address KickFlex was started with, once. `link:open` announces one that arrives while it runs. Any web page can send one, so it may only open pages and play videos |
| `livestreams` | `{ category?: string /* slug */, language?: string /* comma-separated codes */, cursor?: string }` | `Page<LiveCard>`, sorted by viewers, top first; 24 a page, 100 within a category. Kick ignores any other filter, so viewer range, age, title and the rest run in `src/browse` |
| `channel_user` | `{ slug, username }` | `ChannelUser`: account age, follow date and sub months in that channel |
| `chat_rules` | `{ slug }` | `string`, empty when the channel has none |
| `categories_top` | `{}` | `Category[]` with `viewers`, sorted by viewers |
| `search` | `{ query }` | `SearchResult` |
| `chat_history` | `{ channelId }` | `ChatMessage[]`, oldest first. Also emits `chat:pinned` with the chat's current pin (or `null`) |
| `vod_chat` | `{ channelId, startMs }` | `ChatMessage[]` for the five-second window starting at UTC epoch milliseconds `startMs`, oldest first. No live subscription or writing during replay. |
| `channel_emotes` | `{ slug }` | `EmoteSet[]` |

### Session: kick.com account

| Command | Arguments | Returns |
|---|---|---|
| `auth_status` | `{}` | `Me \| null` |
| `viewer_level` | `{}` | `{level: number, progressXp: number \| null, xpToNextLevel: number \| null, badge: string \| null}` from Kick |
| `channel_points` | `{slug}` | `number` — the signed-in viewer's channel balance, not hours watched |
| `watch_presence` | `{ channelId: number \| null, livestreamId: number \| null, fresh: boolean }` | `null`. While set, reports live playback on Kick's viewer socket (handshake 15 s, ping 30 s, `tracking.user.watch.livestream` on connect and after every 120 s played). `null` ids mean the player stands still: the socket stays open for 90 s without reporting. Attempts share one pace across streams (3 s apart, 5 s to 60 s after a refusal). `fresh` replaces a connection that brings no XP. The event `presence: { active, reports, retryMs: number \| null }` describes the connection, not an acknowledgment of XP or watch time. |
| `auth_login` | `{ language?: "en" \| "tr", google?: boolean }` | `Me`. Opens Kick's sign-in page, optionally selecting Google. Resolves after the session is validated and saved; rejects with `invalid` if the user closes the window |
| `auth_logout` | `{}` | `null`. Clears the session and the login webview's cookies |
| `followed_list` | `{}` | `FollowedChannel[]`, live first by viewers, then offline by name |
| `follow_set` | `{ slug, follow }` | `null` on acceptance. No automatic retries. |
| `follow_confirm` | `{ slug, follow, language?: "en" \| "tr" }` | When the API refuses: loads Kick's channel page out of sight, presses its own follow button (unfollow: "Following", then the confirmation), and closes as soon as Kick reports the new state. Shows the window after 10 s without confirmation. Resolves on close; refresh the channel and verify `following`. |
| `channel_standing` | `{ channelId, slug, username }` | `{followingSince, subscription: "paid" \| "gift" \| null, subscribedSince, subscriptionEnds, subscribedMonths, giftedSubs, kicks, broadcaster, moderator, ban: {permanent, since, until} \| null}`: the signed-in viewer's history, role and chat ban in the channel |
| `rewards_challenges` | `{}` | `Challenge[]`: Kick's watch-time chests (daily, weekly, events) with minutes watched, status (`in_progress` \| `claimable` \| `claimed`), the prize when opened and Kick's chest animation |
| `rewards_claim_challenge` | `{ id }` | `{roulette: Prize[], winner: Prize \| null}`: opens a finished chest; an opened one returns its prize again |
| `rewards_streak` | `{}` | `{days, claimedToday, windowStart, windowEnd, cells}` |
| `rewards_drops` | `{}` | `DropCampaign[]`: active campaigns with the viewer's minutes and per-reward progress |
| `rewards_claim_drop` | `{ campaignId, rewardId }` | `null` |
| `rewards_inventory` | `{}` | `InventoryItem[]`: won collectibles; `new` until marked seen |
| `rewards_mark_seen` | `{ ids }` | `null` |
| `channel_rewards` | `{ slug }` | `ChannelReward[]`: the streamer's enabled channel-point rewards, cheapest first |
| `redeem_reward` | `{ slug, rewardId, message, transactionId /* ULID */ }` | `null`: spends channel points exactly as kick.com does. A retry of the same reward keeps its `transactionId` |
| `stream_info` | `{ slug }` | `StreamInfo { title, category, language, mature }`, also while offline. Owner and moderators only |
| `stream_info_set` | `{ slug, title?, categoryId?, mature? }` | The `StreamInfo` Kick then reports. Only the given parts change; a title is one line of 1–140 characters. Never retried |
| `redemptions` | `{ slug }` | `{ items: Redemption[], more }`: channel-point requests waiting for a decision, oldest first, up to four of Kick's pages. Owner and moderators only |
| `redemptions_decide` | `{ slug, ids /* 1–100 */, accept }` | `string[]`: the ids Kick could not settle. Rejecting gives the points back. Never retried |
| `subscriber_count` | `{ slug }` | `number`: active subscriptions. Owner only |
| `ad_status` | `{}` | `AdStatus { optedIn, blocked, remaining, max, periodSeconds }` for your own channel |
| `ad_break` | `{ slug, id /* UUID */, seconds: 7 \| 15 }` | `null` once Kick takes the request. Kick always uses your own channel, so another `slug` is refused. Never retried |
| `channel_about` | `{ slug }` | `{panels: ChannelPanel[], gifters: GiftBoard[]}`: the About panels in the streamer's order and the sub gift leaderboards that are switched on (`week`, `month`, `all`) |
| `chat_send` | `{ channelId, content, clientRef /* UUID */, replyTo?: string /* parent message id */ }` | `null` once Kick takes it, which doesn't mean it is shown. The message comes back with the same `clientRef`, or `chat:withheld` does. Never retried |
| `chat_identity` | `{ channelId, userId }` | `ChatIdentity { color, badges: { key, selected, channel, badge }[] }`: your name color and the badges you may wear in this chat |
| `chat_identity_set` | `{ channelId, userId, color: "#RRGGBB" \| null, badges: string[] }` | The `ChatIdentity` Kick accepted. Kept per channel. One request when the identity was read before. Replaces the whole choice with badge `key`s you have, at most four of the channel's and four others; `null` keeps the color |
| `moderate` | `{ slug, username, action: "timeout" \| "ban" \| "unban", minutes: number \| null, reason: string \| null }` | `null` once Kick accepts the change: a single write, with Kick checking the role and the target. Main window only. Timeout requires 1–10,080 whole minutes; otherwise `minutes` is `null`. Optional single-line reason (up to 255 characters) for timeout or ban. Unban lifts either restriction and takes no reason. Never retry an unconfirmed action automatically. |
| `chat_delete` | `{ channelId, messageId }` | `null`: deletes one message; Kick checks the permission. Never retried |
| `chat_clear` | `{ slug }` | `null`: empties the chat for everyone (`/clear`); Kick checks the role. Never retried |
| `chat_mode` | `{ channelId, mode: "slow" \| "followers" \| "subscribers" \| "emotes", on: boolean, value: number \| null }` | `ChatModes` as Kick reports them after the change. `value` is 1–120 seconds for slow, 0–10,080 minutes followed for followers, otherwise `null` |

### Realtime chat

| Command | Arguments | Returns |
|---|---|---|
| `chat_join` | `{ channelId, chatroomId }` | `null`. Idempotent; one Centrifugo connection is shared by every joined chat |
| `chat_leave` | `{ channelId }` | `null` |

## Events (`listen(name, cb)`)

All realtime payloads carry `channelId`.

| Event | Payload |
|---|---|
| `chat:message` | `{ channelId, message: ChatMessage }` |
| `chat:deleted` | `{ channelId, messageId, automatic: boolean, rules: string[] }`: `automatic` when Kick's own moderation did it, with the rules it names |
| `chat:withheld` | `{ channelId, clientRef }`: Kick accepted your message but kept it from the chat. Comes from `private-{userId}`, which Kick opens only to you |
| `chat:userBanned` | `{ channelId, username, permanent, expiresAt: string \| null, minutes: number \| null, moderator: string \| null, reason: string \| null }`. Chat and the session log show the action, available details and countdown. A lift or replacement stops the previous countdown. |
| `chat:userUnbanned` | `{ channelId, username, moderator: string \| null }` |
| `chat:cleared` | `{ channelId }` |
| `chat:activity` | `{ channelId, activity: { kind: "follow" \| "reward" \| "sub" \| "resub" \| "gift" \| "kicks" \| "raid", user, title, text, amount, names } }`: follows, redeemed rewards, new, renewed (`amount` is months) and gifted subs, KICKs and raids. `follow` comes from `private-channel_{id}`, which Kick opens only to the channel's owner and moderators |
| `chat:pinned` | `{ channelId, message: ChatMessage \| null, finishAt: string \| null }` |
| `chat:modes` | `{ channelId, chatModes: ChatModes }` |
| `chat:status` | `{ channelId, state: "connecting" \| "connected" \| "reconnecting" \| "offline" }` |
| `channel:live` | `{ channelId, live: boolean }` |
| `channel:host` | `{ channelId, target: { slug, name } }`. The watched channel is hosting another channel |
| `auth:changed` | `Me \| null` |

## Connection checks

`network_status` returns the app's secure DNS preference. `network_dns { enabled }` persists it for new native connections. `network_check` compares system and DNS-over-HTTPS resolution and TCP reachability on port 443 for Kick, its API and the latest allowed media host. It accepts no host input and returns `{ verdict, secureDns, hosts: [{ host, system, secure }] }` with `{ addresses, reachable }` probes. A successful connection does not prove playback. After three consecutive network errors `network:trouble` prompts the viewer to check; the test is opt-in.

## Live media

`media_stream { id, url, onPiece: Channel }` fetches a live playlist or segment as kick.com's player would and hands over the bytes **as they arrive**; it resolves to `{ status, bytes }` at the end. `media_abort { id }` cancels it. Only `https` URLs on `kick.com`, `*.kick.com`, `*.live-video.net` and `*.ttvnw.net`.

Delay comes from three places, and the player handles each:

- The playlist announces the segments being produced right now (`#EXT-X-PREFETCH`). `src/player/playlist.ts` rewrites them into normal segments.
- Those segments stream at encoder speed. Pieces go to hls.js as they come (`src/player/ipcLoader.ts`).
- `src/player/liveSync.ts` keeps the chosen margin by nudging the playback rate, and picks the quality itself, because a download at encoder speed says nothing about the connection.

## Saving

| Command | Arguments | Returns |
|---|---|---|
| `grab_start` | `{ id, target: GrabTarget, name: string[], height: number \| null }` | `null`; progress arrives as `grab:update` (`GrabUpdate`) |
| `grab_control` | `{ id, action: "stop" \| "pause" \| "resume" }` | `null` |
| `screenshot_save` | raw PNG body, ASCII `x-name` header | the file's path |

Files are the original stream (`.ts`, or `.mp4` where it has an init map) in Videos\KickFlex and Pictures\KickFlex. A live recording also includes what the playlist still holds from just before.

### Application updates

`update:ready` delivers the verified version string to the main window. `update_ready` returns the staged version or `null` after reload. `update_now` applies it and restarts, unless a download or recording is active. Normal exit applies a staged version without relaunching.

## Rate limits

At most 4 reads run at once. After "too many requests" every read pauses (Kick's `Retry-After`, or 2 s then 5 s) and is tried again twice. Requests that change something are never repeated.

## Window

- The window is frameless (`decorations: false`) and starts hidden. The frontend calls `getCurrentWindow().show()` after its first render. The backend also shows the window after 3 s as a fallback.
- The title bar is drawn by the frontend: a drag region (`data-tauri-drag-region`) plus minimize, maximize and close buttons through the window API.
- Capabilities must allow `show`, `minimize`, `toggleMaximize`, `close`, `startDragging` and `isMaximized`, plus window resize events.

## Dev QA (no desktop input)

- Run `npm run tauri dev` with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`.
- Drive and screenshot the app over CDP at `http://127.0.0.1:9222`, using `Page.captureScreenshot` and `Runtime.evaluate`.
- Never use SendInput, SetCursorPos or SendKeys.

//! The signed-in viewer: who they are and whom they follow.

use std::collections::HashMap;

use serde_json::Value;

use crate::channel::{channel_thumbnail, check_segment};
use crate::client::Kick;
use crate::error::{ApiError, Result};
use crate::http::{KICK, WEB};
use crate::parse::*;
use crate::types::*;

/// Guards against a cursor that never ends.
const MAX_FOLLOWED_PAGES: usize = 50;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewerLevel {
    level: u64,
    progress_xp: Option<u64>,
    xp_to_next_level: Option<u64>,
    badge: Option<String>,
}

fn map_level(v: &Value) -> Result<ViewerLevel> {
    let data = at(v, "/data");
    Ok(ViewerLevel {
        level: u64_at(data, "/level").ok_or_else(|| ApiError::internal("missing Kick level"))?,
        progress_xp: u64_at(data, "/progress_xp"),
        xp_to_next_level: u64_at(data, "/xp_to_next_level"),
        badge: image_at(data, "/badge/animated_image_url").or_else(|| image_at(data, "/badge/image_url")),
    })
}

/// Where the signed-in viewer stands with one channel, as Kick's channel page shows it.
#[derive(Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelStanding {
    following_since: Option<String>,
    /// `paid` | `gift` (Kick's word) while a subscription is active.
    subscription: Option<String>,
    subscribed_since: Option<String>,
    subscription_ends: Option<String>,
    /// Months subscribed in total, from the subscriber badge (Kick counts gaps out).
    subscribed_months: u64,
    gifted_subs: u64,
    kicks: u64,
    broadcaster: bool,
    moderator: bool,
    /// The viewer's own ban or timeout in this channel's chat.
    ban: Option<OwnBan>,
}

#[derive(Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnBan {
    permanent: bool,
    since: Option<String>,
    until: Option<String>,
}

impl ChannelStanding {
    pub fn is_staff(&self) -> bool {
        self.broadcaster || self.moderator
    }
}

fn map_standing(me: &Value, identity: Option<&Value>) -> ChannelStanding {
    let data = at(me, "/data");
    let sub = at(data, "/subscription");
    let months = identity
        .and_then(|i| at(i, "/badges").as_array())
        .and_then(|badges| badges.iter().find(|b| str_at(b, "/type").as_deref() == Some("subscriber")))
        .and_then(|b| u64_at(b, "/count"))
        .unwrap_or(0);
    ChannelStanding {
        following_since: time_at(data, "/following_since"),
        subscription: sub.is_object().then(|| str_at(sub, "/type").unwrap_or_else(|| "paid".into())),
        subscribed_since: time_at(sub, "/subscriber_since"),
        subscription_ends: time_at(sub, "/expires_at"),
        subscribed_months: months,
        gifted_subs: u64_at(data, "/leaderboards/gifts/lifetime").unwrap_or(0),
        kicks: u64_at(data, "/leaderboards/kicks/lifetime").unwrap_or(0),
        broadcaster: bool_at(data, "/channel_roles/is_broadcaster") || identity.is_some_and(|i| bool_at(i, "/is_channel_owner")),
        moderator: bool_at(data, "/channel_roles/is_moderator") || identity.is_some_and(|i| bool_at(i, "/is_moderator")),
        ban: Some(at(data, "/banned")).filter(|b| b.is_object()).map(|b| OwnBan {
            permanent: bool_at(b, "/permanent"),
            since: time_at(b, "/banned_at").or_else(|| time_at(b, "/created_at")),
            until: time_at(b, "/expires_at"),
        }),
    }
}

fn map_points(v: &Value) -> Result<u64> {
    u64_at(v, "/data/points").ok_or_else(|| ApiError::internal("missing channel points"))
}

impl Kick {
    pub async fn viewer_level(&self) -> Result<ViewerLevel> {
        let token = self.require_session()?;
        let v = self.http.get(&format!("{WEB}/api/v1/gamification/user/level"), &[], Some(&token)).await?;
        map_level(&v)
    }

    pub async fn channel_points(&self, slug: &str) -> Result<u64> {
        let slug = check_segment("slug", slug)?;
        let token = self.require_session()?;
        let v = self.http.get(&format!("{KICK}/api/v2/channels/{slug}/points"), &[], Some(&token)).await?;
        map_points(&v)
    }

    /// The signed-in viewer's follow, subscription and gifting history with one channel.
    pub async fn channel_standing(&self, channel_id: u64, slug: &str, username: &str) -> Result<ChannelStanding> {
        let slug = check_segment("slug", slug)?;
        let username = check_segment("username", username)?;
        let token = self.require_session()?;
        let (me_url, identity_url) =
            (format!("{WEB}/api/v1/channels/{channel_id}/me"), format!("{KICK}/api/v2/channels/{slug}/users/{username}"));
        let (me, identity) =
            tokio::join!(self.http.get(&me_url, &[], Some(&token)), self.http.get(&identity_url, &[], None));
        Ok(map_standing(&me?, identity.ok().as_ref()))
    }

    /// The signed-in viewer, with the current session.
    pub async fn me(&self) -> Result<Me> {
        let token = self.require_session()?;
        self.me_with(&token).await
    }

    /// The viewer a session token belongs to. kick.com answers `{}` (200) without a valid session.
    pub async fn me_with(&self, token: &str) -> Result<Me> {
        let v = self.http.get(&format!("{KICK}/api/v1/user"), &[], Some(token)).await?;
        account_response(&v)
    }

    /// Followed channels: live ones first by viewers, then the rest by name.
    pub async fn followed_list(&self) -> Result<Vec<FollowedChannel>> {
        let token = self.require_session()?;
        let token = token.as_str();
        let followed_url = format!("{KICK}/api/v2/channels/followed");
        let live_url = format!("{KICK}/api/v1/user/livestreams");
        let (first, live) =
            tokio::join!(self.http.get(&followed_url, &[], Some(token)), self.http.get(&live_url, &[], Some(token)));
        let mut pages = vec![first?];
        let live = live?;
        while pages.len() < MAX_FOLLOWED_PAGES {
            let Some(cursor) = pages.last().and_then(|p| str_at(p, "/nextCursor").or_else(|| str_at(p, "/next_cursor"))) else {
                break;
            };
            let page = self.http.get(&followed_url, &[("cursor", cursor)], Some(token)).await?;
            pages.push(page);
        }
        Ok(map_followed(&pages, &live))
    }
}

fn account_response(v: &Value) -> Result<Me> {
    if v.as_object().is_some_and(|o| o.is_empty()) {
        return Err(ApiError::unauthorized("the session is not signed in"));
    }
    map_me(v).ok_or_else(|| ApiError::internal("unexpected account response"))
}

pub(crate) fn map_me(v: &Value) -> Option<Me> {
    let v = if at(v, "/data").is_object() { at(v, "/data") } else { v };
    let id = u64_at(v, "/id")?;
    let username = str_at(v, "/username")?;
    Some(Me {
        id,
        slug: str_at(v, "/streamer_channel/slug").unwrap_or_else(|| username.to_ascii_lowercase()),
        avatar: image_at(v, "/profile_pic").or_else(|| image_at(v, "/profilepic")).or_else(|| image_at(v, "/profile_picture")),
        username,
    })
}

/// `pages`: `/api/v2/channels/followed` answers (`{channels: [...], nextCursor}`);
/// `live`: `/api/v1/user/livestreams` (the followed channels that are live, full stream objects).
pub(crate) fn map_followed(pages: &[Value], live: &Value) -> Vec<FollowedChannel> {
    let mut streams: HashMap<String, (FollowedLive, String, Option<String>)> = HashMap::new();
    for s in live.as_array().into_iter().flatten().chain(at(live, "/data").as_array().into_iter().flatten()) {
        let Some(slug) = str_at(s, "/channel/slug") else { continue };
        let Some(started_at) = time_at(s, "/start_time").or_else(|| time_at(s, "/created_at")) else { continue };
        let channel_id = u64_at(s, "/channel_id").or_else(|| u64_at(s, "/channel/id"));
        let followed_live = FollowedLive {
            title: str_at(s, "/session_title").unwrap_or_default(),
            viewers: u64_at(s, "/viewer_count").or_else(|| u64_at(s, "/viewers")).unwrap_or(0),
            category: category_ref_of(at(s, "/categories/0")),
            thumbnail: image_at(s, "/thumbnail").or_else(|| channel_id.map(channel_thumbnail)),
            started_at,
        };
        let name = str_at(s, "/channel/user/username").unwrap_or_else(|| slug.clone());
        let avatar = image_at(s, "/channel/user/profilepic").or_else(|| image_at(s, "/channel/user/profile_pic"));
        streams.insert(slug.to_ascii_lowercase(), (followed_live, name, avatar));
    }

    let mut channels: Vec<FollowedChannel> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for page in pages {
        let items = if page.is_array() { page } else { at(page, "/channels") };
        for c in items.as_array().into_iter().flatten() {
            let Some(slug) = str_at(c, "/channel_slug").or_else(|| str_at(c, "/slug")) else { continue };
            if !seen.insert(slug.to_ascii_lowercase()) {
                continue;
            }
            let stream = streams.remove(&slug.to_ascii_lowercase());
            channels.push(FollowedChannel {
                name: str_at(c, "/user_username")
                    .or_else(|| str_at(c, "/username"))
                    .or_else(|| stream.as_ref().map(|s| s.1.clone()))
                    .unwrap_or_else(|| slug.clone()),
                avatar: image_at(c, "/profile_picture").or_else(|| stream.as_ref().and_then(|s| s.2.clone())),
                live: stream.map(|s| s.0),
                slug,
            });
        }
    }
    // Live streams of followed channels the sidebar list didn't name (it pages, the live list doesn't).
    for (slug_key, (followed_live, name, avatar)) in streams {
        if seen.insert(slug_key.clone()) {
            channels.push(FollowedChannel { slug: slug_key, name, avatar, live: Some(followed_live) });
        }
    }
    channels.sort_by(|a, b| match (&a.live, &b.live) {
        (Some(x), Some(y)) => y.viewers.cmp(&x.viewers),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });
    channels
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn account_progress_preserves_zero_and_missing_fields() {
        let level = map_level(&json!({"data":{"level":"38","progress_xp":0,"xp_to_next_level":"124",
            "badge":{"image_url":"https://ext.cdn.kick.com/chat/badges/level.png"}}})).unwrap();
        assert_eq!((level.level, level.progress_xp, level.xp_to_next_level), (38, Some(0), Some(124)));
        assert_eq!(level.badge.as_deref(), Some("https://ext.cdn.kick.com/chat/badges/level.png"));
        assert!(map_level(&json!({"data": {}})).is_err());
        assert_eq!(map_points(&json!({"data":{"points":"0"}})).unwrap(), 0);
        assert!(map_points(&json!({"data":null})).is_err());
    }

    #[test]
    fn me_shapes() {
        assert_eq!(account_response(&json!({})).unwrap_err().kind, crate::ErrorKind::Unauthorized);
        assert_eq!(account_response(&json!({"error":"temporarily unavailable"})).unwrap_err().kind, crate::ErrorKind::Internal);
        assert_eq!(map_me(&json!({})), None);
        let me = map_me(&json!({"id": 5, "username": "Ada", "profile_pic": "https://files.kick.com/a.webp", "streamer_channel": {"slug": "ada"}})).unwrap();
        assert_eq!(me, Me { id: 5, username: "Ada".into(), slug: "ada".into(), avatar: Some("https://files.kick.com/a.webp".into()) });
    }

    #[test]
    fn standing_reads_follow_subscription_and_gifts() {
        let me = serde_json::json!({"data":{"following_since":"2024-12-12T22:59:15Z","leaderboards":{"gifts":{"lifetime":29},"kicks":{"lifetime":100}},
            "subscription":{"expires_at":"2026-12-21T17:20:58Z","subscriber_since":"2026-11-20T17:20:58Z","type":"gift"}}});
        let identity = serde_json::json!({"badges":[{"type":"og"},{"type":"subscriber","count":15}]});
        let s = map_standing(&me, Some(&identity));
        assert_eq!(s.subscription.as_deref(), Some("gift"));
        assert_eq!((s.subscribed_months, s.gifted_subs, s.kicks), (15, 29, 100));
        assert!(s.following_since.is_some() && s.subscription_ends.is_some());

        assert!(s.ban.is_none() && !s.moderator && !s.broadcaster);

        let banned = map_standing(&serde_json::json!({"data":{"channel_roles":{"is_broadcaster":false,"is_moderator":true},
            "banned":{"banned_at":"2026-12-01T10:00:00Z","expires_at":null,"permanent":true}}}), None);
        assert!(banned.moderator);
        let ban = banned.ban.unwrap();
        assert!(ban.permanent && ban.since.is_some() && ban.until.is_none());

        let none = map_standing(&serde_json::json!({"data":{"following_since":null,"subscription":null}}), None);
        assert_eq!((none.subscription, none.following_since, none.subscribed_months), (None, None, 0));
    }

    /// Shapes as kick.com's own bundle reads them (no signed-in recording exists): the sidebar's
    /// `followed` items and `user/livestreams` items, which share the legacy livestream serializer
    /// recorded in `stream_livestream.json`.
    #[test]
    fn followed_merges_and_sorts() {
        let path = format!("{}/tests/fixtures/stream_livestream.json", env!("CARGO_MANIFEST_DIR"));
        let stream: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let live_slug = str_at(&stream, "/channel/slug").unwrap();
        let pages = vec![
            json!({"channels": [
                {"channel_slug": "zed", "user_username": "Zed", "profile_picture": null, "is_live": false},
                {"channel_slug": live_slug, "user_username": "Live One", "profile_picture": "https://files.kick.com/p.webp", "is_live": true, "viewer_count": 3},
            ], "nextCursor": "x"}),
            json!({"channels": [{"channel_slug": "amy", "user_username": "amy", "is_live": false}], "nextCursor": null}),
        ];
        let followed = map_followed(&pages, &json!([stream]));
        let names: Vec<&str> = followed.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, ["Live One", "amy", "Zed"]);
        let live = followed[0].live.as_ref().unwrap();
        assert!(live.viewers > 0);
        assert!(live.started_at.ends_with('Z'));
        assert!(live.thumbnail.is_some());
        assert_eq!(followed[2].avatar, None);
    }
}

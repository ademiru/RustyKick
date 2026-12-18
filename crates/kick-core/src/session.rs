//! The signed-in viewer: who they are and whom they follow.

use std::collections::HashMap;

use serde_json::Value;

use crate::channel::channel_thumbnail;
use crate::client::Kick;
use crate::error::{ApiError, Result};
use crate::http::KICK;
use crate::parse::*;
use crate::types::*;

/// Guards against a cursor that never ends.
const MAX_FOLLOWED_PAGES: usize = 50;

impl Kick {
    /// The signed-in viewer, with the current session.
    pub async fn me(&self) -> Result<Me> {
        let token = self.require_session()?;
        self.me_with(&token).await
    }

    /// The viewer a session token belongs to. kick.com answers `{}` (200) without a valid session.
    pub async fn me_with(&self, token: &str) -> Result<Me> {
        let v = self.http.get(&format!("{KICK}/api/v1/user"), &[], Some(token)).await?;
        map_me(&v).ok_or_else(|| ApiError::unauthorized("the session is not signed in"))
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
    fn me_shapes() {
        assert_eq!(map_me(&json!({})), None);
        let me = map_me(&json!({"id": 5, "username": "Ada", "profile_pic": "https://files.kick.com/a.webp", "streamer_channel": {"slug": "ada"}})).unwrap();
        assert_eq!(me, Me { id: 5, username: "Ada".into(), slug: "ada".into(), avatar: Some("https://files.kick.com/a.webp".into()) });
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

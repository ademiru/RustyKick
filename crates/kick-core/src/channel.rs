//! A channel and what hangs off it: VODs, clips, emotes.

use std::collections::HashMap;

use reqwest::Method;
use serde_json::{Value, json};

use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::http::{KICK, WEB};
use crate::parse::*;
use crate::types::*;

/// Slugs and ids that go into a URL path: Kick's are ASCII letters, digits, `-` and `_`.
pub(crate) fn check_segment<'a>(what: &str, value: &'a str) -> Result<&'a str> {
    let value = value.trim();
    if value.is_empty() || value.len() > 100 || !value.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return Err(ApiError::invalid(format!("invalid {what}")));
    }
    Ok(value)
}

impl Kick {
    pub async fn channel_get(&self, slug: &str) -> Result<Channel> {
        let slug = check_segment("slug", slug)?;
        let bearer = self.session();
        let channel_url = format!("{KICK}/api/v2/channels/{slug}");
        let me_url = format!("{KICK}/api/v2/channels/{slug}/me");
        let (channel, me) = tokio::join!(self.http.get(&channel_url, &[], bearer.as_deref()), async {
            match bearer.as_deref() {
                Some(token) => Some(self.http.get(&me_url, &[], Some(token)).await),
                None => None,
            }
        });
        let channel = channel?;
        let id = u64_at(&channel, "/id").ok_or_else(|| ApiError::internal("channel without id"))?;
        // web.kick.com's chat settings are what kick.com's chat obeys; the v2 chatroom's copy goes stale.
        let settings = self.http.get(&format!("{WEB}/api/v1/channels/{id}/chat/settings"), &[], bearer.as_deref()).await;
        let following = match me {
            Some(Ok(me)) => Some(following_of(&me)),
            // A lapsed session reads as signed out here; `auth_status` reports the lapse.
            Some(Err(_)) | None => None,
        };
        map_channel(&channel, settings.ok().as_ref().map(|s| at(s, "/data")), following)
    }

    /// Finished broadcasts, newest first.
    pub async fn channel_videos(&self, slug: &str) -> Result<Vec<Vod>> {
        let slug = check_segment("slug", slug)?;
        let list = self.http.get(&format!("{KICK}/api/v2/channels/{slug}/videos"), &[], None).await?;
        let Some(channel_id) = list.as_array().and_then(|items| items.iter().find_map(|v| u64_at(v, "/channel_id"))) else {
            return Ok(Vec::new());
        };
        // web.kick.com's list has the ids `vod_source` takes (older VODs have another uuid in v2)
        // and each VOD's own thumbnail; v2 adds the view counts and category images.
        let web = self.http.get(&format!("{WEB}/api/v1/channels/{channel_id}/videos"), &[], None).await?;
        Ok(map_videos(&web, &list))
    }

    pub async fn vod_source(&self, channel_id: u64, id: &str) -> Result<VodSource> {
        let id = check_segment("video id", id)?;
        let v = self.http.get(&format!("{WEB}/api/v1/channels/{channel_id}/videos/{id}"), &[], None).await?;
        map_vod_source(at(&v, "/data"))
    }

    pub async fn channel_clips(&self, slug: &str, sort: &str, time: &str) -> Result<Vec<Clip>> {
        let slug = check_segment("slug", slug)?;
        if !matches!(sort, "view" | "date") {
            return Err(ApiError::invalid("sort must be view or date"));
        }
        if !matches!(time, "day" | "week" | "month" | "all") {
            return Err(ApiError::invalid("time must be day, week, month or all"));
        }
        let query = [("sort", sort.to_owned()), ("time", time.to_owned())];
        let v = self.http.get(&format!("{KICK}/api/v2/channels/{slug}/clips"), &query, None).await?;
        Ok(at(&v, "/clips").as_array().map(|clips| clips.iter().filter_map(map_clip).collect()).unwrap_or_default())
    }

    pub async fn clip_source(&self, id: &str) -> Result<ClipSource> {
        let id = check_segment("clip id", id)?;
        let v = self.http.get(&format!("{KICK}/api/v2/clips/{id}"), &[], None).await?;
        map_clip_source(at(&v, "/clip"))
    }

    pub async fn channel_emotes(&self, slug: &str) -> Result<Vec<EmoteSet>> {
        let slug = check_segment("slug", slug)?;
        let bearer = self.session();
        let v = self.http.get(&format!("{KICK}/emotes/{slug}"), &[], bearer.as_deref()).await?;
        Ok(map_emotes(&v, slug))
    }

    pub async fn channel_user(&self, slug: &str, username: &str) -> Result<ChannelUser> {
        let slug = check_segment("slug", slug)?;
        let username = check_segment("username", username)?;
        let url = format!("{KICK}/api/v2/channels/{slug}/users/{username}");
        map_channel_user(&self.http.get(&url, &[], self.session().as_deref()).await?)
    }

    /// The channel's chat rules; empty when it has none.
    pub async fn chat_rules(&self, slug: &str) -> Result<String> {
        let slug = check_segment("slug", slug)?;
        let v = self.http.get(&format!("{KICK}/api/v2/channels/{slug}/chatroom/rules"), &[], None).await?;
        Ok(str_at(&v, "/data/rules").unwrap_or_default())
    }

    /// Follows or unfollows a channel with the signed-in session.
    pub async fn follow_set(&self, slug: &str, follow: bool) -> Result<()> {
        let slug = check_segment("slug", slug)?;
        let token = self.require_session()?;
        let method = if follow { Method::POST } else { Method::DELETE };
        let url = format!("{KICK}/api/v2/channels/{slug}/follow");
        match self.http.send(method, &url, None, Some(&token)).await {
            Ok(_) => Ok(()),
            // Unfollowing a channel that isn't followed is already the wanted state.
            Err(err) if !follow && err.kind == ErrorKind::NotFound => Ok(()),
            Err(err) => Err(err),
        }
    }
}

fn map_channel_user(v: &Value) -> Result<ChannelUser> {
    Ok(ChannelUser {
        id: u64_at(v, "/id").ok_or_else(|| ApiError::internal("user without id"))?,
        username: str_at(v, "/username").unwrap_or_default(),
        slug: str_at(v, "/slug").unwrap_or_default(),
        avatar: image_at(v, "/profile_pic"),
        created_at: time_at(v, "/created_at"),
        following_since: time_at(v, "/following_since"),
        subscribed_months: u64_at(v, "/subscribed_for").unwrap_or(0),
        moderator: bool_at(v, "/is_moderator"),
        owner: bool_at(v, "/is_channel_owner"),
        banned: !at(v, "/banned").is_null(),
    })
}

fn following_of(me: &Value) -> bool {
    let me = if at(me, "/data").is_object() { at(me, "/data") } else { me };
    bool_at(me, "/is_following") || bool_at(me, "/following") || str_at(me, "/following_since").is_some()
}

pub(crate) fn map_chat_modes_v2(chatroom: &Value) -> ChatModes {
    ChatModes {
        slow: bool_at(chatroom, "/slow_mode").then(|| u64_at(chatroom, "/message_interval").unwrap_or(0)),
        followers_only: bool_at(chatroom, "/followers_mode").then(|| u64_at(chatroom, "/following_min_duration").unwrap_or(0)),
        subscribers_only: bool_at(chatroom, "/subscribers_mode"),
        emotes_only: bool_at(chatroom, "/emotes_mode"),
    }
}

/// web.kick.com's chat settings (also the `ChatSettingsChanged` payload).
pub(crate) fn map_chat_settings(s: &Value) -> ChatModes {
    ChatModes {
        slow: bool_at(s, "/slow_mode/enabled").then(|| u64_at(s, "/slow_mode/duration_seconds").unwrap_or(0)),
        followers_only: bool_at(s, "/followers_only_mode/enabled")
            .then(|| u64_at(s, "/followers_only_mode/duration_seconds").unwrap_or(0) / 60),
        subscribers_only: bool_at(s, "/subscribers_only_mode/enabled"),
        emotes_only: bool_at(s, "/emotes_only_mode/enabled"),
    }
}

pub(crate) fn channel_thumbnail(channel_id: u64) -> String {
    format!("{WEB}/api/v1/channels/{channel_id}/thumbnail.jpeg?height=720")
}

pub(crate) fn map_channel(v: &Value, settings: Option<&Value>, following: Option<bool>) -> Result<Channel> {
    let id = u64_at(v, "/id").ok_or_else(|| ApiError::internal("channel without id"))?;
    let slug = str_at(v, "/slug").ok_or_else(|| ApiError::internal("channel without slug"))?;
    let chatroom_id = u64_at(v, "/chatroom/id").ok_or_else(|| ApiError::internal("channel without chatroom"))?;
    let chat_modes = match settings.filter(|s| s.is_object()) {
        Some(s) => map_chat_settings(s),
        None => map_chat_modes_v2(at(v, "/chatroom")),
    };
    let live = at(v, "/livestream");
    let live = (live.is_object() && (at(live, "/is_live").is_null() || bool_at(live, "/is_live")))
        .then(|| map_channel_live(id, live, v))
        .flatten();
    Ok(Channel {
        id,
        user_id: u64_at(v, "/user_id").or_else(|| u64_at(v, "/user/id")).unwrap_or(0),
        name: str_at(v, "/user/username").unwrap_or_else(|| slug.clone()),
        slug,
        verified: verified_of(at(v, "/verified")),
        followers: u64_at(v, "/followers_count").or_else(|| u64_at(v, "/followersCount")).unwrap_or(0),
        bio: str_at(v, "/user/bio").unwrap_or_default(),
        avatar: image_at(v, "/user/profile_pic").or_else(|| image_at(v, "/user/profilepic")),
        banner: image_at(v, "/banner_image").or_else(|| image_at(v, "/offline_banner_image")),
        chatroom_id,
        chat_modes,
        live,
        following,
    })
}

fn map_channel_live(channel_id: u64, live: &Value, channel: &Value) -> Option<Live> {
    let category = at(live, "/categories/0");
    // The stream's category carries no image; the channel's recent categories do.
    let banner = u64_at(category, "/id").and_then(|cid| {
        at(channel, "/recent_categories")
            .as_array()?
            .iter()
            .find(|c| u64_at(c, "/id") == Some(cid))
            .and_then(|c| image_at(c, "/banner"))
    });
    let category = category_ref_of(category).map(|c| Category { thumbnail: c.thumbnail.or(banner), ..c });
    Some(Live {
        id: u64_at(live, "/id")?,
        title: str_at(live, "/session_title").unwrap_or_default(),
        viewers: u64_at(live, "/viewer_count").or_else(|| u64_at(live, "/viewers")).unwrap_or(0),
        started_at: time_at(live, "/start_time").or_else(|| time_at(live, "/created_at"))?,
        category,
        language: str_at(live, "/lang_iso").or_else(|| str_at(live, "/language")),
        tags: strings_of(at(live, "/tags")),
        mature: bool_at(live, "/is_mature"),
        thumbnail: image_at(live, "/thumbnail").or_else(|| Some(channel_thumbnail(channel_id))),
        playback_url: str_at(channel, "/playback_url"),
    })
}

/// `web`: web.kick.com's `/channels/<id>/videos` (`{data: [...]}`); `v2`: kick.com's
/// `/api/v2/channels/<slug>/videos`. The two lists name the same broadcast by its start second.
pub(crate) fn map_videos(web: &Value, v2: &Value) -> Vec<Vod> {
    let details: HashMap<i64, &Value> = v2
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|v| {
            let started = str_at(v, "/start_time").or_else(|| str_at(v, "/created_at")).and_then(|s| parse_time(&s))?;
            Some((started.timestamp(), v))
        })
        .collect();
    let mut vods: Vec<(i64, Vod)> = at(web, "/data")
        .as_array()
        .into_iter()
        .flatten()
        .filter(|v| !bool_at(v, "/is_live"))
        .filter_map(|v| {
            let started = str_at(v, "/start_time").and_then(|s| parse_time(&s))?;
            let detail = details.get(&started.timestamp()).copied().unwrap_or(&Value::Null);
            let category = category_ref_of(at(v, "/category")).map(|c| Category {
                thumbnail: c.thumbnail.or_else(|| {
                    let other = at(detail, "/categories/0");
                    (u64_at(other, "/id") == Some(c.id)).then(|| image_at(other, "/banner")).flatten()
                }),
                ..c
            });
            let vod = Vod {
                id: str_at(v, "/id")?,
                title: str_at(v, "/title").or_else(|| str_at(detail, "/session_title")).unwrap_or_default(),
                started_at: iso(started),
                // v2 has milliseconds, web whole seconds.
                duration_ms: u64_at(detail, "/duration").or_else(|| u64_at(v, "/duration").map(|s| s * 1000)).unwrap_or(0),
                views: u64_at(detail, "/video/views").or_else(|| u64_at(detail, "/views")).unwrap_or(0),
                category,
                thumbnail: image_at(v, "/thumbnail"),
            };
            Some((started.timestamp_millis(), vod))
        })
        .collect();
    vods.sort_by_key(|(started, _)| std::cmp::Reverse(*started));
    vods.into_iter().map(|(_, vod)| vod).collect()
}

pub(crate) fn map_vod_source(v: &Value) -> Result<VodSource> {
    let id = str_at(v, "/id").ok_or_else(|| ApiError::not_found("video not found"))?;
    let playback_url = image_at(v, "/recording_url").ok_or_else(|| ApiError::not_found("this video has no recording"))?;
    Ok(VodSource { id, playback_url, duration_ms: u64_at(v, "/duration").unwrap_or(0) * 1000 })
}

pub(crate) fn map_clip(v: &Value) -> Option<Clip> {
    Some(Clip {
        id: str_at(v, "/id")?,
        title: str_at(v, "/title").unwrap_or_default(),
        duration_s: u64_at(v, "/duration").unwrap_or(0),
        views: u64_at(v, "/view_count").or_else(|| u64_at(v, "/views")).unwrap_or(0),
        created_at: time_at(v, "/created_at")?,
        creator: str_at(v, "/creator/username").or_else(|| str_at(v, "/creator/slug")).unwrap_or_default(),
        category: category_ref_of(at(v, "/category")),
        thumbnail: image_at(v, "/thumbnail_url"),
        channel_slug: str_at(v, "/channel/slug")?,
    })
}

pub(crate) fn map_clip_source(v: &Value) -> Result<ClipSource> {
    let id = str_at(v, "/id").ok_or_else(|| ApiError::not_found("clip not found"))?;
    let video_url = image_at(v, "/video_url")
        .or_else(|| image_at(v, "/clip_url"))
        .ok_or_else(|| ApiError::not_found("this clip has no video"))?;
    Ok(ClipSource { id, video_url })
}

pub(crate) fn map_emotes(v: &Value, slug: &str) -> Vec<EmoteSet> {
    let Some(sets) = v.as_array() else { return Vec::new() };
    let mut channel_sets = Vec::new();
    let mut other_sets = Vec::new();
    for set in sets {
        let emotes: Vec<Emote> = at(set, "/emotes")
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(|e| {
                        let id = u64_at(e, "/id")?;
                        Some(Emote {
                            id,
                            name: str_at(e, "/name")?,
                            src: emote_src(id),
                            subscribers_only: bool_at(e, "/subscribers_only"),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();
        if emotes.is_empty() {
            continue;
        }
        match str_at(set, "/slug") {
            // A channel's set: named after its owner.
            Some(owner) => {
                let name = str_at(set, "/user/username").unwrap_or_else(|| owner.clone());
                let own = owner.eq_ignore_ascii_case(slug);
                let set = EmoteSet { name, owner: Some(owner), emotes };
                if own { channel_sets.insert(0, set) } else { channel_sets.push(set) }
            }
            None => other_sets.push(EmoteSet {
                name: str_at(set, "/name").or_else(|| str_at(set, "/id")).unwrap_or_default(),
                owner: None,
                emotes,
            }),
        }
    }
    channel_sets.extend(other_sets);
    channel_sets
}

/// The body of a chat message send (a plain message or a reply).
pub(crate) fn send_body(content: &str, reply_to: Option<&ReplyTarget>, message_ref: &str) -> Value {
    match reply_to {
        None => json!({ "content": content, "type": "message", "message_ref": message_ref }),
        Some(r) => json!({
            "content": content,
            "type": "reply",
            "message_ref": message_ref,
            "metadata": {
                "original_message": { "id": r.id, "content": r.content },
                "original_sender": { "id": r.user_id, "username": r.username },
            },
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> Value {
        let path = format!("{}/tests/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    #[test]
    fn channel_user() {
        let u = map_channel_user(&serde_json::json!({
            "id": 1160406, "username": "BotRix", "slug": "botrix", "profile_pic": "https://files.kick.com/a.webp",
            "is_channel_owner": false, "is_moderator": true, "following_since": null,
            "created_at": "2023-02-21T18:44:42.000000Z", "subscribed_for": 0, "banned": null
        }))
        .unwrap();
        assert!(u.moderator && !u.banned && u.following_since.is_none());
        assert_eq!(u.created_at.as_deref(), Some("2023-02-21T18:44:42.000Z"));
    }

    #[test]
    fn channel_from_recording() {
        let v = fixture("channel_v2");
        let settings = fixture("chat_settings");
        let c = map_channel(&v, Some(at(&settings, "/data")), None).unwrap();
        assert_eq!((c.id, c.user_id, c.chatroom_id), (669746, 690420, 669512));
        assert_eq!(c.slug, "westcol");
        assert_eq!(c.name, "Westcol");
        assert!(c.verified);
        // followers_count is a string in this recording.
        assert!(c.followers > 5_000_000);
        assert!(c.avatar.as_deref().unwrap().starts_with("https://files.kick.com/"));
        assert!(c.banner.as_deref().unwrap().starts_with("https://files.kick.com/"));
        assert_eq!(c.following, None);
        // The web chat settings win over the stale v2 chatroom (which says subscribers_mode: true).
        assert_eq!(c.chat_modes, ChatModes { slow: None, followers_only: None, subscribers_only: false, emotes_only: false });
        let live = c.live.unwrap();
        assert_eq!(live.started_at, "2026-12-17T18:47:46.000Z");
        assert_eq!(live.language.as_deref(), Some("es"));
        assert_eq!(live.thumbnail.as_deref(), Some("https://web.kick.com/api/v1/channels/669746/thumbnail.jpeg?height=720"));
        let category = live.category.unwrap();
        assert_eq!((category.id, category.slug.as_str()), (261, "special-events"));
        assert!(category.thumbnail.is_some());
        // The fixture is stripped of the signed playlist.
        assert_eq!(live.playback_url, None);
    }

    #[test]
    fn chat_modes_v2_and_web() {
        let v2 = json!({"slow_mode": true, "message_interval": 5, "followers_mode": true, "following_min_duration": 10, "subscribers_mode": false, "emotes_mode": true});
        assert_eq!(map_chat_modes_v2(&v2), ChatModes { slow: Some(5), followers_only: Some(10), subscribers_only: false, emotes_only: true });
        let web = json!({"slow_mode": {"enabled": true, "duration_seconds": 3}, "followers_only_mode": {"enabled": true, "duration_seconds": 360}, "subscribers_only_mode": {"enabled": true}, "emotes_only_mode": {"enabled": false}});
        assert_eq!(map_chat_settings(&web), ChatModes { slow: Some(3), followers_only: Some(6), subscribers_only: true, emotes_only: false });
    }

    #[test]
    fn videos_from_recording() {
        let vods = map_videos(&fixture("videos_web"), &fixture("videos_v2"));
        assert!(!vods.is_empty());
        assert!(vods.iter().all(|v| v.thumbnail.is_some() && v.category.is_some()));
        assert!(vods.iter().all(|v| v.category.as_ref().unwrap().thumbnail.is_some()));
        assert!(vods.windows(2).all(|w| w[0].started_at >= w[1].started_at));
        let vod = &vods[0];
        assert_eq!(vod.id.len(), 36);
        assert!(vod.duration_ms > 60_000);
        assert!(vod.thumbnail.as_deref().unwrap().contains(&format!("/api/v1/videos/{}/thumbnails/", vod.id)));
        assert!(vods.iter().any(|v| v.views > 0));
    }

    #[test]
    fn vod_source_from_recording() {
        let source = map_vod_source(at(&fixture("video_web"), "/data")).unwrap();
        assert_eq!(source.id, "01a2819f-75e8-7a5f-aa76-bbb6d787dd5f");
        assert!(source.playback_url.ends_with("master.m3u8"));
        assert_eq!(source.duration_ms, 29_594_000);
        assert_eq!(map_vod_source(&json!({"id": "x", "recording_url": ""})).unwrap_err().kind, ErrorKind::NotFound);
    }

    #[test]
    fn clips_from_recording() {
        let v = fixture("clips");
        let clips: Vec<Clip> = at(&v, "/clips").as_array().unwrap().iter().filter_map(map_clip).collect();
        assert_eq!(clips.len(), at(&v, "/clips").as_array().unwrap().len());
        let clip = &clips[0];
        assert!(clip.id.starts_with("clip_"));
        assert_eq!(clip.channel_slug, "xqc");
        assert!(clip.views > 0 && clip.duration_s > 0);
        assert!(clip.thumbnail.as_deref().unwrap().starts_with("https://clips.kick.com/"));
        let source = map_clip_source(at(&fixture("clip"), "/clip")).unwrap();
        assert!(source.video_url.ends_with(".m3u8"));
    }

    #[test]
    fn emotes_from_recording() {
        let sets = map_emotes(&fixture("emotes"), "westcol");
        let names: Vec<&str> = sets.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["Westcol", "Global", "Emojis"]);
        assert_eq!(sets[0].owner.as_deref(), Some("westcol"));
        assert_eq!(sets[1].owner, None);
        assert!(sets.iter().all(|s| !s.emotes.is_empty()));
        assert_eq!(sets[0].emotes[0].src, format!("https://files.kick.com/emotes/{}/fullsize", sets[0].emotes[0].id));
    }

    #[test]
    fn send_bodies() {
        assert_eq!(send_body("hi", None, "1")["type"], "message");
        let reply = ReplyTarget { id: "m1".into(), content: "yo".into(), user_id: 7, username: "Bob".into() };
        let body = send_body("hi", Some(&reply), "1");
        assert_eq!(body["type"], "reply");
        assert_eq!(body["metadata"]["original_sender"]["username"], "Bob");
        assert_eq!(body["metadata"]["original_message"]["id"], "m1");
    }

    #[test]
    fn segments_are_checked() {
        assert!(check_segment("slug", "xqc").is_ok());
        assert!(check_segment("slug", "a/../b").is_err());
        assert!(check_segment("slug", "").is_err());
    }
}

//! A channel and what hangs off it: VODs, clips, emotes.

use std::collections::HashMap;

use reqwest::Method;
use serde_json::Value;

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
        let channel = self.http.get(&channel_url, &[], bearer.as_deref()).await?;
        let id = u64_at(&channel, "/id").ok_or_else(|| ApiError::internal("channel without id"))?;
        // web.kick.com's chat settings are what kick.com's chat obeys; the v2 chatroom's copy goes stale.
        let settings_url = format!("{WEB}/api/v1/channels/{id}/chat/settings");
        let (settings, following) = tokio::join!(self.http.get(&settings_url, &[], bearer.as_deref()), async {
            let token = bearer.as_deref()?;
            let url = format!("{WEB}/api/v1/channels/{id}/me/follower");
            let me = self.http.get(&url, &[], Some(token)).await.ok()?;
            following_of(&me)
        });
        map_channel(&channel, settings.ok().as_ref().map(|s| at(s, "/data")), following)
    }

    /// Only the live stream's address, for a preview: one light request, or two, instead of `channel_get`'s three.
    pub async fn live_playback(&self, slug: &str) -> Result<String> {
        let slug = check_segment("slug", slug)?;
        let url = format!("{KICK}/api/v2/channels/{slug}");
        match self.http.get_now(&format!("{url}/playback-url")).await {
            Ok(answer) => map_playback(at(&answer, "/data")),
            // Kick's firewall closes single addresses for minutes; the channel's own still answers then.
            Err(_) => {
                let channel = self.http.get_now(&url).await?;
                if at(&channel, "/livestream").is_null() {
                    return Err(ApiError::not_found("the channel is offline"));
                }
                map_playback(at(&channel, "/playback_url"))
            }
        }
    }

    /// The About panels in the streamer's order, and the sub gift leaderboards.
    /// A missing leaderboard is not worth failing the panels for.
    pub async fn channel_about(&self, slug: &str) -> Result<ChannelAbout> {
        let slug = check_segment("slug", slug)?;
        let (links_url, boards_url) =
            (format!("{KICK}/api/v2/channels/{slug}/links"), format!("{KICK}/api/v2/channels/{slug}/leaderboards"));
        let (links, boards) = tokio::join!(self.http.get(&links_url, &[], None), self.http.get(&boards_url, &[], None));
        Ok(ChannelAbout { panels: map_panels(&links?), gifters: boards.map(|b| map_gifters(&b)).unwrap_or_default() })
    }

    /// Finished broadcasts, newest first.
    pub async fn channel_videos(&self, slug: &str) -> Result<Vec<Vod>> {
        let (web, list) = self.video_lists(slug).await?;
        Ok(map_videos(&web, &list))
    }

    /// The finished broadcast a kick.com address names, by either of its ids.
    pub async fn vod_get(&self, slug: &str, id: &str) -> Result<Vod> {
        let id = check_segment("video id", id)?;
        let (web, list) = self.video_lists(slug).await?;
        find_video(&web, &list, id).ok_or_else(|| ApiError::not_found("video not found"))
    }

    /// web.kick.com's list has the ids `vod_source` takes (older VODs have another uuid in v2)
    /// and each VOD's own thumbnail; v2 adds the view counts and category images.
    async fn video_lists(&self, slug: &str) -> Result<(Value, Value)> {
        let slug = check_segment("slug", slug)?;
        let list = self.http.get(&format!("{KICK}/api/v2/channels/{slug}/videos"), &[], None).await?;
        let Some(channel_id) = list.as_array().and_then(|items| items.iter().find_map(|v| u64_at(v, "/channel_id"))) else {
            return Ok((Value::Null, list));
        };
        let web = self.http.get(&format!("{WEB}/api/v1/channels/{channel_id}/videos"), &[], None).await?;
        Ok((web, list))
    }

    /// The running broadcast's recording so far. Not found when the streamer keeps none.
    pub async fn live_recording(&self, channel_id: u64) -> Result<Vod> {
        let web = self.http.get(&format!("{WEB}/api/v1/channels/{channel_id}/videos"), &[], None).await?;
        let mut vod = map_videos_where(&web, &Value::Null, true).into_iter().next().ok_or_else(|| ApiError::not_found("no recording yet"))?;
        // Kick reports no length until the broadcast is over.
        if let Some(started) = parse_time(&vod.started_at) {
            vod.duration_ms = (chrono::Utc::now() - started).num_milliseconds().max(0) as u64;
        }
        Ok(vod)
    }

    /// A finished broadcast's recording.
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

    pub async fn clip_get(&self, id: &str) -> Result<Clip> {
        let id = check_segment("clip id", id)?;
        let v = self.http.get(&format!("{KICK}/api/v2/clips/{id}"), &[], None).await?;
        map_clip(at(&v, "/clip")).ok_or_else(|| ApiError::not_found("clip not found"))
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

    pub async fn channel_id(&self, slug: &str) -> Result<u64> {
        let slug = check_segment("slug", slug)?;
        let channel = self.http.get(&format!("{KICK}/api/v2/channels/{slug}"), &[], None).await?;
        u64_at(&channel, "/id").ok_or_else(|| ApiError::internal("channel without id"))
    }

    /// Whether the signed-in viewer follows the channel; `None` when Kick doesn't say.
    pub async fn follow_state(&self, id: u64) -> Result<Option<bool>> {
        let token = self.require_session()?;
        let me = self.http.get(&format!("{WEB}/api/v1/channels/{id}/me/follower"), &[], Some(&token)).await?;
        Ok(following_of(&me))
    }

    /// Follows or unfollows a channel with the signed-in session.
    pub async fn follow_set(&self, slug: &str, follow: bool) -> Result<()> {
        let slug = check_segment("slug", slug)?;
        let token = self.require_session()?;
        let method = if follow { Method::POST } else { Method::DELETE };
        let url = format!("{KICK}/api/v2/channels/{slug}/follow");
        let answer = self.http.follow(method, &url, &token).await?;
        follow_result(&answer, follow)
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

fn following_of(me: &Value) -> Option<bool> {
    me.pointer("/data/is_follower")?.as_bool()
}

fn follow_result(answer: &Value, wanted: bool) -> Result<()> {
    if answer.pointer("/success") == Some(&Value::Bool(false))
        || answer.pointer("/status/error") == Some(&Value::Bool(true))
        || !matches!(at(answer, "/error"), Value::Null | Value::Bool(false))
        || following_of(answer).is_some_and(|actual| actual != wanted)
    {
        return Err(ApiError::new(ErrorKind::Blocked, "Kick declined the follow change"));
    }
    Ok(())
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

/// Only Kick-hosted images, never arbitrary URLs supplied by a chat event.
pub(crate) fn badge_image(v: &Value) -> Option<String> {
    image_of(v).filter(|src| {
        src.starts_with("https://files.kick.com/")
            || src.starts_with("https://ext.cdn.kick.com/")
            || src.starts_with("https://static.kick.com/")
    })
}

fn subscriber_badges(v: &Value) -> Vec<SubscriberBadge> {
    let mut tiers: Vec<_> = at(v, "/subscriber_badges")
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|b| {
            Some(SubscriberBadge {
                months: u64_at(b, "/months")?,
                src: badge_image(at(b, "/badge_image"))?,
            })
        })
        .collect();
    tiers.sort_unstable_by_key(|b| std::cmp::Reverse(b.months));
    tiers
}

/// Trailing spaces per line and runs of blank lines are noise in Kick's free-text fields.
fn tidy_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut blank = 0;
    for line in s.trim().lines().map(str::trim_end) {
        if line.is_empty() {
            blank += 1;
            if blank > 1 {
                continue;
            }
        } else {
            blank = 0;
        }
        if !out.is_empty() {
            out.push('\n');
        }
        out.push_str(line);
    }
    out
}

/// An absolute `http(s)` URL without credentials, or `None`.
fn web_link(raw: &str) -> Option<String> {
    let raw = raw.trim();
    let rest = raw.strip_prefix("https://").or_else(|| raw.strip_prefix("http://"))?;
    let host = rest.split(['/', '?', '#']).next()?;
    (!host.is_empty() && !host.contains('@') && !raw.contains(char::is_whitespace)).then(|| raw.to_owned())
}

/// Kick stores bare handles (`haxiays`, `@Haxi35`) and sometimes whole URLs in the profile.
fn socials_of(user: &Value) -> Vec<Social> {
    const PLATFORMS: [(&str, &str, &str); 6] = [
        ("instagram", "instagram", "https://www.instagram.com/"),
        ("twitter", "x", "https://x.com/"),
        ("youtube", "youtube", "https://www.youtube.com/@"),
        ("tiktok", "tiktok", "https://www.tiktok.com/@"),
        ("discord", "discord", "https://discord.gg/"),
        ("facebook", "facebook", "https://www.facebook.com/"),
    ];
    PLATFORMS
        .iter()
        .filter_map(|(field, platform, base)| {
            let raw = str_at(user, &format!("/{field}"))?;
            if raw.contains("://") {
                let url = web_link(&raw)?;
                let handle = url.trim_end_matches('/').rsplit('/').next().unwrap_or_default().trim_start_matches('@').to_owned();
                return Some(Social { platform: (*platform).into(), handle, url });
            }
            let handle = raw.trim_start_matches('@');
            let ok = !handle.is_empty() && handle.len() <= 100 && handle.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b));
            ok.then(|| Social { platform: (*platform).into(), handle: handle.into(), url: format!("{base}{handle}") })
        })
        .collect()
}

pub(crate) fn map_gifters(v: &Value) -> Vec<GiftBoard> {
    [("week", "gifts_week"), ("month", "gifts_month"), ("all", "gifts")]
        .into_iter()
        .filter(|(_, key)| at(v, &format!("/{key}_enabled")).is_null() || bool_at(v, &format!("/{key}_enabled")))
        .filter_map(|(period, key)| {
            let mut entries: Vec<Gifter> = at(v, &format!("/{key}"))
                .as_array()?
                .iter()
                .filter_map(|g| Some(Gifter { username: str_at(g, "/username")?, quantity: u64_at(g, "/quantity").filter(|q| *q > 0)? }))
                .collect();
            entries.sort_by_key(|g| std::cmp::Reverse(g.quantity));
            entries.truncate(10);
            (!entries.is_empty()).then(|| GiftBoard { period: period.into(), entries })
        })
        .collect()
}

pub(crate) fn map_panels(v: &Value) -> Vec<ChannelPanel> {
    let mut panels: Vec<(u64, ChannelPanel)> = v
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|p| {
            let panel = ChannelPanel {
                id: u64_at(p, "/id")?,
                title: str_at(p, "/title").unwrap_or_default(),
                description: str_at(p, "/description").map(|d| tidy_text(&d)).unwrap_or_default(),
                link: str_at(p, "/link").and_then(|l| web_link(&l)),
                image: image_at(p, "/image"),
            };
            let empty = panel.title.is_empty() && panel.description.is_empty() && panel.link.is_none() && panel.image.is_none();
            (!empty).then(|| (u64_at(p, "/order").unwrap_or(u64::MAX), panel))
        })
        .collect();
    panels.sort_by_key(|(order, p)| (*order, p.id));
    panels.into_iter().map(|(_, p)| p).collect()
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
        bio: str_at(v, "/user/bio").map(|b| tidy_text(&b)).unwrap_or_default(),
        socials: socials_of(at(v, "/user")),
        affiliate: bool_at(v, "/is_affiliate"),
        recent_categories: at(v, "/recent_categories").as_array().into_iter().flatten().filter_map(category_ref_of).take(6).collect(),
        avatar: image_at(v, "/user/profile_pic").or_else(|| image_at(v, "/user/profilepic")),
        banner: image_at(v, "/banner_image").or_else(|| image_at(v, "/offline_banner_image")),
        chatroom_id,
        chat_modes,
        subscriber_badges: subscriber_badges(v),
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
    map_videos_where(web, v2, false)
}

fn find_video(web: &Value, v2: &Value, id: &str) -> Option<Vod> {
    let started = || {
        let v = v2.as_array()?.iter().find(|v| str_at(v, "/video/uuid").as_deref() == Some(id))?;
        str_at(v, "/start_time").or_else(|| str_at(v, "/created_at")).and_then(|s| parse_time(&s)).map(|t| t.timestamp())
    };
    let mut vods = map_videos(web, v2);
    let index = vods.iter().position(|vod| vod.id == id).or_else(|| {
        let started = started()?;
        vods.iter().position(|vod| parse_time(&vod.started_at).is_some_and(|t| t.timestamp() == started))
    })?;
    Some(vods.swap_remove(index))
}

fn map_videos_where(web: &Value, v2: &Value, live: bool) -> Vec<Vod> {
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
        .filter(|v| bool_at(v, "/is_live") == live)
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

/// Kick answers with a bare `?token=…` when there is no stream to play.
fn map_playback(url: &Value) -> Result<String> {
    url.as_str().filter(|url| url.starts_with("https://")).map(str::to_owned).ok_or_else(|| ApiError::not_found("no live stream"))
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn playback_needs_a_whole_address() {
        let url = "https://x.playback.live-video.net/a.m3u8?token=t";
        assert_eq!(map_playback(&json!(url)).unwrap(), url);
        for empty in [json!("?token=t"), json!(null), json!({})] {
            assert_eq!(map_playback(&empty).unwrap_err().kind, crate::ErrorKind::NotFound);
        }
    }

    #[test]
    fn follow_status_distinguishes_unknown_from_not_following() {
        for state in [true, false] {
            let answer = json!({"data":{"is_follower":state}});
            assert_eq!(following_of(&answer), Some(state));
            assert!(follow_result(&answer, state).is_ok());
            assert!(follow_result(&answer, !state).is_err());
        }
        assert_eq!(following_of(&json!({"data":{}})), None);
        assert!(follow_result(&Value::Null, false).is_ok());
        assert!(follow_result(&json!({"status":{"error":true}}), true).is_err());
        assert!(follow_result(&json!({"success":false}), false).is_err());
    }

    #[test]
    fn about_fields_are_cleaned_and_unsafe_links_dropped() {
        assert_eq!(tidy_text("Emre 26, komik    \n\n\n\nİletişim : a@b.com  "), "Emre 26, komik\n\nİletişim : a@b.com");
        let user = json!({"instagram":"haxiays","twitter":"","youtube":"@Haxi35","tiktok":"bad handle","discord":"https://discord.gg/abc","facebook":"javascript://x"});
        let s = socials_of(&user);
        let got: Vec<_> = s.iter().map(|s| (s.platform.as_str(), s.handle.as_str(), s.url.as_str())).collect();
        assert_eq!(got, [
            ("instagram", "haxiays", "https://www.instagram.com/haxiays"),
            ("youtube", "Haxi35", "https://www.youtube.com/@Haxi35"),
            ("discord", "abc", "https://discord.gg/abc"),
        ]);
        let panels = map_panels(&json!([
            {"id":2,"order":2,"title":"","description":"","link":"https://discord.gg/x","image":{"url":"https://files.kick.com/a.webp"}},
            {"id":1,"order":1,"title":"Bağış","description":"Destek  \n","link":"https://user:pw@evil.com","image":null},
            {"id":3,"order":3,"title":"","description":"","link":"","image":null},
        ]));
        assert_eq!(panels.iter().map(|p| p.id).collect::<Vec<_>>(), [1, 2]);
        assert_eq!(panels[0].description, "Destek");
        assert_eq!(panels[0].link, None);
        assert_eq!(panels[1].image.as_deref(), Some("https://files.kick.com/a.webp"));

        let boards = map_gifters(&json!({
            "gifts":[{"username":"b","quantity":3},{"username":"a","quantity":581},{"username":"z","quantity":0}],
            "gifts_enabled":true,
            "gifts_month":[{"username":"m","quantity":1}],"gifts_month_enabled":false,
            "gifts_week":[],"gifts_week_enabled":true
        }));
        assert_eq!(boards.len(), 1);
        assert_eq!(boards[0].period, "all");
        assert_eq!(boards[0].entries.iter().map(|g| g.username.as_str()).collect::<Vec<_>>(), ["a", "b"]);
    }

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
    fn subscriber_tiers_ignore_missing_or_untrusted_images() {
        let tiers = subscriber_badges(&serde_json::json!({"subscriber_badges": [
            {"months": "1", "badge_image": {"src": "https://files.kick.com/first.png"}},
            {"months": 2, "badge_image": null},
            {"months": 3, "badge_image": {"src": "https://files.kick.com.example.org/wrong.png"}},
            {"months": 6, "badge_image": {"src": "https://files.kick.com/six.png"}}
        ]}));
        assert_eq!(tiers.iter().map(|b| b.months).collect::<Vec<_>>(), [6, 1]);
    }

    #[test]
    fn channel_from_recording() {
        let v = fixture("channel_v2");
        let settings = fixture("chat_settings");
        let c = map_channel(&v, Some(at(&settings, "/data")), None).unwrap();
        assert_eq!((c.id, c.user_id, c.chatroom_id), (669746, 690420, 669512));
        assert_eq!(c.slug, "westcol");
        assert_eq!(c.name, "Westcol");
        assert_eq!(c.subscriber_badges[0].months, 18);
        assert_eq!(
            c.subscriber_badges.iter().find(|b| b.months <= 8).unwrap().src,
            "https://files.kick.com/channel_subscriber_badges/211481/conversion/original-fullsize.png"
        );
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
    fn the_running_broadcast_is_kept_apart_from_finished_ones() {
        let web = json!({"data": [
            {"id": "now", "title": "Live", "is_live": true, "duration": 0, "start_time": "2026-12-22T14:46:58Z"},
            {"id": "old", "title": "Done", "is_live": false, "duration": 60, "start_time": "2026-12-21T14:46:58Z"}]});
        let ids = |live| map_videos_where(&web, &Value::Null, live).into_iter().map(|v| v.id).collect::<Vec<_>>();
        assert_eq!((ids(true), ids(false)), (vec!["now".to_owned()], vec!["old".to_owned()]));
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
    fn a_video_is_found_by_either_id() {
        let (web, v2) = (fixture("videos_web"), fixture("videos_v2"));
        let found = |id: &str| find_video(&web, &v2, id).map(|vod| vod.id);
        let recent = "01a2819f-75e8-7a5f-aa76-bbb6d787dd5f";
        assert_eq!(found(recent).as_deref(), Some(recent));
        // An older broadcast: its address may carry v2's id, the player needs web's.
        let old = "01a25d3b-8ed0-7caf-8dd1-42e5aed02af5";
        assert_eq!(found("9b9cfccc-10b4-4420-9e86-4250702e6f4c").as_deref(), Some(old));
        assert_eq!(found(old).as_deref(), Some(old));
        assert_eq!(found("unknown"), None);
        assert!(find_video(&Value::Null, &Value::Null, recent).is_none());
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
        let one = map_clip(at(&fixture("clip"), "/clip")).unwrap();
        assert!(one.channel_slug == "xqc" && !one.creator.is_empty());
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
    fn segments_are_checked() {
        assert!(check_segment("slug", "xqc").is_ok());
        assert!(check_segment("slug", "a/../b").is_err());
        assert!(check_segment("slug", "").is_err());
    }
}

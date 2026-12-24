//! What a channel's owner and moderators do from Kick's dashboard: the stream's title and category,
//! channel-point requests, the subscriber count and ad breaks. The same resources as dashboard.kick.com,
//! so the ordinary session is enough; Kick checks the role.

use reqwest::Method;
use serde_json::{Map, Value, json};

use crate::channel::check_segment;
use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::http::{Http, KICK, WEB};
use crate::parse::{at, bool_at, category_ref_of, str_at, time_at, u64_at};
use crate::types::{AdStatus, Redemption, RedemptionList, StreamInfo};

const MAX_TITLE: usize = 140;
/// Kick lists 25 requests a page; a hundred is more than anyone works through at once.
const REDEMPTION_PAGES: usize = 4;
const MAX_DECIDED: usize = 100;
/// Seconds; the lengths Kick's own ad button offers.
const AD_LENGTHS: [u64; 2] = [7, 15];

fn map_stream_info(v: &Value) -> Option<StreamInfo> {
    let v = if at(v, "/data").is_object() { at(v, "/data") } else { v };
    v.get("stream_title")?;
    Some(StreamInfo {
        title: str_at(v, "/stream_title").unwrap_or_default(),
        category: category_ref_of(at(v, "/category")),
        language: str_at(v, "/language"),
        mature: bool_at(v, "/is_mature"),
    })
}

/// Only what changes, so nothing set elsewhere is written back.
fn stream_change(title: Option<&str>, category_id: Option<u64>, mature: Option<bool>) -> Result<Value> {
    let mut body = Map::new();
    if let Some(title) = title.map(str::trim) {
        if title.is_empty() || title.chars().count() > MAX_TITLE || title.contains(char::is_control) {
            return Err(ApiError::invalid("invalid stream title"));
        }
        body.insert("stream_title".into(), title.into());
    }
    if let Some(id) = category_id {
        body.insert("category_id".into(), id.into());
    }
    if let Some(mature) = mature {
        body.insert("is_mature".into(), mature.into());
    }
    if body.is_empty() {
        return Err(ApiError::invalid("nothing to change"));
    }
    Ok(Value::Object(body))
}

fn map_redemptions(v: &Value) -> Vec<Redemption> {
    at(v, "/data/redemptions")
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| {
            Some(Redemption {
                id: str_at(r, "/id")?,
                reward: str_at(r, "/reward_title")?,
                username: str_at(r, "/username")?,
                color: str_at(r, "/username_color"),
                text: str_at(r, "/user_input"),
                at: time_at(r, "/created_at")?,
            })
        })
        .collect()
}

fn map_ads(v: &Value) -> Result<AdStatus> {
    let data = at(v, "/data");
    Ok(AdStatus {
        opted_in: data.get("opted_in").and_then(Value::as_bool).ok_or_else(|| ApiError::internal("unexpected ad status"))?,
        blocked: bool_at(data, "/ads_blocked"),
        remaining: u64_at(data, "/remaining_ad_breaks").unwrap_or(0),
        max: u64_at(data, "/limits/max").unwrap_or(0),
        period_seconds: u64_at(data, "/limits/period_seconds").unwrap_or(0),
    })
}

impl Kick {
    /// Title and category, also while the channel is offline.
    pub async fn stream_info(&self, slug: &str) -> Result<StreamInfo> {
        let token = self.require_session()?;
        let answer = self.http.get(&stream_url(slug)?, &[], Some(&token)).await?;
        map_stream_info(&answer).ok_or_else(|| ApiError::internal("unexpected stream info"))
    }

    /// Changes only the given parts and returns what Kick then reports.
    pub async fn set_stream_info(&self, slug: &str, title: Option<&str>, category_id: Option<u64>, mature: Option<bool>) -> Result<StreamInfo> {
        let url = stream_url(slug)?;
        let body = stream_change(title, category_id, mature)?;
        let token = self.require_session()?;
        let answer = self.http.run_request(Http::single_attempt(Method::PATCH, &url)?.json(&body), Some(&token)).await?;
        let now = match map_stream_info(&answer) {
            Some(now) => now,
            None => self.stream_info(slug).await?,
        };
        let kept = title.is_none_or(|t| now.title == t.trim())
            && category_id.is_none_or(|id| now.category.as_ref().is_some_and(|c| c.id == id))
            && mature.is_none_or(|m| now.mature == m);
        if !kept {
            return Err(ApiError::internal("Kick did not confirm the stream info"));
        }
        Ok(now)
    }

    /// Channel-point requests waiting for a decision, oldest first.
    pub async fn redemptions(&self, slug: &str) -> Result<RedemptionList> {
        let url = format!("{KICK}/api/v2/channels/{}/redemptions", check_segment("slug", slug)?);
        let token = self.require_session()?;
        let mut items: Vec<Redemption> = Vec::new();
        let mut next = None;
        for _ in 0..REDEMPTION_PAGES {
            let query: Vec<_> = next.take().map(|t| ("next_page_token", t)).into_iter().collect();
            let page = self.http.get(&url, &query, Some(&token)).await?;
            items.extend(map_redemptions(&page));
            next = str_at(&page, "/data/next_page_token");
            if next.is_none() {
                break;
            }
        }
        items.sort_by(|a, b| a.at.cmp(&b.at).then_with(|| a.id.cmp(&b.id)));
        items.dedup_by(|a, b| a.id == b.id);
        Ok(RedemptionList { items, more: next.is_some() })
    }

    /// Accepts the requests, or rejects them, which gives the points back. Never replayed.
    /// Returns the ids Kick could not settle.
    pub async fn decide_redemptions(&self, slug: &str, ids: &[String], accept: bool) -> Result<Vec<String>> {
        let slug = check_segment("slug", slug)?;
        if ids.is_empty() || ids.len() > MAX_DECIDED {
            return Err(ApiError::invalid("1 to 100 requests at a time"));
        }
        for id in ids {
            check_segment("request", id)?;
        }
        let token = self.require_session()?;
        let url = format!("{KICK}/api/v2/channels/{slug}/redemptions/{}", if accept { "accept" } else { "reject" });
        let request = Http::single_attempt(Method::POST, &url)?.json(&json!({ "redemption_ids": ids }));
        let answer = self.http.run_request(request, Some(&token)).await?;
        Ok(crate::parse::strings_of(at(&answer, "/data/failed_redemption_ids")))
    }

    /// Active subscriptions; Kick tells only the channel's owner.
    pub async fn subscriber_count(&self, slug: &str) -> Result<u64> {
        let url = format!("{KICK}/api/v2/channels/{}/subscribers/last", check_segment("slug", slug)?);
        let token = self.require_session()?;
        let v = self.http.get(&url, &[], Some(&token)).await?;
        u64_at(&v, "/active_subs").ok_or_else(|| ApiError::internal("missing subscriber count"))
    }

    /// Ad breaks on the signed-in user's own channel; Kick has no such resource for other channels.
    pub async fn ad_status(&self) -> Result<AdStatus> {
        let token = self.require_session()?;
        map_ads(&self.http.get(&format!("{WEB}/api/v1/ads/ad-break-status"), &[], Some(&token)).await?)
    }

    /// Starts an ad break for `slug`'s viewers. Kick always takes the signed-in user's own channel, so any
    /// other one is refused here. `id` is a UUID naming this one press of the button. Never replayed.
    pub async fn ad_break(&self, slug: &str, id: &str, seconds: u64) -> Result<()> {
        let id = check_segment("ad break", id)?;
        if !AD_LENGTHS.contains(&seconds) {
            return Err(ApiError::invalid("invalid ad length"));
        }
        if !self.me().await?.slug.eq_ignore_ascii_case(slug.trim()) {
            return Err(ApiError::new(ErrorKind::Blocked, "ads run only on your own channel"));
        }
        let token = self.require_session()?;
        let request = Http::single_attempt(Method::POST, &format!("{WEB}/api/v1/ads/ad-break"))?;
        self.http.run_request(request.json(&json!({ "id": id, "break_duration_seconds": seconds })), Some(&token)).await?;
        Ok(())
    }
}

fn stream_url(slug: &str) -> Result<String> {
    Ok(format!("{KICK}/api/v2/channels/{}/stream-info", check_segment("slug", slug)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stream_changes_carry_only_what_changed() {
        assert_eq!(stream_change(Some("  Yayın  "), None, None).unwrap(), json!({"stream_title": "Yayın"}));
        assert_eq!(stream_change(None, Some(15), Some(false)).unwrap(), json!({"category_id": 15, "is_mature": false}));
        assert!(stream_change(Some(&"ş".repeat(140)), None, None).is_ok());
        for bad in ["", "   ", "a\nb", &"ş".repeat(141)] {
            assert!(stream_change(Some(bad), None, None).is_err(), "{bad:?}");
        }
        assert!(stream_change(None, None, None).is_err());
    }

    #[test]
    fn an_answer_without_a_title_field_is_not_stream_info() {
        let info = json!({"category": {"id": 15, "name": "Just Chatting", "slug": "just-chatting"}, "is_mature": false,
            "language": "Turkish", "stream_title": "", "tags": []});
        let read = map_stream_info(&info).unwrap();
        assert_eq!((read.title.as_str(), read.category.unwrap().id), ("", 15));
        assert!(map_stream_info(&json!({"data": info})).is_some());
        assert!(map_stream_info(&Value::Null).is_none());
        assert!(map_stream_info(&json!({"message": "OK"})).is_none());
    }

    #[test]
    fn requests_keep_the_viewers_words_and_skip_broken_rows() {
        let list = map_redemptions(&json!({"data": {"next_page_token": "", "redemptions": [
            {"id": "01A", "reward_id": "r", "reward_title": "Song", "user_id": 1, "username": "Ada", "username_color": "#FF2C56",
             "user_input": "Bach", "created_at": "2026-12-25T10:00:00Z"},
            {"id": "01B", "reward_title": "Hydrate", "username": "Bob", "user_input": "", "created_at": "2026-12-25T10:01:00Z"},
            {"id": "01C"}]}}));
        assert_eq!(list.len(), 2);
        assert_eq!((list[0].text.as_deref(), list[1].text.as_deref()), (Some("Bach"), None));
    }

    #[test]
    fn ad_status_needs_kicks_own_word_on_opting_in() {
        let ads = map_ads(&json!({"data": {"opted_in": true, "ads_blocked": false, "remaining_ad_breaks": 2,
            "limits": {"max": 3, "period_seconds": 3600}}})).unwrap();
        assert_eq!((ads.opted_in, ads.remaining, ads.max), (true, 2, 3));
        assert!(map_ads(&json!({"message": "OK"})).is_err());
    }
}

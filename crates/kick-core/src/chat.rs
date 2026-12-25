//! Chat messages: history, sending, and the message shape shared with the realtime feed.

use reqwest::Method;
use serde_json::Value;

use crate::channel::{badge_image, check_segment};
use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::http::{KICK, WEB};
use crate::parse::*;
use crate::types::*;

/// Kick's own limit for one chat message.
const MAX_MESSAGE_CHARS: usize = 500;

impl Kick {
    /// Recent messages (oldest first) and the chat's current pin.
    pub async fn chat_history(&self, channel_id: u64) -> Result<ChatHistory> {
        let bearer = self.session();
        let v = self.http.get(&format!("{KICK}/api/v2/channels/{channel_id}/messages"), &[], bearer.as_deref()).await?;
        Ok(map_history(at(&v, "/data")))
    }

    /// Kick's replay API pages by five seconds of UTC time, including silent intervals.
    /// Without start_time the same endpoint returns *live* history.
    pub async fn vod_chat(&self, channel_id: u64, start_ms: i64) -> Result<Vec<ChatMessage>> {
        let start = chrono::DateTime::from_timestamp_millis(start_ms)
            .filter(|t| t.timestamp() > 0 && *t <= chrono::Utc::now())
            .ok_or_else(|| ApiError::invalid("invalid replay time"))?;
        let bearer = self.session();
        let v = self.http.get(
            &format!("{WEB}/api/v1/chat/{channel_id}/history"),
            &[("start_time", iso(start))],
            bearer.as_deref(),
        ).await?;
        map_vod_chat(&v, start)
    }

    /// `client_ref` (a UUID) comes back with the message, or with Kick's word that it was withheld.
    pub async fn chat_send(&self, channel_id: u64, content: &str, client_ref: &str, reply_to: Option<&str>) -> Result<()> {
        let (url, body) = send_request(channel_id, content, client_ref, reply_to)?;
        let token = self.require_session()?;
        // Never retry an ambiguous POST: the first copy may already be in chat.
        let v = self.http.send(Method::POST, &url, Some(&body), Some(&token)).await?;
        send_result(&v)
    }
}

fn send_request(channel_id: u64, content: &str, client_ref: &str, reply_to: Option<&str>) -> Result<(String, Value)> {
    let content = content.trim();
    if content.is_empty() {
        return Err(ApiError::invalid("empty message"));
    }
    if content.chars().count() > MAX_MESSAGE_CHARS {
        return Err(ApiError::invalid(format!("messages are limited to {MAX_MESSAGE_CHARS} characters")));
    }
    let client_ref = uuid::Uuid::parse_str(client_ref).map_err(|_| ApiError::invalid("invalid message reference"))?;
    let mut url = format!("{WEB}/api/v1/channels/{channel_id}/chat/messages");
    if let Some(id) = reply_to {
        let id = check_segment("message id", id)?;
        url.push_str(&format!("/{id}/reply"));
    }
    Ok((url, serde_json::json!({
        "client_ref": client_ref.to_string(),
        "content": content,
    })))
}

fn send_result(v: &Value) -> Result<()> {
    if bool_at(v, "/status/error") || bool_at(v, "/error")
        || v.get("error").is_some_and(|e| e.is_string() || e.is_object())
        || v.pointer("/data/is_sent") == Some(&Value::Bool(false))
        || v.get("success") == Some(&Value::Bool(false))
    {
        let message = str_at(v, "/status/message").or_else(|| str_at(v, "/message"))
            .or_else(|| str_at(v, "/error")).unwrap_or_else(|| "message refused".into());
        let kind = if message.to_ascii_lowercase().contains("authenticated") { ErrorKind::Unauthorized } else { ErrorKind::Invalid };
        return Err(ApiError::new(kind, message));
    }
    Ok(())
}

/// Roles and subscription counts live in `badges`; levels, events and other
/// image badges live in `badges_v2`. Their sort orders share the same scale.
fn map_badges(identity: &Value) -> Vec<Badge> {
    let mut badges: Vec<_> = ["/badges", "/badges_v2"]
        .into_iter()
        .filter_map(|path| at(identity, path).as_array())
        .flatten()
        .filter(|b| b.get("active") != Some(&Value::Bool(false)) && b.get("selected") != Some(&Value::Bool(false)))
        .filter_map(map_badge)
        .collect();
    // Keep the server's order within a group, including custom event badges.
    badges.sort_by_key(|b| b.sort_order.unwrap_or(u64::MAX));
    badges
}

/// One badge of either kind; the newer ones are known by name, the older by type.
pub(crate) fn map_badge(b: &Value) -> Option<Badge> {
    let kind = str_at(b, "/name").or_else(|| str_at(b, "/type"))?;
    let count = match kind.as_str() {
        "level" => u64_at(b, "/metadata/level"),
        "kicks_gifter" => u64_at(b, "/metadata/total_gifted_kicks"),
        _ => None,
    }
    .or_else(|| u64_at(b, "/count"));
    Some(Badge {
        text: str_at(b, "/text").unwrap_or_else(|| kind.clone()),
        kind,
        count,
        src: badge_image(at(b, "/image_url")).or_else(|| badge_image(at(b, "/badge_image"))),
        tier: str_at(b, "/metadata/tier").or_else(|| str_at(b, "/tier")),
        sort_order: u64_at(b, "/sort_order"),
    })
}

/// A chat message from the history endpoint, a `ChatMessageEvent` or a pin.
pub(crate) fn map_message(v: &Value) -> Option<ChatMessage> {
    message_at(v, time_at(v, "/created_at").unwrap_or_else(now_iso))
}

fn message_at(v: &Value, at_time: String) -> Option<ChatMessage> {
    let id = str_at(v, "/id")?;
    let sender = at(v, "/sender");
    let username = str_at(sender, "/username")?;
    let user = ChatUser {
        id: u64_at(sender, "/id").or_else(|| u64_at(v, "/user_id")).unwrap_or(0),
        slug: str_at(sender, "/slug").unwrap_or_else(|| username.to_ascii_lowercase()),
        username,
        color: str_at(sender, "/identity/color"),
    };
    let badges = map_badges(at(sender, "/identity"));
    let metadata = json_of(at(v, "/metadata"));
    let reply_to = str_at(&metadata, "/original_message/id").map(|id| ReplyTo {
        id,
        user: str_at(&metadata, "/original_sender/username").unwrap_or_default(),
        text: str_at(&metadata, "/original_message/content").unwrap_or_default(),
    });
    Some(ChatMessage {
        id,
        at: at_time,
        user,
        badges,
        reply_to,
        tokens: tokenize(at(v, "/content").as_str().unwrap_or_default()),
        client_ref: str_at(&metadata, "/message_ref"),
    })
}

fn map_vod_chat(v: &Value, start: chrono::DateTime<chrono::Utc>) -> Result<Vec<ChatMessage>> {
    let items = at(v, "/data/messages").as_array().ok_or_else(|| ApiError::internal("missing replay messages"))?;
    let end = iso(start + chrono::Duration::seconds(5));
    let start = iso(start);
    let mut messages: Vec<_> = items.iter().filter_map(|v| {
        // Never substitute receipt time or accept unrelated recent messages.
        let time = time_at(v, "/created_at")?;
        if time < start || time >= end {
            return None;
        }
        message_at(v, time)
    }).collect();
    messages.sort_by(|a, b| a.at.cmp(&b.at));
    Ok(messages)
}

pub(crate) fn map_history(data: &Value) -> ChatHistory {
    let mut messages: Vec<ChatMessage> =
        at(data, "/messages").as_array().map(|items| items.iter().filter_map(map_message).collect()).unwrap_or_default();
    // Kick sends newest first; reversing keeps same-millisecond messages in order.
    messages.reverse();
    messages.sort_by(|a, b| a.at.cmp(&b.at));
    let pinned = at(data, "/pinned_message");
    let pin = Pin {
        message: map_message(at(pinned, "/message")),
        finish_at: time_at(pinned, "/finish_at"),
    };
    ChatHistory { messages, pin: if pin.message.is_some() { pin } else { Pin { message: None, finish_at: None } } }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn vod_chat_only_returns_the_requested_window() {
        let start = parse_time("2026-01-01T03:00:00+03:00").unwrap();
        let msg = |id: &str, time: &str| json!({"id":id,"created_at":time,"sender":{"username":"abc"},"content":"hi"});
        let page = json!({"data":{"messages":[
            msg("next", "2026-01-01T00:00:05Z"),
            msg("last", "2026-01-01T00:00:04.999Z"),
            msg("first", "2026-01-01T00:00:00Z"),
            msg("invalid", ""),
            msg("old", "2025-12-31T23:59:59Z"),
            msg("recent", "2026-01-02T00:00:00Z")
        ]}});
        let messages = map_vod_chat(&page, start).unwrap();
        assert_eq!(messages.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), ["first", "last"]);
        assert!(map_vod_chat(&json!({"data":{"messages":[]}}), start).unwrap().is_empty());
        assert!(map_vod_chat(&json!({"error":"unavailable"}), start).is_err());
    }

    #[test]
    fn channel_send_and_reply() {
        const REF: &str = "2e3383f7-bab7-4661-9aaa-7cf20865c5c1";
        let (url, first) = send_request(25602397, "  merhaba [emote:1:x]  ", REF, None).unwrap();
        assert_eq!(url, "https://web.kick.com/api/v1/channels/25602397/chat/messages");
        assert_eq!(first["content"], "merhaba [emote:1:x]");
        assert_eq!(first["client_ref"], REF);
        let (reply, _) = send_request(25602397, "yanıt", REF, Some("msg-1")).unwrap();
        assert_eq!(reply, format!("{url}/msg-1/reply"));
        assert!(send_request(1, "hi", REF, Some("../path")).is_err());
        assert!(send_request(1, "hi", "not-a-uuid", None).is_err());
        assert!(send_request(1, "  ", REF, None).is_err());
        assert!(send_request(1, &"ş".repeat(501), REF, None).is_err());
        assert_eq!(send_request(1, &"ş".repeat(500), REF, None).unwrap().1["content"], "ş".repeat(500));
    }

    #[test]
    fn http_success_can_still_refuse_a_message() {
        assert_eq!(send_result(&json!({"data":{"is_sent":false}})).unwrap_err().kind, ErrorKind::Invalid);
        assert_eq!(send_result(&json!({"status":{"error":true,"message":"Not authenticated"}})).unwrap_err().kind, ErrorKind::Unauthorized);
        assert_eq!(send_result(&json!({"data":{"id":"sent"}})), Ok(()));
    }

    fn fixture(name: &str) -> Value {
        let path = format!("{}/tests/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    #[test]
    fn history_from_recording() {
        let raw = fixture("messages");
        let history = map_history(at(&raw, "/data"));
        assert_eq!(history.messages.len(), at(&raw, "/data/messages").as_array().unwrap().len());
        assert!(history.messages.windows(2).all(|w| w[0].at <= w[1].at));
        assert!(history.messages.iter().all(|m| m.at.ends_with('Z') && !m.user.username.is_empty()));
        assert!(history.messages.iter().any(|m| m.tokens.iter().any(|t| matches!(t, Token::Emote { .. }))));
        assert!(history.messages.iter().flat_map(|m| &m.badges).any(|b| {
            b.kind == "level" && b.count == Some(12)
                && b.src.as_deref() == Some("https://ext.cdn.kick.com/chat/badges/12_68faed31-5665-40e5-8f8d-0d3a42d8bf5f.png")
        }));
        let pin = history.pin.message.expect("the recording has a pin");
        assert!(pin.badges.iter().any(|b| b.kind == "moderator"));
        assert_eq!(history.pin.finish_at, None);
    }

    #[test]
    fn realtime_level_and_event_from_recording() {
        let line = include_str!("../tests/fixtures/realtime.jsonl").lines().next().unwrap();
        let push: Value = serde_json::from_str(line).unwrap();
        let message = map_message(&json_of(at(&push, "/push/pub/data/data"))).unwrap();
        assert_eq!(message.client_ref.as_deref(), Some("1797559070061"));
        let badges = &message.badges;
        assert_eq!((badges[0].kind.as_str(), badges[0].count), ("level", Some(29)));
        assert_eq!(badges[1].kind, "DEDsafioNutria");
        assert_eq!(
            badges[1].src.as_deref(),
            Some("https://ext.cdn.kick.com/chat/badges/DEDsafioNutria_01a0cbff-5134-75df-9dd4-8b073e36da21.png")
        );
    }

    #[test]
    fn mixed_badges_keep_selected_items_in_kick_order() {
        let badges = map_badges(&json!({
            "badges": [
                {"type":"subscriber", "count":"17", "sort_order":9},
                {"type":"moderator", "active":false}
            ],
            "badges_v2": [
                {"name":"level", "metadata":{"level":50}, "selected":false},
                {"name":"kicks_gifter", "metadata":{"total_gifted_kicks":"500", "tier":2}, "sort_order":4},
                {"name":"FutureEvent", "image_url":"data:image/svg+xml,untrusted", "sort_order":4}
            ]
        }));
        assert_eq!(badges.iter().map(|b| b.kind.as_str()).collect::<Vec<_>>(), ["kicks_gifter", "FutureEvent", "subscriber"]);
        assert_eq!((badges[0].count, badges[0].tier.as_deref()), (Some(500), Some("2")));
        assert_eq!(badges[1].text, "FutureEvent");
        assert!(badges[1].src.is_none());
        assert_eq!(badges[2].count, Some(17));
    }

    #[test]
    fn reply_metadata_as_string() {
        let v = json!({
            "id": "a", "content": "@bob [emote:1:x] yes", "type": "reply", "created_at": "2026-12-18T01:36:31+00:00",
            "metadata": "{\"original_message\":{\"id\":\"b\",\"content\":\"hey\"},\"original_sender\":{\"id\":2,\"username\":\"Bob\"},\"message_ref\":\"1\"}",
            "sender": {"id": 9, "username": "Al", "slug": "al", "identity": {"color": "#FF0000", "badges": [{"type": "subscriber", "text": "Subscriber", "count": 3}]}}
        });
        let m = map_message(&v).unwrap();
        assert_eq!(m.at, "2026-12-18T01:36:31.000Z");
        assert_eq!(m.reply_to, Some(ReplyTo { id: "b".into(), user: "Bob".into(), text: "hey".into() }));
        assert_eq!((m.badges[0].kind.as_str(), m.badges[0].count), ("subscriber", Some(3)));
        assert_eq!(m.user.color.as_deref(), Some("#FF0000"));
        assert_eq!(m.tokens.len(), 3);
        let json = serde_json::to_value(&m).unwrap();
        assert_eq!(json["replyTo"]["user"], "Bob");
        assert_eq!(json["badges"][0]["type"], "subscriber");
        assert_eq!(json["tokens"][1]["emote"]["src"], "https://files.kick.com/emotes/1/fullsize");
        assert_eq!(json["tokens"][0]["text"], "@bob ");
    }
}

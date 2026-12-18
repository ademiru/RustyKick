//! Chat messages: history, sending, and the message shape shared with the realtime feed.

use reqwest::Method;
use serde_json::Value;

use crate::channel::check_segment;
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

    pub async fn chat_send(&self, channel_id: u64, content: &str, reply_to: Option<&str>) -> Result<()> {
        let (url, body) = send_request(channel_id, content, reply_to)?;
        let token = self.require_session()?;
        // Never retry an ambiguous POST: the first copy may already be in chat.
        let v = self.http.send(Method::POST, &url, Some(&body), Some(&token)).await?;
        send_result(&v)
    }
}

fn send_request(channel_id: u64, content: &str, reply_to: Option<&str>) -> Result<(String, Value)> {
    let content = content.trim();
    if content.is_empty() {
        return Err(ApiError::invalid("empty message"));
    }
    if content.chars().count() > MAX_MESSAGE_CHARS {
        return Err(ApiError::invalid(format!("messages are limited to {MAX_MESSAGE_CHARS} characters")));
    }
    let mut url = format!("{WEB}/api/v1/channels/{channel_id}/chat/messages");
    if let Some(id) = reply_to {
        let id = check_segment("message id", id)?;
        url.push_str(&format!("/{id}/reply"));
    }
    Ok((url, serde_json::json!({
        "client_ref": uuid::Uuid::new_v4().to_string(),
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

/// A chat message from the history endpoint, a `ChatMessageEvent` or a pin.
pub(crate) fn map_message(v: &Value) -> Option<ChatMessage> {
    let id = str_at(v, "/id")?;
    let sender = at(v, "/sender");
    let username = str_at(sender, "/username")?;
    let user = ChatUser {
        id: u64_at(sender, "/id").or_else(|| u64_at(v, "/user_id")).unwrap_or(0),
        slug: str_at(sender, "/slug").unwrap_or_else(|| username.to_ascii_lowercase()),
        username,
        color: str_at(sender, "/identity/color"),
    };
    let badges = at(sender, "/identity/badges")
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|b| {
                    let kind = str_at(b, "/type")?;
                    Some(Badge { text: str_at(b, "/text").unwrap_or_else(|| kind.clone()), count: u64_at(b, "/count"), kind })
                })
                .collect()
        })
        .unwrap_or_default();
    let metadata = json_of(at(v, "/metadata"));
    let reply_to = str_at(&metadata, "/original_message/id").map(|id| ReplyTo {
        id,
        user: str_at(&metadata, "/original_sender/username").unwrap_or_default(),
        text: str_at(&metadata, "/original_message/content").unwrap_or_default(),
    });
    Some(ChatMessage {
        id,
        // Every recorded message has `created_at`; if Kick ever omits it, the time we received it is the truth we have.
        at: time_at(v, "/created_at").unwrap_or_else(now_iso),
        user,
        badges,
        reply_to,
        tokens: tokenize(at(v, "/content").as_str().unwrap_or_default()),
    })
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
    fn channel_send_and_reply() {
        let (url, first) = send_request(25602397, "  merhaba [emote:1:x]  ", None).unwrap();
        assert_eq!(url, "https://web.kick.com/api/v1/channels/25602397/chat/messages");
        assert_eq!(first["content"], "merhaba [emote:1:x]");
        assert_eq!(uuid::Uuid::parse_str(first["client_ref"].as_str().unwrap()).unwrap().get_version_num(), 4);
        let (reply, second) = send_request(25602397, "yanıt", Some("msg-1")).unwrap();
        assert_eq!(reply, format!("{url}/msg-1/reply"));
        assert_ne!(first["client_ref"], second["client_ref"]);
        assert!(send_request(1, "hi", Some("../path")).is_err());
        assert!(send_request(1, "  ", None).is_err());
        assert!(send_request(1, &"ş".repeat(501), None).is_err());
        assert_eq!(send_request(1, &"ş".repeat(500), None).unwrap().1["content"], "ş".repeat(500));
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
        let pin = history.pin.message.expect("the recording has a pin");
        assert!(pin.badges.iter().any(|b| b.kind == "moderator"));
        assert_eq!(history.pin.finish_at, None);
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
        assert_eq!(m.badges, vec![Badge { kind: "subscriber".into(), text: "Subscriber".into(), count: Some(3) }]);
        assert_eq!(m.user.color.as_deref(), Some("#FF0000"));
        assert_eq!(m.tokens.len(), 3);
        let json = serde_json::to_value(&m).unwrap();
        assert_eq!(json["replyTo"]["user"], "Bob");
        assert_eq!(json["badges"][0]["type"], "subscriber");
        assert_eq!(json["tokens"][1]["emote"]["src"], "https://files.kick.com/emotes/1/fullsize");
        assert_eq!(json["tokens"][0]["text"], "@bob ");
    }
}

//! Channel moderation through the same resources as Kick's own chat: bans, messages and chat modes.

use reqwest::{Method, RequestBuilder};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::channel::{check_segment, map_chat_settings};
use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::http::{Http, KICK, WEB};
use crate::parse::{at, parse_time};
use crate::types::ChatModes;

#[derive(Clone, Copy)]
enum Action<'a> {
    Timeout(i64, &'a str),
    Ban(&'a str),
    Unban,
}

impl<'a> Action<'a> {
    fn parse(action: &str, minutes: Option<i64>, reason: Option<&'a str>) -> Result<Self> {
        let reason = reason.unwrap_or_default().trim();
        if reason.chars().count() > 255 || reason.contains(char::is_control) {
            return Err(ApiError::invalid("invalid moderation reason"));
        }
        match (action, minutes) {
            ("timeout", Some(n @ 1..=10_080)) => Ok(Self::Timeout(n, reason)),
            ("ban", None) => Ok(Self::Ban(reason)),
            ("unban", None) if reason.is_empty() => Ok(Self::Unban),
            _ => Err(ApiError::invalid("invalid moderation action or duration")),
        }
    }

    fn request(self, slug: &str, username: &str) -> Result<RequestBuilder> {
        let url = format!("{KICK}/api/v2/channels/{slug}/bans");
        let body = match self {
            Self::Timeout(duration, reason) => json!({
                "banned_username": username, "permanent": false, "duration": duration, "reason": reason
            }),
            Self::Ban(reason) => json!({"banned_username": username, "permanent": true, "reason": reason}),
            Self::Unban => return Http::single_attempt(Method::DELETE, &format!("{url}/{username}")),
        };
        Ok(Http::single_attempt(Method::POST, &url)?.json(&body))
    }

    fn confirm(self, ban: &Value) -> Result<()> {
        let confirmed = match self {
            Self::Unban => ban.is_null(),
            Self::Ban(_) => ban["permanent"] == true,
            Self::Timeout(minutes, _) => {
                let start = ban["created_at"].as_str().and_then(parse_time);
                let end = ban["expires_at"].as_str().and_then(parse_time);
                ban["permanent"] == false && start.zip(end).is_some_and(|(start, end)| {
                    // The two timestamps can be rounded independently to whole seconds.
                    ((end - start).num_seconds() - minutes * 60).abs() <= 1
                })
            }
        };
        if !confirmed {
            return Err(ApiError::internal("Kick did not confirm the requested moderation change"));
        }
        Ok(())
    }
}

/// Unlike the display card, a missing role or ban field must not default to false.
#[derive(Deserialize)]
struct Participant {
    id: u64,
    username: String,
    is_channel_owner: bool,
    is_moderator: bool,
    is_staff: bool,
    banned: Value,
}

fn authorize(viewer_id: u64, actor: &Participant, target: &Participant, action: Action<'_>) -> Result<()> {
    if actor.id != viewer_id || !(actor.is_channel_owner || actor.is_moderator) || !actor.banned.is_null() {
        return Err(ApiError::new(ErrorKind::Blocked, "channel moderation permission required"));
    }
    if target.id == viewer_id || target.is_channel_owner || target.is_moderator || target.is_staff {
        return Err(ApiError::new(ErrorKind::Blocked, "protected moderation target"));
    }
    let applicable = match action {
        Action::Unban => target.banned["permanent"].is_boolean(),
        _ => target.banned.is_null(),
    };
    if !applicable {
        return Err(ApiError::invalid("moderation status changed"));
    }
    Ok(())
}

fn check_reply(answer: &Value) -> Result<()> {
    if answer.get("success").is_some_and(|v| v != true)
        || !matches!(at(answer, "/status/error"), Value::Null | Value::Bool(false))
        || !matches!(at(answer, "/error"), Value::Null | Value::Bool(false))
        || !at(answer, "/errors").is_null()
    {
        return Err(ApiError::new(ErrorKind::Blocked, "Kick refused the moderation action"));
    }
    Ok(())
}

/// One chat mode, or turning it off with `None`.
#[derive(Clone, Copy)]
enum Mode {
    /// Seconds between messages.
    Slow(Option<u64>),
    /// Minutes a viewer must have followed; 0 is any follower.
    Followers(Option<u64>),
    Subscribers(bool),
    Emotes(bool),
}

impl Mode {
    fn parse(mode: &str, on: bool, value: Option<u64>) -> Result<Self> {
        match (mode, on, value) {
            ("slow", true, Some(n @ 1..=120)) => Ok(Self::Slow(Some(n))),
            ("slow", false, None) => Ok(Self::Slow(None)),
            ("followers", true, Some(n @ 0..=10_080)) => Ok(Self::Followers(Some(n))),
            ("followers", false, None) => Ok(Self::Followers(None)),
            ("subscribers", _, None) => Ok(Self::Subscribers(on)),
            ("emotes", _, None) => Ok(Self::Emotes(on)),
            _ => Err(ApiError::invalid("invalid chat mode or duration")),
        }
    }

    fn body(self) -> Value {
        match self {
            Self::Slow(Some(n)) => json!({"slow_mode": {"enabled": true, "duration_seconds": n}}),
            Self::Slow(None) => json!({"slow_mode": {"enabled": false}}),
            // Kick's own page writes "any follower" as one second.
            Self::Followers(n) => json!({"followers_only_mode": {
                "enabled": n.is_some(), "duration_seconds": n.map_or(1, |n| (n * 60).max(1))
            }}),
            Self::Subscribers(on) => json!({"subscribers_only_mode": {"enabled": on}}),
            Self::Emotes(on) => json!({"emotes_only_mode": {"enabled": on}}),
        }
    }

    fn matches(self, now: &ChatModes) -> bool {
        match self {
            Self::Slow(n) => now.slow == n,
            Self::Followers(n) => now.followers_only == n,
            Self::Subscribers(on) => now.subscribers_only == on,
            Self::Emotes(on) => now.emotes_only == on,
        }
    }
}

const SETTINGS: [&str; 4] = ["slow_mode", "followers_only_mode", "subscribers_only_mode", "emotes_only_mode"];

/// `None` unless every mode is spelled out, so a partial answer never reads as "off".
fn full_settings(data: &Value) -> Option<ChatModes> {
    SETTINGS.iter().all(|k| data[k]["enabled"].is_boolean()).then(|| map_chat_settings(data))
}

impl Kick {
    /// Deletes one chat message. Kick decides whether the session may.
    pub async fn chat_delete(&self, channel_id: u64, message_id: &str) -> Result<()> {
        let id = check_segment("message id", message_id)?;
        let token = self.require_session()?;
        let url = format!("{WEB}/api/v1/channels/{channel_id}/chat/messages/{id}");
        check_reply(&self.http.run_request(Http::single_attempt(Method::DELETE, &url)?, Some(&token)).await?)
    }

    /// Switches one chat mode and returns the modes Kick then reports.
    pub async fn chat_mode(&self, channel_id: u64, mode: &str, on: bool, value: Option<u64>) -> Result<ChatModes> {
        let mode = Mode::parse(mode, on, value)?;
        let token = self.require_session()?;
        let url = format!("{WEB}/api/v1/channels/{channel_id}/chat/settings");
        let request = Http::single_attempt(Method::PATCH, &url)?.json(&mode.body());
        let answer = self.http.run_request(request, Some(&token)).await?;
        check_reply(&answer)?;
        let now = match full_settings(at(&answer, "/data")) {
            Some(now) => now,
            None => full_settings(at(&self.http.get(&url, &[], Some(&token)).await?, "/data"))
                .ok_or_else(|| ApiError::internal("chat settings missing"))?,
        };
        if !mode.matches(&now) {
            return Err(ApiError::internal("Kick did not confirm the chat mode"));
        }
        Ok(now)
    }

    async fn participant(&self, slug: &str, username: &str, token: &str) -> Result<Participant> {
        let url = format!("{KICK}/api/v2/channels/{slug}/users/{username}");
        let user: Participant = serde_json::from_value(self.http.get(&url, &[], Some(token)).await?)?;
        if user.id == 0 || user.username != username {
            return Err(ApiError::internal("Kick returned a different channel user"));
        }
        Ok(user)
    }

    pub async fn moderate(&self, slug: &str, username: &str, action: &str, minutes: Option<i64>, reason: Option<&str>) -> Result<()> {
        let slug = check_segment("slug", slug)?;
        let username = check_segment("username", username)?;
        let action = Action::parse(action, minutes, reason)?;
        let token = self.require_session()?;
        let me = self.me_with(&token).await?;
        let actor_name = check_segment("viewer", &me.username)?;
        let (actor, target) = tokio::try_join!(
            self.participant(slug, actor_name, &token),
            self.participant(slug, username, &token),
        )?;
        authorize(me.id, &actor, &target, action)?;
        let request = action.request(slug, username)?;
        if !self.session_matches(&token) {
            return Err(ApiError::unauthorized("session changed during moderation"));
        }
        let answer = self.http.run_request(request, Some(&token)).await?;
        check_reply(&answer)?;
        if !matches!(action, Action::Unban) && answer.pointer("/data/permanent").is_some() {
            return action.confirm(&answer["data"]);
        }
        // DELETE has no documented result body. Verify the transition, never replay the write.
        let updated = self.participant(slug, username, &token).await?;
        if updated.id != target.id {
            return Err(ApiError::internal("channel user changed during moderation"));
        }
        action.confirm(&updated.banned)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timeout_and_ban_have_distinct_bodies_and_unban_uses_the_username() {
        let url = "https://kick.com/api/v2/channels/live/bans";
        for (action, expected) in [
            (Action::parse("timeout", Some(10_080), Some("  spam  ")).unwrap(),
                json!({"banned_username":"Ada_1", "permanent":false, "duration":10080, "reason":"spam"})),
            (Action::parse("ban", None, None).unwrap(),
                json!({"banned_username":"Ada_1", "permanent":true, "reason":""})),
        ] {
            let request = action.request("live", "Ada_1").unwrap().build().unwrap();
            assert_eq!(request.method(), Method::POST);
            assert_eq!(request.url().as_str(), url);
            let bytes = request.body().unwrap().as_bytes().unwrap();
            assert_eq!(serde_json::from_slice::<Value>(bytes).unwrap(), expected);
        }
        let lift = Action::Unban.request("live", "Ada_1").unwrap().build().unwrap();
        assert_eq!(lift.method(), Method::DELETE);
        assert_eq!(lift.url().as_str(), format!("{url}/Ada_1"));
        assert!(lift.body().is_none());
    }

    #[tokio::test]
    async fn rejects_bad_arguments_before_session_lookup_and_requires_sign_in() {
        let kick = Kick::new().unwrap();
        for (name, action, minutes, reason) in [
            ("../me", "ban", None, None),
            ("Ada", "other", None, None),
            ("Ada", "timeout", None, None),
            ("Ada", "timeout", Some(0), None),
            ("Ada", "timeout", Some(10_081), None),
            ("Ada", "ban", Some(1), None),
            ("Ada", "unban", None, Some("wrong")),
            ("Ada", "ban", None, Some("a\nb")),
        ] {
            let err = kick.moderate("live", name, action, minutes, reason).await.unwrap_err();
            assert_eq!(err.kind, ErrorKind::Invalid);
        }
        assert!(Action::parse("ban", None, Some(&"ş".repeat(256))).is_err());
        let err = kick.moderate("live", "Ada", "timeout", Some(1), None).await.unwrap_err();
        assert_eq!(err.kind, ErrorKind::Unauthorized);
    }

    #[test]
    fn enforces_actor_identity_roles_target_protection_and_current_state() {
        let mut actor = Participant { id: 1, username: "Mod".into(), is_channel_owner: false,
            is_moderator: false, is_staff: false, banned: Value::Null };
        let mut target = Participant { id: 2, username: "Ada".into(), is_channel_owner: false,
            is_moderator: false, is_staff: false, banned: Value::Null };
        let ban = Action::Ban("");
        assert!(authorize(1, &actor, &target, ban).is_err());
        actor.is_moderator = true;
        assert!(authorize(1, &actor, &target, ban).is_ok());
        assert!(authorize(3, &actor, &target, ban).is_err());
        assert!(authorize(1, &actor, &actor, ban).is_err());
        actor.is_channel_owner = true;
        actor.is_moderator = false;
        target.is_moderator = true;
        assert!(authorize(1, &actor, &target, ban).is_err());
        target.is_moderator = false;
        assert!(authorize(1, &actor, &target, Action::Unban).is_err());
        target.banned = json!({"permanent":false});
        assert!(authorize(1, &actor, &target, Action::Unban).is_ok());
        assert!(authorize(1, &actor, &target, ban).is_err());
    }

    #[test]
    fn chat_modes_send_one_setting_and_need_a_full_answer() {
        for (mode, on, value, body) in [
            ("slow", true, Some(10), json!({"slow_mode":{"enabled":true,"duration_seconds":10}})),
            ("slow", false, None, json!({"slow_mode":{"enabled":false}})),
            ("followers", true, Some(0), json!({"followers_only_mode":{"enabled":true,"duration_seconds":1}})),
            ("followers", true, Some(10), json!({"followers_only_mode":{"enabled":true,"duration_seconds":600}})),
            ("subscribers", true, None, json!({"subscribers_only_mode":{"enabled":true}})),
            ("emotes", false, None, json!({"emotes_only_mode":{"enabled":false}})),
        ] {
            assert_eq!(Mode::parse(mode, on, value).unwrap().body(), body);
        }
        for (mode, on, value) in [("slow", true, None), ("slow", true, Some(0)), ("slow", true, Some(121)),
            ("followers", true, Some(10_081)), ("emotes", true, Some(1)), ("other", true, None)] {
            assert!(Mode::parse(mode, on, value).is_err());
        }
        assert!(full_settings(&json!({"slow_mode":{"enabled":true,"duration_seconds":10}})).is_none());
        let now = full_settings(&json!({"slow_mode":{"enabled":false}, "subscribers_only_mode":{"enabled":false},
            "emotes_only_mode":{"enabled":false}, "followers_only_mode":{"enabled":true,"duration_seconds":1}})).unwrap();
        assert!(Mode::Followers(Some(0)).matches(&now));
        assert!(Mode::Slow(None).matches(&now));
        assert!(!Mode::Emotes(true).matches(&now));
    }

    #[tokio::test]
    async fn chat_delete_rejects_a_path_and_requires_sign_in() {
        let kick = Kick::new().unwrap();
        assert_eq!(kick.chat_delete(1, "../2").await.unwrap_err().kind, ErrorKind::Invalid);
        assert_eq!(kick.chat_delete(1, "ab-1").await.unwrap_err().kind, ErrorKind::Unauthorized);
    }

    #[test]
    fn rejects_refusals_wrong_durations_and_ambiguous_results() {
        for answer in [json!({"success":false}), json!({"status":{"error":true}}), json!({"error":"denied"})] {
            assert!(check_reply(&answer).is_err());
        }
        let timeout = json!({"permanent":false, "created_at":"2026-12-18T23:59:00Z", "expires_at":"2026-12-19T00:04:00Z"});
        assert!(Action::Timeout(5, "").confirm(&timeout).is_ok());
        assert!(Action::Timeout(1, "").confirm(&timeout).is_err());
        assert!(Action::Ban("").confirm(&timeout).is_err());
        assert!(Action::Ban("").confirm(&Value::Null).is_err());
        assert!(Action::Unban.confirm(&timeout).is_err());
        assert!(Action::Unban.confirm(&Value::Null).is_ok());
        let missing_ban = json!({"id":2,"username":"Ada","is_channel_owner":false,"is_moderator":false,"is_staff":false});
        assert!(serde_json::from_value::<Participant>(missing_ban).is_err());
    }
}

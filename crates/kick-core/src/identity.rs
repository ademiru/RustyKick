//! How the signed-in viewer appears in one channel's chat: name colour and chosen badges.
//!
//! The same resource and rules as kick.com's own "chat identity" menu.

use std::collections::HashMap;
use std::sync::{MutexGuard, PoisonError};

use reqwest::Method;
use serde_json::{Value, json};

use crate::chat::map_badge;
use crate::client::Kick;
use crate::error::{ApiError, Result};
use crate::http::{Http, KICK};
use crate::parse::{at, bool_at, str_at};
use crate::types::{ChatIdentity, IdentityBadge};

/// Badges Kick ties to the channel; the older kind doesn't say so itself.
const CHANNEL_ROLES: [&str; 7] = ["broadcaster", "moderator", "vip", "og", "subscriber", "founder", "sub_gifter"];
/// How many badges of each section Kick shows at once.
const PER_SECTION: usize = 4;

fn map_identity(answer: &Value) -> Result<ChatIdentity> {
    let identity = at(answer, "/data/identity");
    if !identity.is_object() {
        return Err(ApiError::internal("unexpected chat identity"));
    }
    let list = |field: &str, newer: bool| -> Vec<IdentityBadge> {
        at(identity, field)
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|b| {
                let badge = map_badge(b)?;
                let channel = if newer { at(b, "/badge_type") == "channel" } else { CHANNEL_ROLES.contains(&badge.kind.as_str()) };
                let key = format!("{}:{}", if newer { "v2" } else { "v1" }, badge.kind);
                Some(IdentityBadge { key, selected: bool_at(b, if newer { "/selected" } else { "/active" }), channel, badge })
            })
            .collect()
    };
    let mut badges = list("/badges", false);
    badges.extend(list("/badges_v2", true));
    badges.sort_by_key(|b| b.badge.sort_order.unwrap_or(u64::MAX));
    Ok(ChatIdentity { color: str_at(identity, "/color"), badges })
}

fn is_color(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

/// The whole choice at once, from badges the viewer has: Kick replaces the old one with it.
/// Answers with the request and the identity it leads to.
fn change(current: &ChatIdentity, color: Option<&str>, chosen: &[String]) -> Result<(Value, ChatIdentity)> {
    let color = color.or(current.color.as_deref()).filter(|c| is_color(c)).ok_or_else(|| ApiError::invalid("invalid name color"))?;
    let mut next = ChatIdentity { color: Some(color.to_owned()), badges: current.badges.clone() };
    for b in &mut next.badges {
        b.selected = chosen.contains(&b.key);
    }
    let picked: Vec<_> = next.badges.iter().filter(|b| b.selected).collect();
    if picked.len() != chosen.len() {
        return Err(ApiError::invalid("a chosen badge is not available"));
    }
    if [true, false].iter().any(|channel| picked.iter().filter(|b| b.channel == *channel).count() > PER_SECTION) {
        return Err(ApiError::invalid("too many badges"));
    }
    let named = |kind: &str| picked.iter().filter_map(|b| b.key.strip_prefix(kind).map(str::to_owned)).collect::<Vec<_>>();
    let older = named("v1:");
    let newer: Vec<_> = named("v2:").into_iter().map(|name| json!({"name": name})).collect();
    Ok((json!({"badges": older, "badges_v2": newer, "color": color}), next))
}

impl Kick {
    pub async fn chat_identity(&self, channel_id: u64, user_id: u64) -> Result<ChatIdentity> {
        let token = self.require_session()?;
        let identity = map_identity(&self.http.get(&identity_url(channel_id, user_id), &[], Some(&token)).await?)?;
        self.identities().insert((channel_id, user_id), identity.clone());
        Ok(identity)
    }

    /// Saves the choice with one request, like kick.com: Kick soon refuses this address when it is asked
    /// more often. `color`: `None` keeps the current one.
    pub async fn set_chat_identity(&self, channel_id: u64, user_id: u64, color: Option<&str>, badges: &[String]) -> Result<ChatIdentity> {
        let token = self.require_session()?;
        let key = (channel_id, user_id);
        // Taken out, not copied: after a failed save Kick's side is unknown and gets read again.
        let known = self.identities().remove(&key);
        let current = match known {
            Some(identity) => identity,
            None => self.chat_identity(channel_id, user_id).await?,
        };
        let (body, next) = change(&current, color, badges)?;
        let request = Http::single_attempt(Method::PUT, &identity_url(channel_id, user_id))?.json(&body);
        self.http.run_request(request, Some(&token)).await?;
        self.identities().insert(key, next.clone());
        Ok(next)
    }

    fn identities(&self) -> MutexGuard<'_, HashMap<(u64, u64), ChatIdentity>> {
        self.identities.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn identity_url(channel_id: u64, user_id: u64) -> String {
    format!("{KICK}/api/v2/channels/{channel_id}/users/{user_id}/identity")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> ChatIdentity {
        let older = |kind: &str, active: bool| json!({"type": kind, "text": kind, "active": active});
        let newer = |name: &str, section: &str, order: u64| json!({"name": name, "badge_type": section, "selected": true, "sort_order": order,
            "image_url": "https://ext.cdn.kick.com/chat/badges/x.png"});
        let mut v2: Vec<_> = (0..5).map(|i| newer(&format!("g{i}"), "global", 10 + i)).collect();
        v2.push(newer("event", "channel", 1));
        map_identity(&json!({"data": {"identity": {"color": "#00F1FF",
            "badges": [older("subscriber", true), older("verified", false)], "badges_v2": v2}}})).unwrap()
    }

    #[test]
    fn badges_know_their_section_and_whether_they_are_worn() {
        let id = sample();
        let of = |kind: &str| id.badges.iter().find(|b| b.badge.kind == kind).map(|b| (b.channel, b.selected, b.key.as_str()));
        assert_eq!(of("subscriber"), Some((true, true, "v1:subscriber")));
        assert_eq!(of("verified"), Some((false, false, "v1:verified")));
        assert_eq!(of("event"), Some((true, true, "v2:event")));
        assert_eq!(id.badges[0].badge.kind, "event");
        assert!(map_identity(&json!({"data": {}})).is_err());
    }

    #[test]
    fn a_change_names_only_owned_badges_within_the_limit_and_always_a_color() {
        let id = sample();
        let keys = |list: &[&str]| list.iter().map(|k| k.to_string()).collect::<Vec<_>>();
        assert_eq!(change(&id, None, &keys(&["v1:subscriber", "v2:g1"])).unwrap().0,
            json!({"badges": ["subscriber"], "badges_v2": [{"name": "g1"}], "color": "#00F1FF"}));
        assert_eq!(change(&id, Some("#FF2C56"), &[]).unwrap().0, json!({"badges": [], "badges_v2": [], "color": "#FF2C56"}));
        let after = change(&id, Some("#FF2C56"), &keys(&["v2:g1"])).unwrap().1;
        assert_eq!(after.color.as_deref(), Some("#FF2C56"));
        assert_eq!(after.badges.iter().filter(|b| b.selected).map(|b| b.key.as_str()).collect::<Vec<_>>(), ["v2:g1"]);
        assert_eq!(after.badges.len(), id.badges.len());
        // Four in each section fit together; a fifth in one does not.
        assert!(change(&id, None, &keys(&["v2:g0", "v2:g1", "v2:g2", "v2:g3", "v2:event", "v1:subscriber"])).is_ok());
        assert!(change(&id, None, &keys(&["v2:g0", "v2:g1", "v2:g2", "v2:g3", "v2:g4"])).is_err());
        assert!(change(&id, None, &keys(&["v1:staff"])).is_err());
        for bad in ["red", "#12", "#12345g", "#1234567", "javascript"] {
            assert!(change(&id, Some(bad), &[]).is_err(), "{bad}");
        }
    }
}

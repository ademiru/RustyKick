//! Kick's viewer rewards: watch-time challenges (daily, weekly, event chests), the streak, drops,
//! the reward inventory and channel-point rewards. Every read and claim is the call kick.com's
//! own pages make for the signed-in viewer.

use reqwest::Method;
use serde::Serialize;
use serde_json::{Value, json};

use crate::channel::check_segment;
use crate::client::Kick;
use crate::error::{ApiError, Result};
use crate::http::{KICK, WEB};
use crate::parse::*;

/// Drop reward images are paths on this host.
const DROPS_CDN: &str = "https://ext.cdn.kick.com";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Challenge {
    pub id: String,
    pub name: String,
    pub description: String,
    /// `in_progress` | `claimable` | `claimed`
    pub status: String,
    /// Watch minutes so far and needed.
    pub progress: u64,
    pub threshold: u64,
    /// `daily` | `weekly` | …
    pub recurrence: String,
    pub ends_at: Option<String>,
    pub featured: bool,
    pub claimed_at: Option<String>,
    /// Kick's transparent chest animation (WebM), when it has one.
    pub animation: Option<String>,
    pub won: Option<Prize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prize {
    pub id: String,
    pub name: Option<String>,
    pub kind: Option<String>,
    pub rarity: Option<String>,
    /// The collectible's card (name and art in one image) and its small thumbnail.
    pub card: Option<String>,
    pub thumbnail: Option<String>,
}

/// What a claim reveals: the roulette Kick spins and where it stops.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reveal {
    pub roulette: Vec<Prize>,
    pub winner: Option<Prize>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Streak {
    pub days: u64,
    pub claimed_today: bool,
    /// Streak numbers the current week runs over (Kick shows seven days at a time).
    pub window_start: u64,
    pub window_end: u64,
    /// The current week of the streak: `claimed`, `missed`, `upcoming`… per day, with its number.
    pub cells: Vec<StreakCell>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StreakCell {
    pub number: u64,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DropCampaign {
    pub id: String,
    pub name: String,
    pub category: Option<String>,
    pub category_slug: Option<String>,
    pub image: Option<String>,
    pub ends_at: Option<String>,
    /// A game account must be linked here before the items are delivered.
    pub connect_url: Option<String>,
    pub connected: bool,
    pub url: Option<String>,
    /// Minutes watched toward this campaign.
    pub minutes: u64,
    pub rewards: Vec<DropReward>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DropReward {
    pub id: String,
    pub name: String,
    pub image: Option<String>,
    pub minutes: u64,
    /// 0..1
    pub progress: f64,
    pub claimed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InventoryItem {
    pub id: String,
    pub name: String,
    /// `emote` | `badge` | …
    pub kind: String,
    pub rarity: Option<String>,
    pub thumbnail: Option<String>,
    pub source: Option<String>,
    /// Won but not looked at yet.
    pub new: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelReward {
    pub id: String,
    pub title: String,
    pub description: String,
    pub cost: u64,
    pub input_required: bool,
    pub prompt: String,
    pub paused: bool,
}

fn prize_of(v: &Value) -> Option<Prize> {
    Some(Prize {
        id: str_at(v, "/id")?,
        name: str_at(v, "/display_label").or_else(|| str_at(v, "/name")),
        kind: str_at(v, "/type"),
        rarity: str_at(v, "/rarity"),
        card: image_at(v, "/card_url").or_else(|| image_at(v, "/item_url")),
        thumbnail: image_at(v, "/thumbnail_url"),
    })
}

/// Kick fills an unclaimed chest's winner with a zero-id placeholder.
fn real_prize(v: &Value) -> Option<Prize> {
    prize_of(v).filter(|p| p.id.bytes().any(|b| b != b'0' && b != b'-'))
}

pub(crate) fn map_challenges(v: &Value) -> Vec<Challenge> {
    at(v, "/data")
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|c| {
            let progress = u64_at(c, "/condition/progress").unwrap_or(0);
            let threshold = u64_at(c, "/condition/threshold").unwrap_or(0);
            let claimed_at = time_at(c, "/claimed_at");
            // Kick names finished-but-unopened chests inconsistently; the numbers decide.
            let status = if claimed_at.is_some() || str_at(c, "/status").as_deref() == Some("claimed") {
                "claimed"
            } else if threshold > 0 && progress >= threshold {
                "claimable"
            } else {
                "in_progress"
            };
            Some(Challenge {
                id: str_at(c, "/id")?,
                name: str_at(c, "/name").unwrap_or_default(),
                description: str_at(c, "/description").unwrap_or_default(),
                status: status.into(),
                progress,
                threshold,
                recurrence: str_at(c, "/recurrence").unwrap_or_default(),
                ends_at: time_at(c, "/window/ends_at"),
                featured: bool_at(c, "/featured"),
                claimed_at,
                animation: str_at(c, "/animations/idle_url").filter(|u| u.starts_with("https://")).map(|u| format!("{u}.webm")),
                won: real_prize(at(c, "/winner")),
            })
        })
        .collect()
}

pub(crate) fn map_reveal(v: &Value) -> Reveal {
    let data = at(v, "/data");
    Reveal {
        roulette: at(data, "/roulette").as_array().into_iter().flatten().filter_map(prize_of).collect(),
        winner: real_prize(at(data, "/winner")),
    }
}

pub(crate) fn map_streak(v: &Value) -> Streak {
    let data = at(v, "/data");
    Streak {
        days: u64_at(data, "/current_streak").unwrap_or(0),
        claimed_today: str_at(data, "/recharge/unavailable_reason").as_deref() == Some("already_claimed_today"),
        window_start: u64_at(data, "/window/start").unwrap_or(0),
        window_end: u64_at(data, "/window/end").unwrap_or(0),
        cells: at(data, "/window/cells")
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|c| Some(StreakCell { number: u64_at(c, "/streak_number")?, status: str_at(c, "/status").unwrap_or_default() }))
            .collect(),
    }
}

fn drop_image(v: &Value, pointer: &str) -> Option<String> {
    let raw = str_at(v, pointer)?;
    if raw.starts_with("https://") {
        return Some(raw);
    }
    Some(format!("{DROPS_CDN}/{}", raw.trim_start_matches('/')))
}

/// Active campaigns with the viewer's progress folded in (the progress list only names campaigns
/// the viewer has watched for).
pub(crate) fn map_drops(campaigns: &Value, progress: &Value) -> Vec<DropCampaign> {
    let progress: Vec<&Value> = at(progress, "/data").as_array().into_iter().flatten().collect();
    let mut out: Vec<DropCampaign> = at(campaigns, "/data")
        .as_array()
        .into_iter()
        .flatten()
        .filter(|c| str_at(c, "/status").as_deref() == Some("active"))
        .filter_map(|c| {
            let id = str_at(c, "/id")?;
            let mine = progress.iter().find(|p| str_at(p, "/id").as_deref() == Some(id.as_str())).copied();
            let rewards = at(c, "/rewards")
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|r| {
                    let rid = str_at(r, "/id")?;
                    let own = mine.and_then(|m| at(m, "/rewards").as_array()?.iter().find(|x| str_at(x, "/id").as_deref() == Some(rid.as_str())));
                    Some(DropReward {
                        name: str_at(r, "/name").unwrap_or_default(),
                        image: drop_image(r, "/image_url"),
                        minutes: u64_at(r, "/required_units").unwrap_or(0),
                        progress: own.and_then(|o| at(o, "/progress").as_f64()).unwrap_or(0.0).clamp(0.0, 1.0),
                        claimed: own.is_some_and(|o| bool_at(o, "/claimed")),
                        id: rid,
                    })
                })
                .collect();
            Some(DropCampaign {
                name: str_at(c, "/name").unwrap_or_default(),
                category: str_at(c, "/category/name"),
                category_slug: str_at(c, "/category/slug"),
                image: image_at(c, "/category/banner_image_url").or_else(|| image_at(c, "/category/image_url")),
                ends_at: time_at(c, "/ends_at"),
                connect_url: str_at(c, "/connect_url").filter(|u| u.starts_with("https://")),
                connected: mine.is_some_and(|m| bool_at(m, "/user_app_connected")),
                url: str_at(c, "/url").filter(|u| u.starts_with("https://")),
                minutes: mine.and_then(|m| u64_at(m, "/progress_units")).unwrap_or(0),
                rewards,
                id,
            })
        })
        .collect();
    // Campaigns already under way first, then the ones ending soonest.
    out.sort_by(|a, b| (b.minutes > 0).cmp(&(a.minutes > 0)).then_with(|| a.ends_at.cmp(&b.ends_at)));
    out
}

pub(crate) fn map_inventory(all: &Value, boxed: &Value) -> Vec<InventoryItem> {
    let rewards = |v: &Value| -> Vec<Value> {
        let d = at(v, "/data");
        at(d, "/rewards").as_array().or_else(|| d.as_array()).cloned().unwrap_or_default()
    };
    let fresh: Vec<String> = rewards(boxed).iter().filter_map(|r| str_at(r, "/id")).collect();
    rewards(all)
        .iter()
        .filter_map(|r| {
            let id = str_at(r, "/id")?;
            Some(InventoryItem {
                new: fresh.contains(&id),
                name: str_at(r, "/display_label").unwrap_or_default(),
                kind: str_at(r, "/type").unwrap_or_default(),
                rarity: str_at(r, "/rarity"),
                thumbnail: image_at(r, "/thumbnail_url"),
                source: str_at(r, "/source_label"),
                id,
            })
        })
        .collect()
}

pub(crate) fn map_channel_rewards(v: &Value) -> Vec<ChannelReward> {
    let mut list: Vec<ChannelReward> = at(v, "/data")
        .as_array()
        .into_iter()
        .flatten()
        .filter(|r| at(r, "/is_enabled").is_null() || bool_at(r, "/is_enabled"))
        .filter_map(|r| {
            Some(ChannelReward {
                id: str_at(r, "/id")?,
                title: str_at(r, "/title").unwrap_or_default(),
                description: str_at(r, "/description").unwrap_or_default(),
                cost: u64_at(r, "/cost")?,
                input_required: bool_at(r, "/is_user_input_required"),
                prompt: str_at(r, "/prompt").unwrap_or_default(),
                paused: bool_at(r, "/is_paused"),
            })
        })
        .collect();
    list.sort_by_key(|r| r.cost);
    list
}

impl Kick {
    pub async fn challenges(&self) -> Result<Vec<Challenge>> {
        let token = self.require_session()?;
        Ok(map_challenges(&self.http.get(&format!("{WEB}/api/v1/gamification/challenges"), &[], Some(&token)).await?))
    }

    /// Opens a finished chest. Claiming one already open returns the same prize.
    pub async fn claim_challenge(&self, id: &str) -> Result<Reveal> {
        let id = check_segment("challenge", id)?;
        let token = self.require_session()?;
        let url = format!("{WEB}/api/v1/gamification/challenges/{id}/claim");
        Ok(map_reveal(&self.http.send(Method::POST, &url, None, Some(&token)).await?))
    }

    pub async fn streak(&self) -> Result<Streak> {
        let token = self.require_session()?;
        let url = format!("{WEB}/api/v1/gamification/streak");
        Ok(map_streak(&self.http.get(&url, &[("window_size", "7".into())], Some(&token)).await?))
    }

    pub async fn drops(&self) -> Result<Vec<DropCampaign>> {
        let token = self.require_session()?;
        let (campaigns_url, progress_url) = (format!("{WEB}/api/v1/drops/campaigns"), format!("{WEB}/api/v1/drops/progress"));
        let (campaigns, progress) = tokio::join!(
            self.http.get(&campaigns_url, &[], Some(&token)),
            self.http.get(&progress_url, &[], Some(&token)),
        );
        Ok(map_drops(&campaigns?, &progress.unwrap_or(Value::Null)))
    }

    pub async fn claim_drop(&self, campaign_id: &str, reward_id: &str) -> Result<()> {
        let (campaign_id, reward_id) = (check_segment("campaign", campaign_id)?, check_segment("reward", reward_id)?);
        let token = self.require_session()?;
        let body = json!({ "reward_id": reward_id, "campaign_id": campaign_id });
        self.http.send(Method::POST, &format!("{WEB}/api/v1/drops/claim"), Some(&body), Some(&token)).await?;
        Ok(())
    }

    pub async fn inventory(&self) -> Result<Vec<InventoryItem>> {
        let token = self.require_session()?;
        let (all_url, boxed_url) = (format!("{WEB}/api/v1/rewards"), format!("{WEB}/api/v1/rewards/boxed"));
        let (all, boxed) =
            tokio::join!(self.http.get(&all_url, &[], Some(&token)), self.http.get(&boxed_url, &[], Some(&token)));
        Ok(map_inventory(&all?, &boxed.unwrap_or(Value::Null)))
    }

    /// Marks won rewards as seen, as kick.com does after showing them.
    pub async fn mark_rewards_seen(&self, ids: &[String]) -> Result<()> {
        if ids.is_empty() {
            return Ok(());
        }
        for id in ids {
            check_segment("reward", id)?;
        }
        let token = self.require_session()?;
        let body = json!({ "ids": ids });
        self.http.send(Method::POST, &format!("{WEB}/api/v1/rewards/mark-unboxed"), Some(&body), Some(&token)).await?;
        Ok(())
    }

    pub async fn channel_rewards(&self, slug: &str) -> Result<Vec<ChannelReward>> {
        let slug = check_segment("slug", slug)?;
        let token = self.session();
        let v = self.http.get(&format!("{KICK}/api/v2/channels/{slug}/rewards"), &[], token.as_deref()).await?;
        Ok(map_channel_rewards(&v))
    }

    /// Spends channel points on a reward; the streamer sees it like any kick.com redemption.
    /// `transaction_id` is a ULID. Retrying with the same one lets Kick recognise an attempt it already took.
    pub async fn redeem_reward(&self, slug: &str, reward_id: &str, message: &str, transaction_id: &str) -> Result<()> {
        let (slug, reward_id) = (check_segment("slug", slug)?, check_segment("reward", reward_id)?);
        if message.chars().count() > 500 {
            return Err(ApiError::invalid("message too long"));
        }
        if !is_ulid(transaction_id) {
            return Err(ApiError::invalid("invalid transaction id"));
        }
        let token = self.require_session()?;
        let body = json!({ "transaction_id": transaction_id, "message": message.trim() });
        let url = format!("{KICK}/api/v2/channels/{slug}/rewards/{reward_id}/redeem");
        self.http.send(Method::POST, &url, Some(&body), Some(&token)).await?;
        Ok(())
    }
}

fn is_ulid(id: &str) -> bool {
    id.len() == 26
        && id.as_bytes()[0] <= b'7'
        && id.bytes().all(|b| b.is_ascii_digit() || (b.is_ascii_uppercase() && !b"ILOU".contains(&b)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transactions_are_ulids_not_uuids() {
        assert!(is_ulid("01ARYZ6S41TSV4RRFFQ69G5FAV"));
        for bad in ["", "6f1c1f0e-5d0b-4f0e-9d55-0f0f0f0f0f0f", "01ARYZ6S41TSV4RRFFQ69G5FAU", "81ARYZ6S41TSV4RRFFQ69G5FAV"] {
            assert!(!is_ulid(bad));
        }
    }

    #[test]
    fn challenges_keep_progress_and_drop_placeholder_winners() {
        let v = json!({"data":[
            {"id":"a","name":"Daily Reward","status":"claimed","claimed_at":"2026-12-19T17:27:36.561807Z","condition":{"progress":60,"threshold":60},
             "recurrence":"daily","window":{"ends_at":"2026-12-20T00:00:00Z"},"animations":{"idle_url":"https://static.kick.com/rewards/daily-rewards/idle"},
             "winner":{"id":"019f","rarity":"common","card_url":"https://ext.cdn.kick.com/c.png","thumbnail_url":"https://files.kick.com/emotes/1/fullsize"}},
            {"id":"b","name":"Weekly","condition":{"progress":700,"threshold":600},"winner":{"id":"00000000-0000-0000-0000-000000000000","rarity":"common"}},
        ]});
        let c = map_challenges(&v);
        assert_eq!(c[0].animation.as_deref(), Some("https://static.kick.com/rewards/daily-rewards/idle.webm"));
        assert_eq!(c[0].won.as_ref().map(|p| p.id.as_str()), Some("019f"));
        assert_eq!((c[1].status.as_str(), c[1].won.is_none()), ("claimable", true));
    }

    #[test]
    fn drops_merge_progress_into_active_campaigns() {
        let campaigns = json!({"data":[
            {"id":"old","status":"expired","rewards":[]},
            {"id":"c1","status":"active","name":"Rustmas","ends_at":"2027-01-07T19:00:00Z","connect_url":"https://kick.facepunch.com",
             "category":{"name":"Rust","slug":"rust","banner_image_url":"https://ext.cdn.kick.com/b.png"},
             "rewards":[{"id":"r1","name":"Hat","required_units":60,"image_url":"drops/reward-image/x.png"},{"id":"r2","name":"Coat","required_units":120}]},
            {"id":"c2","status":"active","name":"Other","ends_at":"2026-12-20T00:00:00Z","rewards":[]},
        ]});
        let progress = json!({"data":[{"id":"c1","progress_units":30,"user_app_connected":true,
            "rewards":[{"id":"r1","progress":0.5,"claimed":false},{"id":"r2","progress":0.25,"claimed":true}]}]});
        let d = map_drops(&campaigns, &progress);
        assert_eq!(d.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["c1", "c2"]);
        assert_eq!(d[0].rewards[0].image.as_deref(), Some("https://ext.cdn.kick.com/drops/reward-image/x.png"));
        assert_eq!((d[0].minutes, d[0].connected, d[0].rewards[0].progress, d[0].rewards[1].claimed), (30, true, 0.5, true));
    }

    #[test]
    fn inventory_marks_unseen_and_channel_rewards_sort_by_cost() {
        let all = json!({"data":{"rewards":[{"id":"x","display_label":"Pepe","type":"emote","rarity":"rare"},{"id":"y","display_label":"K","type":"badge"}]}});
        let boxed = json!({"data":{"rewards":[{"id":"y"}]}});
        let inv = map_inventory(&all, &boxed);
        assert_eq!(inv.iter().map(|i| (i.id.as_str(), i.new)).collect::<Vec<_>>(), [("x", false), ("y", true)]);

        let r = map_channel_rewards(&json!({"data":[
            {"id":"b","title":"Su iç","cost":1200,"is_enabled":true,"background_color":"#FFD899"},
            {"id":"a","title":"Şarkı","cost":500,"is_user_input_required":true,"prompt":"Hangi şarkı?"},
            {"id":"off","title":"Kapalı","cost":1,"is_enabled":false},
        ]}));
        assert_eq!(r.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["a", "b"]);
        assert!(r[0].input_required);
    }

    #[test]
    fn reveal_keeps_reported_details_without_guessing_a_winner_or_rarity() {
        let r = map_reveal(&json!({"data":{"winner":{"id":"123","display_label":"Wave","type":"emote"}}}));
        let prize = r.winner.unwrap();
        assert_eq!((prize.name.as_deref(), prize.kind.as_deref(), prize.rarity), (Some("Wave"), Some("emote"), None));
        let empty = map_reveal(&json!({"data":{"winner":{"id":"0000-0000"},"roulette":[{"id":"123"}]}}));
        assert!(empty.winner.is_none());
    }

    #[test]
    fn reveal_reads_roulette_and_winner() {
        let r = map_reveal(&json!({"data":{"roulette":[{"id":"1","rarity":"rare","item_url":"https://ext.cdn.kick.com/s.png"}],
            "winner":{"id":"2","rarity":"common","card_url":"https://ext.cdn.kick.com/c.png"}}}));
        assert_eq!((r.roulette.len(), r.winner.map(|w| w.id)), (1, Some("2".into())));
    }
}

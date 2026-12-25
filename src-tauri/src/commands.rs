//! The commands of `docs/CONTRACT.md`. All async: none blocks the main thread.

use kick_core::rewards::{ChannelReward, Challenge, DropCampaign, InventoryItem, Reveal, Streak};
use kick_core::types::*;
use kick_core::{ApiError, RealtimeEvent};
use tauri::{AppHandle, Emitter, State};

use crate::{AppState, auth};

type Res<T> = Result<T, ApiError>;

#[tauri::command]
pub async fn live_playback(state: State<'_, AppState>, slug: String) -> Res<String> {
    state.kick.live_playback(&slug).await
}

#[tauri::command]
pub async fn channel_get(state: State<'_, AppState>, slug: String) -> Res<Channel> {
    state.kick.channel_get(&slug).await
}

#[tauri::command]
pub async fn channel_about(state: State<'_, AppState>, slug: String) -> Res<ChannelAbout> {
    state.kick.channel_about(&slug).await
}

#[tauri::command]
pub async fn channel_videos(state: State<'_, AppState>, slug: String) -> Res<Vec<Vod>> {
    state.kick.channel_videos(&slug).await
}

#[tauri::command]
pub async fn live_recording(state: State<'_, AppState>, channel_id: u64) -> Res<kick_core::types::Vod> {
    state.kick.live_recording(channel_id).await
}

#[tauri::command]
pub async fn link_title(state: State<'_, AppState>, url: String) -> Res<LinkTitle> {
    state.kick.link_title(&url).await
}

#[tauri::command]
pub async fn vod_source(state: State<'_, AppState>, channel_id: u64, id: String) -> Res<VodSource> {
    state.kick.vod_source(channel_id, &id).await
}

#[tauri::command]
pub async fn vod_chat(state: State<'_, AppState>, channel_id: u64, start_ms: i64) -> Res<Vec<ChatMessage>> {
    state.kick.vod_chat(channel_id, start_ms).await
}

#[tauri::command]
pub async fn channel_clips(state: State<'_, AppState>, slug: String, sort: String, time: String) -> Res<Vec<Clip>> {
    state.kick.channel_clips(&slug, &sort, &time).await
}

#[tauri::command]
pub async fn clip_source(state: State<'_, AppState>, id: String) -> Res<ClipSource> {
    state.kick.clip_source(&id).await
}

#[tauri::command]
pub async fn clip_get(state: State<'_, AppState>, id: String) -> Res<Clip> {
    state.kick.clip_get(&id).await
}

#[tauri::command]
pub async fn vod_get(state: State<'_, AppState>, slug: String, id: String) -> Res<Vod> {
    state.kick.vod_get(&slug, &id).await
}

#[tauri::command]
pub async fn livestreams(
    state: State<'_, AppState>,
    category: Option<String>,
    language: Option<String>,
    cursor: Option<String>,
) -> Res<Page<LiveCard>> {
    state.kick.livestreams(category.as_deref(), language.as_deref(), cursor.as_deref()).await
}

#[tauri::command]
pub async fn categories_top(state: State<'_, AppState>) -> Res<Vec<Category>> {
    state.kick.categories_top().await
}

#[tauri::command]
pub async fn search(state: State<'_, AppState>, query: String) -> Res<SearchResult> {
    state.kick.search(&query).await
}

/// Returns the messages and emits `chat:pinned` with the chat's current pin.
#[tauri::command]
pub async fn chat_history(app: AppHandle, state: State<'_, AppState>, channel_id: u64) -> Res<Vec<ChatMessage>> {
    let history = state.kick.chat_history(channel_id).await?;
    let pinned = RealtimeEvent::Pinned { channel_id, pin: history.pin };
    if let Err(err) = app.emit_to("main", pinned.name(), pinned.payload()) {
        log::warn!("chat:pinned not delivered: {err}");
    }
    Ok(history.messages)
}

#[tauri::command]
pub async fn channel_emotes(state: State<'_, AppState>, slug: String) -> Res<Vec<EmoteSet>> {
    state.kick.channel_emotes(&slug).await
}

#[tauri::command]
pub async fn channel_user(state: State<'_, AppState>, slug: String, username: String) -> Res<ChannelUser> {
    state.kick.channel_user(&slug, &username).await
}

#[tauri::command]
pub async fn chat_rules(state: State<'_, AppState>, slug: String) -> Res<String> {
    state.kick.chat_rules(&slug).await
}

#[tauri::command]
pub async fn auth_status(app: AppHandle) -> Res<Option<Me>> {
    auth::status(&app).await
}

#[tauri::command]
pub async fn auth_login(app: AppHandle, language: Option<String>, google: Option<bool>) -> Res<Me> {
    auth::login(&app, language.as_deref() == Some("tr"), google.unwrap_or(false)).await
}

#[tauri::command]
pub async fn auth_logout(app: AppHandle) -> Res<()> {
    auth::logout(&app).await
}

#[tauri::command]
pub async fn followed_list(app: AppHandle, state: State<'_, AppState>) -> Res<Vec<FollowedChannel>> {
    let result = state.kick.followed_list().await;
    auth::check_unauthorized(&app, result).await
}

#[tauri::command]
pub async fn follow_set(app: AppHandle, state: State<'_, AppState>, slug: String, follow: bool) -> Res<()> {
    let result = state.kick.follow_set(&slug, follow).await;
    auth::check_unauthorized(&app, result).await
}

#[tauri::command]
pub async fn follow_confirm(app: AppHandle, slug: String, follow: bool, language: Option<String>) -> Res<()> {
    auth::follow_window(&app, &slug, follow, language.as_deref() == Some("tr")).await
}

#[tauri::command]
pub async fn channel_standing(app: AppHandle, state: State<'_, AppState>, channel_id: u64, slug: String, username: String) -> Res<kick_core::ChannelStanding> {
    let standing = auth::check_unauthorized(&app, state.kick.channel_standing(channel_id, &slug, &username).await).await?;
    state.realtime.staff(channel_id, standing.is_staff());
    Ok(standing)
}

// ---------------------------------------------------------------- rewards

#[tauri::command]
pub async fn rewards_challenges(app: AppHandle, state: State<'_, AppState>) -> Res<Vec<Challenge>> {
    auth::check_unauthorized(&app, state.kick.challenges().await).await
}

#[tauri::command]
pub async fn rewards_claim_challenge(app: AppHandle, state: State<'_, AppState>, id: String) -> Res<Reveal> {
    auth::check_unauthorized(&app, state.kick.claim_challenge(&id).await).await
}

#[tauri::command]
pub async fn rewards_streak(app: AppHandle, state: State<'_, AppState>) -> Res<Streak> {
    auth::check_unauthorized(&app, state.kick.streak().await).await
}

#[tauri::command]
pub async fn rewards_drops(app: AppHandle, state: State<'_, AppState>) -> Res<Vec<DropCampaign>> {
    auth::check_unauthorized(&app, state.kick.drops().await).await
}

#[tauri::command]
pub async fn rewards_claim_drop(app: AppHandle, state: State<'_, AppState>, campaign_id: String, reward_id: String) -> Res<()> {
    auth::check_unauthorized(&app, state.kick.claim_drop(&campaign_id, &reward_id).await).await
}

#[tauri::command]
pub async fn rewards_inventory(app: AppHandle, state: State<'_, AppState>) -> Res<Vec<InventoryItem>> {
    auth::check_unauthorized(&app, state.kick.inventory().await).await
}

#[tauri::command]
pub async fn rewards_mark_seen(app: AppHandle, state: State<'_, AppState>, ids: Vec<String>) -> Res<()> {
    auth::check_unauthorized(&app, state.kick.mark_rewards_seen(&ids).await).await
}

#[tauri::command]
pub async fn channel_rewards(state: State<'_, AppState>, slug: String) -> Res<Vec<ChannelReward>> {
    state.kick.channel_rewards(&slug).await
}

#[tauri::command]
pub async fn redeem_reward(app: AppHandle, state: State<'_, AppState>, slug: String, reward_id: String, message: String, transaction_id: String) -> Res<()> {
    auth::check_unauthorized(&app, state.kick.redeem_reward(&slug, &reward_id, &message, &transaction_id).await).await
}

#[tauri::command]
pub async fn stream_info(app: AppHandle, state: State<'_, AppState>, slug: String) -> Res<StreamInfo> {
    auth::check_unauthorized(&app, state.kick.stream_info(&slug).await).await
}

#[tauri::command]
pub async fn stream_info_set(
    app: AppHandle,
    state: State<'_, AppState>,
    slug: String,
    title: Option<String>,
    category_id: Option<u64>,
    mature: Option<bool>,
) -> Res<StreamInfo> {
    auth::check_unauthorized(&app, state.kick.set_stream_info(&slug, title.as_deref(), category_id, mature).await).await
}

#[tauri::command]
pub async fn redemptions(app: AppHandle, state: State<'_, AppState>, slug: String) -> Res<RedemptionList> {
    auth::check_unauthorized(&app, state.kick.redemptions(&slug).await).await
}

#[tauri::command]
pub async fn redemptions_decide(app: AppHandle, state: State<'_, AppState>, slug: String, ids: Vec<String>, accept: bool) -> Res<Vec<String>> {
    auth::check_unauthorized(&app, state.kick.decide_redemptions(&slug, &ids, accept).await).await
}

#[tauri::command]
pub async fn subscriber_count(app: AppHandle, state: State<'_, AppState>, slug: String) -> Res<u64> {
    auth::check_unauthorized(&app, state.kick.subscriber_count(&slug).await).await
}

#[tauri::command]
pub async fn ad_status(app: AppHandle, state: State<'_, AppState>) -> Res<AdStatus> {
    auth::check_unauthorized(&app, state.kick.ad_status().await).await
}

#[tauri::command]
pub async fn ad_break(app: AppHandle, state: State<'_, AppState>, slug: String, id: String, seconds: u64) -> Res<()> {
    auth::check_unauthorized(&app, state.kick.ad_break(&slug, &id, seconds).await).await
}

/// What the player is playing live right now (`None` when it stands still): Kick credits that watch
/// time. `fresh` asks for a new connection when the current one brings no XP.
#[tauri::command]
pub async fn watch_presence(state: State<'_, AppState>, channel_id: Option<u64>, livestream_id: Option<u64>, fresh: bool) -> Res<()> {
    let watching = channel_id.zip(livestream_id).filter(|_| state.kick.signed_in());
    state.presence.set(watching.map(|(channel_id, livestream_id)| kick_core::Watching { channel_id, livestream_id }), fresh);
    Ok(())
}

#[tauri::command]
pub async fn viewer_level(app: AppHandle, state: State<'_, AppState>) -> Res<kick_core::ViewerLevel> {
    auth::check_unauthorized(&app, state.kick.viewer_level().await).await
}

#[tauri::command]
pub async fn channel_points(app: AppHandle, state: State<'_, AppState>, slug: String) -> Res<u64> {
    auth::check_unauthorized(&app, state.kick.channel_points(&slug).await).await
}

#[tauri::command]
pub async fn chat_send(
    app: AppHandle,
    state: State<'_, AppState>,
    channel_id: u64,
    content: String,
    client_ref: String,
    reply_to: Option<String>,
) -> Res<()> {
    let result = state.kick.chat_send(channel_id, &content, &client_ref, reply_to.as_deref()).await;
    auth::check_unauthorized(&app, result).await
}

#[tauri::command]
pub async fn chat_identity(app: AppHandle, state: State<'_, AppState>, channel_id: u64, user_id: u64) -> Res<ChatIdentity> {
    auth::check_unauthorized(&app, state.kick.chat_identity(channel_id, user_id).await).await
}

#[tauri::command]
pub async fn chat_identity_set(
    app: AppHandle,
    state: State<'_, AppState>,
    channel_id: u64,
    user_id: u64,
    color: Option<String>,
    badges: Vec<String>,
) -> Res<ChatIdentity> {
    auth::check_unauthorized(&app, state.kick.set_chat_identity(channel_id, user_id, color.as_deref(), &badges).await).await
}

#[tauri::command]
pub async fn moderate(
    app: AppHandle,
    state: State<'_, AppState>,
    slug: String,
    username: String,
    action: String,
    minutes: Option<i64>,
    reason: Option<String>,
) -> Res<()> {
    let result = state.kick.moderate(&slug, &username, &action, minutes, reason.as_deref()).await;
    auth::check_unauthorized(&app, result).await
}

#[tauri::command]
pub async fn chat_delete(app: AppHandle, state: State<'_, AppState>, channel_id: u64, message_id: String) -> Res<()> {
    auth::check_unauthorized(&app, state.kick.chat_delete(channel_id, &message_id).await).await
}

#[tauri::command]
pub async fn chat_clear(app: AppHandle, state: State<'_, AppState>, slug: String) -> Res<()> {
    auth::check_unauthorized(&app, state.kick.chat_clear(&slug).await).await
}

#[tauri::command]
pub async fn chat_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    channel_id: u64,
    mode: String,
    on: bool,
    value: Option<u64>,
) -> Res<kick_core::types::ChatModes> {
    auth::check_unauthorized(&app, state.kick.chat_mode(channel_id, &mode, on, value).await).await
}

#[tauri::command]
pub async fn chat_join(state: State<'_, AppState>, channel_id: u64, chatroom_id: u64) -> Res<()> {
    state.realtime.join(channel_id, chatroom_id);
    Ok(())
}

#[tauri::command]
pub async fn chat_leave(state: State<'_, AppState>, channel_id: u64) -> Res<()> {
    state.realtime.leave(channel_id);
    Ok(())
}

/// Names of every font family installed on this machine, for choosing the chat font.
#[tauri::command]
pub async fn font_families() -> Res<Vec<String>> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut db = fontdb::Database::new();
        db.load_system_fonts();
        let names: std::collections::BTreeSet<String> =
            db.faces().filter_map(|f| f.families.first()).map(|(name, _)| name.clone()).collect();
        names.into_iter().collect()
    })
    .await
    .map_err(|e| ApiError::internal(format!("fonts: {e}")))
}

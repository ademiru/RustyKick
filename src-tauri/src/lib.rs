mod auth;
mod commands;
mod grabs;
mod links;
mod media;
mod network;
mod updates;

use std::sync::{Arc, Mutex};
use std::time::Duration;

use kick_core::types::Me;
use kick_core::{ApiError, Kick, Presence, Realtime};
use tauri::webview::PageLoadEvent;
use tauri::{Emitter, Manager};

/// Shared by every command.
pub struct AppState {
    pub kick: Arc<Kick>,
    pub realtime: Realtime,
    /// Reports watch time to Kick while the player plays a live stream.
    pub presence: Presence,
    pub media: media::Downloads,
    pub grabs: grabs::Grabs,
    /// Serialize changes to the native credential and its in-memory copy.
    pub session_lock: tokio::sync::Mutex<()>,
    pub login_epoch: std::sync::atomic::AtomicU64,
    /// Pending `auth_login` calls, resolved together when the sign-in window finishes.
    pub login_waiters: Mutex<Vec<tokio::sync::oneshot::Sender<Result<Me, ApiError>>>>,
}

fn main_only(
    dispatch: impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool,
) -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool {
    move |invoke| {
        if invoke.message.webview_ref().label() != "main" {
            invoke.resolver.reject("untrusted window");
            return true;
        }
        dispatch(invoke)
    }
}

/// The window starts hidden; the frontend shows it after its first render. This is the fallback.
const SHOW_FALLBACK: Duration = Duration::from_secs(3);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    // A development build runs beside the installed app and leaves its links alone.
    if !cfg!(debug_assertions) {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _| links::from_second_start(app, args)));
    }
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                // `targets` replaces the plugin's own pair; adding to them wrote every line twice.
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir { file_name: None }),
                ])
                .build(),
        )
        .setup(|app| {
            network::start(app.handle());
            let kick = Arc::new(Kick::new()?);
            let handle = app.handle().clone();
            let (realtime, task) = Realtime::new(
                kick.clone(),
                Arc::new(move |event| {
                    if let Err(err) = handle.emit_to("main", event.name(), event.payload()) {
                        log::warn!("{} not delivered: {err}", event.name());
                    }
                }),
            );
            tauri::async_runtime::spawn(task);
            let handle = app.handle().clone();
            let (presence, task) = Presence::new(kick.clone(), move |status| {
                let _ = handle.emit_to("main", "presence", status);
            });
            tauri::async_runtime::spawn(task);
            let state = AppState {
                kick,
                realtime,
                presence,
                media: media::Downloads::default(),
                grabs: grabs::Grabs::default(),
                session_lock: tokio::sync::Mutex::new(()),
                login_epoch: std::sync::atomic::AtomicU64::new(0),
                login_waiters: Mutex::new(Vec::new()),
            };
            auth::restore(&state, &app.config().identifier);
            app.manage(state);
            app.manage(updates::Updates::default());
            app.manage(links::from_start());
            if !cfg!(debug_assertions) {
                if let Err(e) = links::register() {
                    log::warn!("kickflex: links are not registered: {e}");
                }
                updates::start(app.handle());
            }

            if let Some(main) = app.get_webview_window("main") {
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(SHOW_FALLBACK).await;
                    if !main.is_visible().unwrap_or(true) {
                        log::info!("showing the window after the {SHOW_FALLBACK:?} fallback");
                        let _ = main.show();
                    }
                });
            }
            Ok(())
        })
        .on_page_load(|webview, payload| {
            // A (re)loading page has no chat views yet: drop the joins and downloads of the page that was there.
            if webview.label() == "main"
                && payload.event() == PageLoadEvent::Started
                && let Some(state) = webview.try_state::<AppState>()
            {
                state.realtime.leave_all();
                state.presence.stop();
                state.media.abort_all();
            }
        })
        .invoke_handler(main_only(tauri::generate_handler![
            commands::channel_get,
            commands::live_playback,
            commands::link_title,
            commands::channel_about,
            commands::channel_videos,
            commands::live_recording,
            commands::vod_source,
            commands::channel_clips,
            commands::clip_source,
            commands::clip_get,
            commands::vod_get,
            links::link_take,
            commands::livestreams,
            commands::categories_top,
            commands::search,
            commands::chat_history,
            commands::vod_chat,
            network::network_check,
            network::network_dns,
            network::network_status,
            commands::channel_emotes,
            commands::channel_user,
            commands::chat_rules,
            commands::font_families,
            commands::auth_status,
            commands::auth_login,
            commands::auth_logout,
            commands::followed_list,
            commands::follow_set,
            commands::follow_confirm,
            commands::watch_presence,
            commands::channel_standing,
            commands::rewards_challenges,
            commands::rewards_claim_challenge,
            commands::rewards_streak,
            commands::rewards_drops,
            commands::rewards_claim_drop,
            commands::rewards_inventory,
            commands::rewards_mark_seen,
            commands::channel_rewards,
            commands::redeem_reward,
            commands::stream_info,
            commands::stream_info_set,
            commands::redemptions,
            commands::redemptions_decide,
            commands::subscriber_count,
            commands::ad_status,
            commands::ad_break,
            commands::viewer_level,
            commands::channel_points,
            updates::update_ready,
            updates::update_now,
            commands::chat_send,
            commands::moderate,
            commands::chat_identity,
            commands::chat_identity_set,
            commands::chat_delete,
            commands::chat_clear,
            commands::chat_mode,
            commands::chat_join,
            commands::chat_leave,
            media::media_stream,
            media::media_abort,
            grabs::grab_start,
            grabs::grab_control,
            grabs::screenshot_save,
        ]))
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit)
                && let Err(e) = updates::install(app)
            {
                log::error!("Update on exit failed: {e:#}");
            }
        });
}

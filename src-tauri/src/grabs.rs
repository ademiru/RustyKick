//! Recordings, downloads and screenshots: files in the user's Videos and Pictures folders.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use kick_core::ApiError;
use kick_core::grab::{Control, Progress, file_stem, free_path};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::AppState;

#[derive(Default)]
pub struct Grabs(Mutex<HashMap<u32, Arc<Control>>>);

impl Grabs {
    pub(crate) fn active(&self) -> bool {
        !self.map().is_empty()
    }

    fn map(&self) -> MutexGuard<'_, HashMap<u32, Arc<Control>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Target {
    Live { slug: String },
    Vod { channel_id: u64, id: String, range: Option<(f64, f64)> },
    Clip { id: String },
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Update {
    id: u32,
    state: &'static str,
    bytes: u64,
    seconds: f64,
    total: Option<f64>,
    path: Option<PathBuf>,
}

fn folder(base: tauri::Result<PathBuf>) -> Result<PathBuf, ApiError> {
    let base = base.map_err(|e| ApiError::internal(format!("user folder: {e}")))?;
    let dir = base.join("KickFlex");
    // Files saved before the rename move along with their folder.
    let old = base.join("RustyKick");
    if !dir.exists() && old.is_dir() {
        if let Err(e) = std::fs::rename(&old, &dir) {
            log::warn!("moving the old folder: {e}");
        }
    }
    std::fs::create_dir_all(&dir).map_err(|e| ApiError::internal(format!("creating the folder: {e}")))?;
    Ok(dir)
}

/// Starts saving in the background; `grab:update` events report it under the same `id`.
#[tauri::command]
pub async fn grab_start(
    app: AppHandle,
    state: State<'_, AppState>,
    id: u32,
    target: Target,
    name: Vec<String>,
    height: Option<u32>,
) -> Result<(), ApiError> {
    let dir = folder(app.path().video_dir())?;
    let stem = file_stem(&name.iter().map(String::as_str).collect::<Vec<_>>());
    let control = Arc::new(Control::default());
    state.grabs.map().insert(id, control.clone());
    let kick = state.kick.clone();
    tauri::async_runtime::spawn(async move {
        let mut last = Progress::default();
        let report = |p: Progress, path: &Path| {
            last = p;
            emit(&app, id, "running", p, Some(path));
        };
        let result = match target {
            Target::Live { slug } => kick.record_live(&slug, height, free_path(&dir, &stem, "ts"), &control, report).await,
            Target::Vod { channel_id, id: vod, range } => match kick.vod_source(channel_id, &vod).await {
                Ok(source) => {
                    let path = |ext: &str| free_path(&dir, &stem, ext);
                    kick.save_video(&source.playback_url, height, range, path, &control, report).await
                }
                Err(e) => Err(e),
            },
            Target::Clip { id: clip } => match kick.clip_source(&clip).await {
                Ok(source) => {
                    let path = |ext: &str| free_path(&dir, &stem, ext);
                    kick.save_video(&source.video_url, height, None, path, &control, report).await
                }
                Err(e) => Err(e),
            },
        };
        app.state::<AppState>().grabs.map().remove(&id);
        match result {
            Ok(path) => emit(&app, id, "done", last, Some(&path)),
            Err(err) => {
                log::warn!("saving failed: {:?}", err.kind);
                emit(&app, id, "failed", last, None);
            }
        }
    });
    Ok(())
}

fn emit(app: &AppHandle, id: u32, state: &'static str, p: Progress, path: Option<&Path>) {
    let update =
        Update { id, state, bytes: p.bytes, seconds: p.seconds, total: p.total, path: path.map(Path::to_path_buf) };
    if let Err(err) = app.emit_to("main", "grab:update", update) {
        log::warn!("grab:update not delivered: {err}");
    }
}

#[tauri::command]
pub async fn grab_control(state: State<'_, AppState>, id: u32, action: String) -> Result<(), ApiError> {
    let map = state.grabs.map();
    let Some(control) = map.get(&id) else { return Ok(()) };
    match action.as_str() {
        "stop" => control.stop.store(true, Ordering::Relaxed),
        "pause" => control.pause.store(true, Ordering::Relaxed),
        "resume" => control.pause.store(false, Ordering::Relaxed),
        _ => return Err(ApiError::invalid("unknown action")),
    }
    Ok(())
}

/// Saves a PNG the player drew (the raw request body); returns where it went.
#[tauri::command]
pub async fn screenshot_save(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<PathBuf, ApiError> {
    let tauri::ipc::InvokeBody::Raw(png) = request.body() else { return Err(ApiError::invalid("no image")) };
    if !png.starts_with(b"\x89PNG") {
        return Err(ApiError::invalid("not a PNG"));
    }
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).unwrap_or_default();
    let path = free_path(&folder(app.path().picture_dir())?, &file_stem(&[name]), "png");
    std::fs::write(&path, png).map_err(|e| ApiError::internal(format!("writing the file: {e}")))?;
    Ok(path)
}

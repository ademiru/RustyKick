//! Live HLS for the player, streamed over IPC. The IVS token only allows kick.com origins, so the
//! webview can't load it directly; a custom URI scheme can't stream a response, and the newest
//! segments must reach the player while they are still being produced.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use kick_core::ApiError;
use serde::Serialize;
use tauri::State;
use tauri::ipc::{Channel, InvokeResponseBody};
use tokio::sync::Notify;
use tokio::time::{Instant, timeout_at};

use crate::AppState;

/// Pieces are gathered up to this size or age before crossing to the webview.
const PIECE_BYTES: usize = 96 * 1024;
const PIECE_AGE: Duration = Duration::from_millis(60);

/// Downloads the player may still abort, by its request id.
#[derive(Default)]
pub struct Downloads(Mutex<HashMap<u32, Arc<Notify>>>);

impl Downloads {
    fn map(&self) -> std::sync::MutexGuard<'_, HashMap<u32, Arc<Notify>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn abort_all(&self) {
        for (_, abort) in self.map().drain() {
            abort.notify_one();
        }
    }
}

/// Sent once every piece went through the channel; `bytes` tells the player when it has them all.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaEnd {
    status: u16,
    bytes: usize,
}

#[tauri::command]
pub async fn media_stream(
    state: State<'_, AppState>,
    id: u32,
    url: String,
    on_piece: Channel<InvokeResponseBody>,
) -> Result<MediaEnd, ApiError> {
    let abort = Arc::new(Notify::new());
    state.media.map().insert(id, abort.clone());
    let result = tokio::select! {
        result = pump(&state, &url, &on_piece) => result,
        () = abort.notified() => Err(ApiError::invalid("aborted")),
    };
    state.media.map().remove(&id);
    result
}

#[tauri::command]
pub async fn media_abort(state: State<'_, AppState>, id: u32) -> Result<(), ApiError> {
    if let Some(abort) = state.media.map().remove(&id) {
        abort.notify_one();
    }
    Ok(())
}

async fn pump(state: &AppState, url: &str, out: &Channel<InvokeResponseBody>) -> Result<MediaEnd, ApiError> {
    let mut media = state.kick.media(url).await?;
    let mut end = MediaEnd { status: media.status, bytes: 0 };
    if !(200..300).contains(&media.status) {
        return Ok(end);
    }
    let mut piece: Vec<u8> = Vec::new();
    let mut due = Instant::now();
    let mut send = |piece: &mut Vec<u8>| {
        end.bytes += piece.len();
        out.send(InvokeResponseBody::Raw(std::mem::take(piece)))
            .map_err(|e| ApiError::internal(format!("media channel: {e}")))
    };
    loop {
        // `chunk` is cancel safe: a timeout here loses no data.
        let chunk = if piece.is_empty() {
            media.chunk().await?
        } else {
            match timeout_at(due, media.chunk()).await {
                Ok(chunk) => chunk?,
                Err(_) => {
                    send(&mut piece)?;
                    continue;
                }
            }
        };
        let Some(chunk) = chunk else { break };
        if piece.is_empty() {
            due = Instant::now() + PIECE_AGE;
        }
        piece.extend_from_slice(&chunk);
        if piece.len() >= PIECE_BYTES {
            send(&mut piece)?;
        }
    }
    if !piece.is_empty() {
        send(&mut piece)?;
    }
    Ok(end)
}

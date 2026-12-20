//! Watch-time presence: what kick.com's own player reports while a live stream plays.
//!
//! Kick credits watch time (level XP, daily rewards) from `tracking.user.watch.livestream` events
//! on its viewer socket, kept alive with channel handshakes and pings. The app opens it only while
//! its own player is playing that stream for the signed-in viewer, and closes it the moment
//! playback stops: the same frames, at the same pace, as kick.com's page.

use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::task::JoinHandle;
use tokio::time::{Instant, interval, sleep, timeout};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;

use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::parse::str_at;

const TOKEN_URL: &str = "https://websockets.kick.com/viewer/v1/token";
const SOCKET_URL: &str = "wss://websockets.kick.com/viewer/v1/connect";
/// kick.com's web client identifies itself with this public value on the token request.
const CLIENT_TOKEN: &str = "e1393935a959b4020a4491574f6490129f678acdaa92760471263db43487f823";
const HANDSHAKE_EVERY: Duration = Duration::from_secs(15);
const PING_EVERY: Duration = Duration::from_secs(30);
/// kick.com's player sends a watch event on connect and every two minutes after.
const WATCH_EVERY: Duration = Duration::from_secs(120);
/// Kick answers pings; this long without a frame means the socket is dead.
const SILENCE: Duration = Duration::from_secs(90);
const BACKOFF_MAX: Duration = Duration::from_secs(300);

/// The stream being watched: Kick's channel id and its numeric livestream id.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Watching {
    pub channel_id: u64,
    pub livestream_id: u64,
}

type OnState = Arc<dyn Fn(bool) + Send + Sync>;

/// At most one presence socket, for whatever the player is playing right now.
pub struct Presence {
    current: Mutex<Option<(Watching, JoinHandle<()>)>>,
    on_state: OnState,
}

impl Presence {
    /// `on_state` hears whether watch time is being reported (socket up) or not.
    pub fn new(on_state: impl Fn(bool) + Send + Sync + 'static) -> Self {
        Self { current: Mutex::new(None), on_state: Arc::new(on_state) }
    }

    /// Reports `watching` from now on, or nothing (`None`). Repeating the current stream is a no-op.
    pub fn set(&self, kick: Arc<Kick>, watching: Option<Watching>) {
        let mut current = self.current.lock().unwrap_or_else(PoisonError::into_inner);
        if current.as_ref().map(|(w, _)| *w) == watching {
            return;
        }
        if let Some((_, task)) = current.take() {
            task.abort();
            (self.on_state)(false);
        }
        if let Some(watching) = watching {
            let on_state = self.on_state.clone();
            *current = Some((watching, tokio::spawn(run(kick, watching, on_state))));
        }
    }
}

impl Kick {
    async fn viewer_token(&self) -> Result<String> {
        let token = self.require_session()?;
        let request = self.http.client().get(TOKEN_URL).header("X-CLIENT-TOKEN", CLIENT_TOKEN);
        let v = self.http.run_request(request, Some(&token)).await?;
        str_at(&v, "/data/token").ok_or_else(|| ApiError::internal("viewer token missing"))
    }
}

async fn run(kick: Arc<Kick>, watching: Watching, on_state: OnState) {
    let mut backoff = Duration::from_secs(5);
    loop {
        let started = Instant::now();
        match session(&kick, watching, &on_state).await {
            Err(err) if err.kind == ErrorKind::Unauthorized => {
                log::warn!("watch presence refused: {err}");
                // A refusal can be momentary; signing out ends this task from outside.
                backoff = BACKOFF_MAX;
            }
            Err(err) => log::info!("watch presence dropped: {err}"),
            Ok(()) => {}
        }
        on_state(false);
        if started.elapsed() > BACKOFF_MAX {
            backoff = Duration::from_secs(5);
        }
        sleep(backoff).await;
        backoff = (backoff * 2).min(BACKOFF_MAX);
    }
}

fn frame(v: Value) -> Message {
    Message::Text(v.to_string().into())
}

/// One socket lifetime. IDs go out as JSON numbers in the watch event; Kick ignores string ids there.
async fn session(kick: &Kick, w: Watching, on_state: &OnState) -> Result<()> {
    let token = kick.viewer_token().await?;
    let mut request = format!("{SOCKET_URL}?token={token}")
        .into_client_request()
        .map_err(|e| ApiError::internal(format!("viewer socket: {e}")))?;
    request.headers_mut().insert("Origin", HeaderValue::from_static("https://kick.com"));
    request.headers_mut().insert("User-Agent", HeaderValue::from_static("Mozilla/5.0"));
    let (ws, _) = timeout(Duration::from_secs(15), tokio_tungstenite::connect_async(request))
        .await
        .map_err(|_| ApiError::new(ErrorKind::Network, "viewer socket timed out"))?
        .map_err(|e| ApiError::new(ErrorKind::Network, format!("viewer socket: {e}")))?;
    let (mut tx, mut rx) = ws.split();
    let send_err = |e: tokio_tungstenite::tungstenite::Error| ApiError::new(ErrorKind::Network, format!("viewer socket: {e}"));

    let handshake = json!({ "type": "channel_handshake", "data": { "message": { "channelId": w.channel_id.to_string() } } });
    let watch = json!({ "type": "user_event", "data": { "message": {
        "name": "tracking.user.watch.livestream", "channel_id": w.channel_id, "livestream_id": w.livestream_id } } });
    tx.send(frame(watch.clone())).await.map_err(send_err)?;
    tx.send(frame(handshake.clone())).await.map_err(send_err)?;
    on_state(true);

    let mut tick = interval(Duration::from_secs(5));
    let (mut last_handshake, mut last_ping, mut last_watch, mut last_frame) = (Instant::now(), Instant::now(), Instant::now(), Instant::now());
    loop {
        tokio::select! {
            _ = tick.tick() => {
                let now = Instant::now();
                if now - last_frame > SILENCE {
                    return Err(ApiError::new(ErrorKind::Network, "viewer socket went quiet"));
                }
                if now - last_handshake >= HANDSHAKE_EVERY {
                    tx.send(frame(handshake.clone())).await.map_err(send_err)?;
                    last_handshake = now;
                }
                if now - last_ping >= PING_EVERY {
                    tx.send(frame(json!({ "type": "ping" }))).await.map_err(send_err)?;
                    last_ping = now;
                }
                if now - last_watch >= WATCH_EVERY {
                    tx.send(frame(watch.clone())).await.map_err(send_err)?;
                    last_watch = now;
                }
            }
            msg = rx.next() => match msg {
                Some(Ok(Message::Close(_))) | None => return Ok(()),
                Some(Ok(_)) => last_frame = Instant::now(),
                Some(Err(e)) => return Err(send_err(e)),
            }
        }
    }
}

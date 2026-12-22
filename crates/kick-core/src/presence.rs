//! Watch-time presence: what kick.com's own player reports while a live stream plays.
//!
//! Kick credits watch time (level XP, daily rewards) from `tracking.user.watch.livestream` events
//! on its viewer socket, kept alive with channel handshakes and pings. A watch event is sent only
//! for time the app's own player really played: on connect, then after every two played minutes.
//!
//! One task owns the socket for the app's whole life. A short pause keeps the socket open without
//! reporting, and every attempt goes through one pace shared by all streams: Kick answers 429 to a
//! client that keeps opening new ones, and each refusal costs watch time.

use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::{Value, json};
use tokio::sync::watch;
use tokio::time::{Instant, MissedTickBehavior, interval, sleep_until, timeout};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;

use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::parse::str_at;

/// kick.com's web client identifies itself with this public value on the token request.
const CLIENT_TOKEN: &str = "e1393935a959b4020a4491574f6490129f678acdaa92760471263db43487f823";

/// Where the viewer socket lives and how fast everything on it goes.
#[derive(Clone)]
struct Line {
    token_url: String,
    socket_url: String,
    /// kick.com's player sends a watch event on connect and every two minutes after.
    watch: Duration,
    handshake: Duration,
    ping: Duration,
    /// Kick answers pings; this long without a frame means the socket is dead.
    silence: Duration,
    /// How long a paused player keeps its socket.
    linger: Duration,
    /// Shortest time between two sockets, also when someone flips through channels.
    gap: Duration,
    backoff: Duration,
    backoff_max: Duration,
    tick: Duration,
}

impl Default for Line {
    fn default() -> Self {
        Self {
            token_url: "https://websockets.kick.com/viewer/v1/token".into(),
            socket_url: "wss://websockets.kick.com/viewer/v1/connect".into(),
            watch: Duration::from_secs(120),
            handshake: Duration::from_secs(15),
            ping: Duration::from_secs(30),
            silence: Duration::from_secs(75),
            linger: Duration::from_secs(90),
            gap: Duration::from_secs(3),
            backoff: Duration::from_secs(5),
            backoff_max: Duration::from_secs(60),
            tick: Duration::from_secs(1),
        }
    }
}

/// The stream being watched: Kick's channel id and its numeric livestream id.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Watching {
    pub channel_id: u64,
    pub livestream_id: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Goal {
    /// Nothing to report and nobody to report for: close at once.
    Off,
    /// The player stands still; it may go on in a moment.
    Paused,
    /// `attempt` changes when the same stream should get a new socket.
    Playing(Watching, u32),
}

/// What the interface can say about the connection. It proves no XP: only Kick's level reading does.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceStatus {
    /// Watch time of the playing stream is being reported right now.
    pub active: bool,
    /// Watch events sent since the app started.
    pub reports: u32,
    /// After a refusal or a drop: milliseconds until the next attempt.
    pub retry_ms: Option<u64>,
}

type OnStatus = Arc<dyn Fn(PresenceStatus) + Send + Sync>;

/// Handle to the presence task. Dropping it ends the task.
pub struct Presence {
    goal: watch::Sender<Goal>,
}

impl Presence {
    /// Spawn the returned future once; `on_status` hears every change and every sent report.
    pub fn new(kick: Arc<Kick>, on_status: impl Fn(PresenceStatus) + Send + Sync + 'static) -> (Self, impl Future<Output = ()> + Send) {
        Self::on(Line::default(), kick, on_status)
    }

    fn on(line: Line, kick: Arc<Kick>, on_status: impl Fn(PresenceStatus) + Send + Sync + 'static) -> (Self, impl Future<Output = ()> + Send) {
        let (goal, rx) = watch::channel(Goal::Off);
        let reporter = Reporter { on_status: Arc::new(on_status), last: PresenceStatus { active: false, reports: 0, retry_ms: None } };
        (Self { goal }, run(line, kick, rx, reporter))
    }

    /// Reports `watching` from now on, or pauses (`None`). `fresh` replaces a socket that brings nothing.
    pub fn set(&self, watching: Option<Watching>, fresh: bool) {
        self.goal.send_if_modified(|goal| {
            let next = match (watching, *goal) {
                (Some(w), Goal::Playing(_, n)) => Goal::Playing(w, n.wrapping_add(fresh.into())),
                (Some(w), _) => Goal::Playing(w, 0),
                (None, Goal::Off) => Goal::Off,
                (None, _) => Goal::Paused,
            };
            std::mem::replace(goal, next) != next
        });
    }

    /// Closes the socket now: signed out, or the page that played is gone.
    pub fn stop(&self) {
        self.goal.send_replace(Goal::Off);
    }
}

struct Reporter {
    on_status: OnStatus,
    last: PresenceStatus,
}

impl Reporter {
    fn set(&mut self, active: bool, retry: Option<Duration>) {
        let next = PresenceStatus { active, retry_ms: retry.map(|d| d.as_millis() as u64), ..self.last };
        if next != self.last {
            self.last = next;
            (self.on_status)(next);
        }
    }

    fn sent(&mut self) {
        self.last = PresenceStatus { active: true, reports: self.last.reports.wrapping_add(1), retry_ms: None };
        (self.on_status)(self.last);
    }
}

impl Kick {
    async fn viewer_token(&self, url: &str) -> Result<String> {
        let token = self.require_session()?;
        let request = self.http.client().get(url).header("X-CLIENT-TOKEN", CLIENT_TOKEN);
        let v = self.http.run_request(request, Some(&token)).await?;
        str_at(&v, "/data/token").ok_or_else(|| ApiError::internal("viewer token missing"))
    }
}

async fn run(line: Line, kick: Arc<Kick>, mut goal: watch::Receiver<Goal>, mut reporter: Reporter) {
    let mut failures = 0u32;
    let mut not_before = Instant::now();
    loop {
        // The pace holds across streams, and what is watched is read only once it allows an attempt:
        // channels merely passed on the way cost no connection.
        let (watching, attempt) = loop {
            let Ok(now) = goal.wait_for(|g| matches!(g, Goal::Playing(..))).await.map(|g| *g) else { return };
            if Instant::now() < not_before {
                sleep_until(not_before).await;
                continue;
            }
            if let Goal::Playing(w, n) = now {
                break (w, n);
            }
        };
        let started = Instant::now();
        let end = session(&line, &kick, (watching, attempt), &mut goal, &mut reporter).await;
        // A socket that held for a while shows the address is fine again.
        if started.elapsed() > line.silence {
            failures = 0;
        }
        let wait = match end {
            Ok(()) => {
                reporter.set(false, None);
                line.gap
            }
            Err(err) => {
                let wait = line.backoff.saturating_mul(1 << failures.min(8)).min(line.backoff_max).mul_f64(0.85 + fastrand::f64() * 0.3);
                failures += 1;
                log::info!("watch presence dropped, next try in {:.0} s: {err}", wait.as_secs_f64());
                reporter.set(false, Some(wait));
                wait
            }
        };
        not_before = Instant::now() + wait;
    }
}

fn frame(v: Value) -> Message {
    Message::Text(v.to_string().into())
}

/// One socket lifetime; `Ok` when it was closed on purpose. IDs go out as JSON numbers in the watch
/// event; Kick ignores string ids there.
async fn session(line: &Line, kick: &Kick, target: (Watching, u32), goal: &mut watch::Receiver<Goal>, reporter: &mut Reporter) -> Result<()> {
    let w = target.0;
    let token = kick.viewer_token(&line.token_url).await?;
    let mut request = format!("{}?token={token}", line.socket_url)
        .into_client_request()
        .map_err(|e| ApiError::internal(format!("viewer socket: {e}")))?;
    request.headers_mut().insert("Origin", HeaderValue::from_static("https://kick.com"));
    request.headers_mut().insert("User-Agent", HeaderValue::from_static("Mozilla/5.0"));
    let (ws, _) = timeout(Duration::from_secs(15), crate::net::websocket(request))
        .await
        .map_err(|_| ApiError::new(ErrorKind::Network, "viewer socket timed out"))?
        .map_err(|e| ApiError::new(ErrorKind::Network, format!("viewer socket: {e}")))?;
    let (mut tx, mut rx) = ws.split();
    let send_err = |e: tokio_tungstenite::tungstenite::Error| ApiError::new(ErrorKind::Network, format!("viewer socket: {e}"));

    let handshake = json!({ "type": "channel_handshake", "data": { "message": { "channelId": w.channel_id.to_string() } } });
    let watch = json!({ "type": "user_event", "data": { "message": {
        "name": "tracking.user.watch.livestream", "channel_id": w.channel_id, "livestream_id": w.livestream_id } } });

    let mut tick = interval(line.tick);
    tick.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let now = Instant::now();
    let (mut last_tick, mut last_ping, mut last_frame) = (now, now, now);
    let mut last_handshake: Option<Instant> = None;
    // Played time since the last watch event; `None` until the first one.
    let mut played: Option<Duration> = None;
    let mut paused_at: Option<Instant> = None;
    // Whatever changed while connecting is looked at first.
    goal.mark_changed();
    loop {
        tokio::select! {
            biased;
            changed = goal.changed() => {
                if changed.is_err() {
                    return Ok(());
                }
                let now = *goal.borrow_and_update();
                match now {
                    Goal::Playing(next, n) if (next, n) == target => {
                        paused_at = None;
                        last_tick = Instant::now();
                        if played.is_some() {
                            reporter.set(true, None);
                        }
                    }
                    Goal::Paused => {
                        paused_at.get_or_insert_with(Instant::now);
                        reporter.set(false, None);
                    }
                    _ => {
                        let _ = tx.send(Message::Close(None)).await;
                        return Ok(());
                    }
                }
            }
            _ = tick.tick() => {
                let now = Instant::now();
                if now - last_frame > line.silence {
                    return Err(ApiError::new(ErrorKind::Network, "viewer socket went quiet"));
                }
                if paused_at.is_some_and(|at| now - at > line.linger) {
                    let _ = tx.send(Message::Close(None)).await;
                    return Ok(());
                }
                // A tick that comes far too late slept with the computer; that was not watching.
                let step = (now - last_tick).min(line.tick * 3);
                last_tick = now;
                if paused_at.is_none() {
                    if let Some(p) = &mut played {
                        *p += step;
                    }
                    if played.is_none_or(|p| p >= line.watch) {
                        tx.send(frame(watch.clone())).await.map_err(send_err)?;
                        played = Some(Duration::ZERO);
                        reporter.sent();
                    }
                }
                if last_handshake.is_none_or(|at| now - at >= line.handshake) {
                    tx.send(frame(handshake.clone())).await.map_err(send_err)?;
                    last_handshake = Some(now);
                }
                if now - last_ping >= line.ping {
                    tx.send(frame(json!({ "type": "ping" }))).await.map_err(send_err)?;
                    last_ping = now;
                }
            }
            msg = rx.next() => match msg {
                Some(Ok(Message::Close(_))) | None => return Err(ApiError::new(ErrorKind::Network, "viewer socket closed by Kick")),
                Some(Ok(_)) => last_frame = Instant::now(),
                Some(Err(e)) => return Err(send_err(e)),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicU32, Ordering};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;
    use tokio::time::sleep;

    const MS: Duration = Duration::from_millis(1);

    /// A stand-in for Kick's viewer service: hands out tokens, refuses the first `refuse` requests
    /// with 429, and notes every socket and the watch events on it.
    #[derive(Default)]
    struct Fake {
        tokens: AtomicU32,
        refuse: AtomicU32,
        /// Closes a socket after this many watch events; 0 never.
        drop_after: AtomicU32,
        sockets: Mutex<Vec<Vec<u64>>>,
    }

    impl Fake {
        fn watched(&self) -> Vec<Vec<u64>> {
            self.sockets.lock().unwrap().clone()
        }
    }

    async fn start(fake: Arc<Fake>) -> (Presence, Arc<Mutex<Vec<PresenceStatus>>>) {
        let http = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let ws = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let line = Line {
            token_url: format!("http://{}", http.local_addr().unwrap()),
            socket_url: format!("ws://{}/connect", ws.local_addr().unwrap()),
            watch: 200 * MS,
            handshake: 50 * MS,
            ping: 50 * MS,
            silence: 400 * MS,
            linger: 300 * MS,
            gap: 60 * MS,
            backoff: 60 * MS,
            backoff_max: 120 * MS,
            tick: 10 * MS,
        };
        let f = fake.clone();
        tokio::spawn(async move {
            while let Ok((mut stream, _)) = http.accept().await {
                let mut buf = [0; 2048];
                let _ = stream.read(&mut buf).await;
                f.tokens.fetch_add(1, Ordering::SeqCst);
                let refused = f.refuse.try_update(Ordering::SeqCst, Ordering::SeqCst, |n| n.checked_sub(1)).is_ok();
                let (status, body) = if refused {
                    ("429 Too Many Requests", r#"{"error":"Request blocked by security policy."}"#)
                } else {
                    ("200 OK", r#"{"data":{"token":"t"}}"#)
                };
                let _ = stream.write_all(format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes()).await;
            }
        });
        tokio::spawn(async move {
            while let Ok((stream, _)) = ws.accept().await {
                let f = fake.clone();
                tokio::spawn(async move {
                    let mut ws = tokio_tungstenite::accept_async(stream).await.unwrap();
                    let n = {
                        let mut all = f.sockets.lock().unwrap();
                        all.push(Vec::new());
                        all.len() - 1
                    };
                    while let Some(Ok(Message::Text(text))) = ws.next().await {
                        let v: Value = serde_json::from_str(&text).unwrap();
                        if v["type"] == "ping" {
                            let _ = ws.send(frame(json!({ "type": "pong" }))).await;
                        }
                        if v["type"] == "user_event" {
                            let count = {
                                let mut all = f.sockets.lock().unwrap();
                                all[n].push(v["data"]["message"]["livestream_id"].as_u64().unwrap());
                                all[n].len() as u32
                            };
                            if count == f.drop_after.load(Ordering::SeqCst) {
                                return;
                            }
                        }
                    }
                });
            }
        });
        let kick = Arc::new(Kick::new().unwrap());
        kick.set_session(Some("test".into()));
        let seen = Arc::new(Mutex::new(Vec::new()));
        let log = seen.clone();
        let (presence, task) = Presence::on(line, kick, move |s| log.lock().unwrap().push(s));
        tokio::spawn(task);
        (presence, seen)
    }

    fn stream(id: u64) -> Option<Watching> {
        Some(Watching { channel_id: 7, livestream_id: id })
    }

    async fn until(what: &str, check: impl Fn() -> bool) {
        for _ in 0..300 {
            if check() {
                return;
            }
            sleep(10 * MS).await;
        }
        panic!("never happened: {what}");
    }

    #[tokio::test]
    async fn short_pauses_keep_one_socket_and_paused_time_is_not_reported() {
        let fake = Arc::new(Fake::default());
        let (p, seen) = start(fake.clone()).await;
        p.set(stream(1), false);
        until("first report", || fake.watched() == [[1]]).await;
        for _ in 0..4 {
            p.set(None, false);
            sleep(80 * MS).await;
            p.set(stream(1), false);
            sleep(5 * MS).await;
        }
        // 320 ms went by, 20 of them played: no second report yet, and still the same socket.
        assert_eq!(fake.watched(), [[1]]);
        assert_eq!(fake.tokens.load(Ordering::SeqCst), 1);
        until("report after played time", || fake.watched() == [vec![1, 1]]).await;
        assert!(seen.lock().unwrap().last().unwrap().active);
    }

    #[tokio::test]
    async fn a_long_pause_closes_and_playing_again_reconnects() {
        let fake = Arc::new(Fake::default());
        let (p, seen) = start(fake.clone()).await;
        p.set(stream(1), false);
        until("first report", || fake.watched() == [[1]]).await;
        p.set(None, false);
        sleep(700 * MS).await;
        assert_eq!(fake.watched(), [[1]]);
        assert!(!seen.lock().unwrap().last().unwrap().active);
        p.set(stream(1), false);
        until("second socket", || fake.watched() == [[1], [1]]).await;
    }

    #[tokio::test]
    async fn refusals_back_off_across_streams_and_then_recover() {
        let fake = Arc::new(Fake::default());
        fake.refuse.store(1000, Ordering::SeqCst);
        let (p, seen) = start(fake.clone()).await;
        let began = Instant::now();
        // Changing the stream and pausing must not restart the pace, as it once did.
        for i in 0..20 {
            p.set(stream(i), false);
            sleep(5 * MS).await;
            p.set(None, false);
        }
        let (tried, allowed) = (fake.tokens.load(Ordering::SeqCst), 1 + began.elapsed().as_millis() / 50);
        assert!(u128::from(tried) <= allowed.min(10), "{tried} attempts, {allowed} allowed");
        fake.refuse.store(0, Ordering::SeqCst);
        p.set(stream(99), false);
        until("recovery", || fake.watched() == [[99]]).await;
        assert!(seen.lock().unwrap().iter().any(|s| s.retry_ms.is_some()));
    }

    #[tokio::test]
    async fn a_dropped_socket_comes_back_by_itself() {
        let fake = Arc::new(Fake::default());
        fake.drop_after.store(2, Ordering::SeqCst);
        let (p, _) = start(fake.clone()).await;
        p.set(stream(1), false);
        until("two reconnects", || fake.watched().len() >= 3).await;
        assert_eq!(fake.watched()[..2], [vec![1, 1], vec![1, 1]]);
    }

    #[tokio::test]
    async fn another_stream_a_fresh_request_and_signing_out_leave_the_old_socket() {
        let fake = Arc::new(Fake::default());
        let (p, seen) = start(fake.clone()).await;
        p.set(stream(1), false);
        until("first", || fake.watched() == [[1]]).await;
        p.set(stream(2), false);
        until("second stream", || fake.watched() == [[1], [2]]).await;
        p.set(stream(2), true);
        until("fresh socket", || fake.watched() == [[1], [2], [2]]).await;
        p.stop();
        sleep(500 * MS).await;
        assert_eq!(fake.watched(), [[1], [2], [2]]);
        assert!(!seen.lock().unwrap().last().unwrap().active);
        // A pause reported after signing out must not bring anything back.
        p.set(None, false);
        sleep(100 * MS).await;
        assert_eq!(fake.watched().len(), 3);
    }
}

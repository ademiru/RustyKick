//! Kick's realtime chat feed: one shared Centrifugo connection for every joined chat.
//!
//! Protocol (Centrifugo's JSON protocol): connect with a JWT from
//! `web.kick.com/api/v1/realtime/auth/connection`, subscribe five feeds per chat, answer the
//! server's `{}` pings, refresh the token before it lapses, reconnect with backoff.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use reqwest::Method;
use serde::Serialize;
use serde_json::{Value, json};
use tokio::net::TcpStream;
use tokio::sync::mpsc;
use tokio::time::{Instant, sleep_until, timeout};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::{self, Message};
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream};

use crate::channel::{map_chat_modes_v2, map_chat_settings};
use crate::chat::map_message;
use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};
use crate::http::WEB;
use crate::parse::*;
use crate::types::{ChatMessage, ChatModes, Pin};

const STEP_TIMEOUT: Duration = Duration::from_secs(15);
const BACKOFF_MIN: Duration = Duration::from_secs(1);
const BACKOFF_MAX: Duration = Duration::from_secs(30);
/// A terminal close (Kick refused this client) waits longer, then returns as a new client.
const TERMINAL_MIN: Duration = Duration::from_secs(15);
const TERMINAL_MAX: Duration = Duration::from_secs(300);
/// Refresh the connection token this long before it expires.
const REFRESH_MARGIN: Duration = Duration::from_secs(60);
/// After this many failed attempts in a row the chat reads as offline rather than reconnecting.
const OFFLINE_AFTER: u32 = 3;

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;

/// `chat:status` states.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ChatState {
    Connecting,
    Connected,
    Reconnecting,
    Offline,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    /// `follow` | `reward` | `sub` | `resub` | `gift` | `kicks` | `raid`
    pub kind: &'static str,
    /// `None` when the gifter stays anonymous.
    pub user: Option<String>,
    /// The reward's or the gift's name.
    pub title: Option<String>,
    /// What the viewer wrote with it.
    pub text: Option<String>,
    /// Gifted subs, KICKs, viewers brought along or months subscribed.
    pub amount: Option<u64>,
    /// Who received a gifted sub, as far as the first event names them.
    pub names: Vec<String>,
}

/// Each event is read only from the feed kick.com reads it from, so none shows twice.
fn map_activity(event: &str, feed: &str, data: &Value) -> Option<Activity> {
    let text = |p: &str| str_at(data, p).map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
    let room = feed.starts_with("chatroom_");
    Some(match event {
        "RewardRedeemedEvent" if room => Activity {
            kind: "reward", user: Some(text("/username")?), title: Some(text("/reward_title")?), text: text("/user_input"), ..Default::default()
        },
        "FollowerAdded" if feed.starts_with("private-") => Activity { kind: "follow", user: Some(text("/user/username")?), ..Default::default() },
        // Renewals also arrive as their own chat message; the chat leaves `resub` out.
        "SubscriptionEvent" if feed.ends_with(".v2") => {
            let months = u64_at(data, "/months").filter(|m| *m > 1);
            Activity {
                kind: if months.is_some() { "resub" } else { "sub" }, user: Some(text("/username")?),
                text: text("/custom_message"), amount: months, ..Default::default()
            }
        }
        // A large gift arrives in pieces; the first carries the total.
        "GiftedSubscriptionsEvent" if room && u64_at(data, "/chunk_details/chunk_index").unwrap_or(0) == 0 => {
            let names: Vec<String> = at(data, "/gifted_usernames").as_array().into_iter().flatten()
                .filter_map(|n| n.as_str().map(str::to_owned)).collect();
            Activity {
                kind: "gift", user: text("/gifter_username").filter(|n| n != "Anonymous"),
                amount: Some(u64_at(data, "/gifted_total").filter(|n| *n > 0).or((!names.is_empty()).then_some(names.len() as u64))?), names, ..Default::default()
            }
        }
        "KicksGifted" if feed.starts_with("channel_") => Activity {
            kind: "kicks", user: text("/sender/username"), title: text("/gift/name"), text: text("/message"),
            amount: Some(u64_at(data, "/gift/amount")?), ..Default::default()
        },
        "StreamHostedEvent" if !feed.ends_with(".v2") && feed.starts_with("chatrooms.") => Activity {
            kind: "raid", user: Some(text("/user/username")?), amount: u64_at(data, "/message/numberOfViewers"), ..Default::default()
        },
        _ => return None,
    })
}

/// Everything the feed reports, already in contract shapes.
#[derive(Debug, Clone, PartialEq)]
pub enum RealtimeEvent {
    Message { channel_id: u64, message: ChatMessage },
    Deleted {
        channel_id: u64,
        message_id: String,
        /// Kick's own moderation took it down, not a person.
        automatic: bool,
        /// Kick's names for the rules it broke, e.g. `hate` or `spam`.
        rules: Vec<String>,
    },
    /// Kick accepted the viewer's own message but kept it from the chat; only the viewer is told.
    Withheld { channel_id: u64, client_ref: String },
    UserBanned {
        channel_id: u64,
        username: String,
        permanent: bool,
        expires_at: Option<String>,
        /// Timeout length in minutes, as the moderator set it.
        minutes: Option<u64>,
        moderator: Option<String>,
        reason: Option<String>,
    },
    UserUnbanned { channel_id: u64, username: String, moderator: Option<String> },
    Cleared { channel_id: u64 },
    /// Something a viewer did for the channel: a reward, a subscription, gifts, KICKs or a raid.
    Activity { channel_id: u64, activity: Activity },
    Pinned { channel_id: u64, pin: Pin },
    Modes { channel_id: u64, chat_modes: ChatModes },
    Status { channel_id: u64, state: ChatState },
    Live { channel_id: u64, live: bool },
    Host { channel_id: u64, slug: String, name: String },
}

impl RealtimeEvent {
    /// The Tauri event name from the contract.
    pub fn name(&self) -> &'static str {
        match self {
            Self::Message { .. } => "chat:message",
            Self::Deleted { .. } => "chat:deleted",
            Self::Withheld { .. } => "chat:withheld",
            Self::UserBanned { .. } => "chat:userBanned",
            Self::UserUnbanned { .. } => "chat:userUnbanned",
            Self::Cleared { .. } => "chat:cleared",
            Self::Activity { .. } => "chat:activity",
            Self::Pinned { .. } => "chat:pinned",
            Self::Modes { .. } => "chat:modes",
            Self::Status { .. } => "chat:status",
            Self::Live { .. } => "channel:live",
            Self::Host { .. } => "channel:host",
        }
    }

    /// The event payload from the contract.
    pub fn payload(&self) -> Value {
        match self {
            Self::Message { channel_id, message } => json!({ "channelId": channel_id, "message": message }),
            Self::Deleted { channel_id, message_id, automatic, rules } => {
                json!({ "channelId": channel_id, "messageId": message_id, "automatic": automatic, "rules": rules })
            }
            Self::Withheld { channel_id, client_ref } => json!({ "channelId": channel_id, "clientRef": client_ref }),
            Self::UserBanned { channel_id, username, permanent, expires_at, minutes, moderator, reason } => json!({
                "channelId": channel_id, "username": username, "permanent": permanent,
                "expiresAt": expires_at, "minutes": minutes, "moderator": moderator,
                "reason": reason,
            }),
            Self::UserUnbanned { channel_id, username, moderator } => {
                json!({ "channelId": channel_id, "username": username, "moderator": moderator })
            }
            Self::Cleared { channel_id } => json!({ "channelId": channel_id }),
            Self::Activity { channel_id, activity } => json!({ "channelId": channel_id, "activity": activity }),
            Self::Pinned { channel_id, pin } => {
                json!({ "channelId": channel_id, "message": pin.message, "finishAt": pin.finish_at })
            }
            Self::Modes { channel_id, chat_modes } => json!({ "channelId": channel_id, "chatModes": chat_modes }),
            Self::Status { channel_id, state } => json!({ "channelId": channel_id, "state": state }),
            Self::Live { channel_id, live } => json!({ "channelId": channel_id, "live": live }),
            Self::Host { channel_id, slug, name } => {
                json!({ "channelId": channel_id, "target": { "slug": slug, "name": name } })
            }
        }
    }
}

/// Receives every realtime event; called from the realtime task.
pub type EventSink = Arc<dyn Fn(RealtimeEvent) + Send + Sync>;

enum Command {
    Join { channel_id: u64, chatroom_id: u64 },
    Leave { channel_id: u64 },
    LeaveAll,
    Staff { channel_id: u64, staff: bool },
    Viewer { user_id: Option<u64> },
    SessionChanged,
}

/// Handle to the realtime task. Dropping every handle stops the task.
#[derive(Clone)]
pub struct Realtime {
    commands: mpsc::UnboundedSender<Command>,
}

impl Realtime {
    /// Returns the handle and the task to spawn on a tokio runtime.
    pub fn new(kick: Arc<Kick>, sink: EventSink) -> (Self, impl Future<Output = ()> + Send + 'static) {
        let (commands, receiver) = mpsc::unbounded_channel();
        let driver = Driver {
            kick,
            sink,
            commands: receiver,
            chats: BTreeMap::new(),
            staff: HashSet::new(),
            viewer: None,
            states: HashMap::new(),
            client_id: new_client_id(),
            failures: 0,
            terminal_streak: 0,
            attempted: false,
        };
        (Self { commands }, driver.run())
    }

    /// Joins a chat (idempotent; a new chatroom id for the same channel moves the subscription).
    pub fn join(&self, channel_id: u64, chatroom_id: u64) {
        let _ = self.commands.send(Command::Join { channel_id, chatroom_id });
    }

    pub fn leave(&self, channel_id: u64) {
        let _ = self.commands.send(Command::Leave { channel_id });
    }

    /// Whether the viewer runs or moderates a channel. Kick names new followers only to them.
    pub fn staff(&self, channel_id: u64, staff: bool) {
        let _ = self.commands.send(Command::Staff { channel_id, staff });
    }

    /// Who is signed in. Kick reports messages it withheld on a feed of the viewer's own.
    pub fn viewer(&self, user_id: Option<u64>) {
        let _ = self.commands.send(Command::Viewer { user_id });
    }

    /// Leaves every chat (the UI that joined them is gone, e.g. the page reloaded).
    pub fn leave_all(&self) {
        let _ = self.commands.send(Command::LeaveAll);
    }

    /// The kick.com session changed: reconnect as a new client with the new identity.
    pub fn session_changed(&self) {
        let _ = self.commands.send(Command::SessionChanged);
    }
}

fn new_client_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// The five feeds kick.com's page joins for one chat.
fn feeds(channel_id: u64, chatroom_id: u64) -> [String; 5] {
    [
        format!("chatrooms.{chatroom_id}.v2"),
        format!("chatrooms.{chatroom_id}"),
        format!("chatroom_{chatroom_id}"),
        format!("channel.{channel_id}"),
        format!("channel_{channel_id}"),
    ]
}

/// A feed that needs a token Kick signs for this session.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Private {
    /// A channel's own events, only for its staff.
    Staff(u64),
    /// The viewer's own events, whatever channel they are about.
    Viewer(u64),
}

impl Private {
    fn feed(self) -> String {
        match self {
            Self::Staff(channel_id) => format!("private-channel_{channel_id}"),
            Self::Viewer(user_id) => format!("private-{user_id}"),
        }
    }

    fn parse(feed: &str) -> Option<Self> {
        let name = feed.strip_prefix("private-")?;
        match name.strip_prefix("channel_") {
            Some(id) => id.parse().ok().map(Self::Staff),
            None => name.parse().ok().map(Self::Viewer),
        }
    }

    /// What the feed is filed under; the viewer's belongs to no channel, so leaving one keeps it.
    fn channel(self) -> u64 {
        match self {
            Self::Staff(channel_id) => channel_id,
            Self::Viewer(_) => 0,
        }
    }
}

/// Centrifugo's disconnect codes 3500–3999 and 4500–4999 mean "don't reconnect as before".
fn is_terminal(code: u16) -> bool {
    (3500..=3999).contains(&code) || (4500..=4999).contains(&code)
}

#[derive(Debug)]
enum Failure {
    /// Reconnect after the ordinary backoff.
    Retry,
    /// Kick refused this client: wait longer and come back as a new client.
    Terminal,
}

enum Outcome {
    Shutdown,
    /// Every chat was left; the connection was closed.
    Idle,
    /// Reconnect now (session changed).
    Restart,
    Failed(Failure),
}

enum Pending {
    Subscribe { feed: String },
    PrivateRefresh { feed: Private },
    Refresh,
    Unsubscribe,
}

struct Conn {
    ws: Ws,
    next_id: u64,
    pending: HashMap<u64, Pending>,
    /// Subscribed (or subscribing) feed → channel id.
    feeds: HashMap<String, u64>,
    /// Feeds the server already asked us to resubscribe once (unsub 2500–2999).
    resubscribed: HashSet<String>,
    pong: bool,
    ping_window: Option<Duration>,
    last_frame: Instant,
    refresh_at: Option<Instant>,
    refreshing: bool,
    private_tokens: mpsc::UnboundedSender<(Private, String)>,
}

impl Conn {
    async fn send(&mut self, commands: &[Value]) -> std::result::Result<(), Failure> {
        let text = commands.iter().map(Value::to_string).collect::<Vec<_>>().join("\n");
        timeout(STEP_TIMEOUT, self.ws.send(Message::text(text))).await.map_err(|_| Failure::Retry)?.map_err(|err| {
            log::warn!("realtime send failed: {err}");
            Failure::Retry
        })
    }

    fn command(&mut self, pending: Pending, body: Value) -> Value {
        let id = self.next_id;
        self.next_id += 1;
        self.pending.insert(id, pending);
        let mut command = body;
        command["id"] = json!(id);
        command
    }

    fn subscribe_commands(&mut self, channel_id: u64, chatroom_id: u64) -> Vec<Value> {
        feeds(channel_id, chatroom_id)
            .into_iter()
            .map(|feed| {
                self.feeds.insert(feed.clone(), channel_id);
                let body = json!({ "subscribe": { "channel": feed } });
                self.command(Pending::Subscribe { feed }, body)
            })
            .collect()
    }

    fn unsubscribe_commands(&mut self, channel_id: u64) -> Vec<Value> {
        let gone: Vec<String> = self.feeds.iter().filter(|(_, c)| **c == channel_id).map(|(f, _)| f.clone()).collect();
        gone.into_iter()
            .map(|feed| {
                self.feeds.remove(&feed);
                self.resubscribed.remove(&feed);
                self.command(Pending::Unsubscribe, json!({ "unsubscribe": { "channel": feed } }))
            })
            .collect()
    }

    fn schedule_refresh(&mut self, expires: bool, ttl: Option<u64>) {
        self.refresh_at = match (expires, ttl) {
            (true, Some(ttl)) => {
                let ttl = Duration::from_secs(ttl);
                Some(Instant::now() + ttl.saturating_sub(REFRESH_MARGIN).max(Duration::from_secs(5)))
            }
            _ => None,
        };
    }

    async fn close(mut self) {
        let frame = CloseFrame { code: CloseCode::Normal, reason: "".into() };
        let _ = timeout(Duration::from_secs(2), self.ws.close(Some(frame))).await;
    }
}

struct Driver {
    kick: Arc<Kick>,
    sink: EventSink,
    commands: mpsc::UnboundedReceiver<Command>,
    /// Joined chats: channel id → chatroom id.
    chats: BTreeMap<u64, u64>,
    /// Channels the viewer runs or moderates, joined or not.
    staff: HashSet<u64>,
    /// The signed-in viewer's user id.
    viewer: Option<u64>,
    /// Last state announced per chat.
    states: HashMap<u64, ChatState>,
    client_id: String,
    failures: u32,
    terminal_streak: u32,
    /// Whether a connection was attempted since the chats were last empty.
    attempted: bool,
}

impl Driver {
    async fn run(mut self) {
        loop {
            if self.chats.is_empty() {
                self.attempted = false;
                self.failures = 0;
                match self.commands.recv().await {
                    None => return,
                    Some(command) => {
                        self.apply_offline(command);
                        continue;
                    }
                }
            }
            let state = if self.attempted { ChatState::Reconnecting } else { ChatState::Connecting };
            self.announce_all(state);
            self.attempted = true;
            match self.connection().await {
                Outcome::Shutdown => return,
                Outcome::Idle => {
                    self.failures = 0;
                    self.terminal_streak = 0;
                }
                Outcome::Restart => {
                    self.client_id = new_client_id();
                    self.failures = 0;
                }
                Outcome::Failed(failure) => {
                    let delay = match failure {
                        Failure::Retry => {
                            self.failures += 1;
                            backoff(BACKOFF_MIN, BACKOFF_MAX, self.failures)
                        }
                        Failure::Terminal => {
                            self.terminal_streak += 1;
                            self.failures += 1;
                            self.client_id = new_client_id();
                            backoff(TERMINAL_MIN, TERMINAL_MAX, self.terminal_streak)
                        }
                    };
                    let waiting = if matches!(failure, Failure::Terminal) || self.failures >= OFFLINE_AFTER {
                        ChatState::Offline
                    } else {
                        ChatState::Reconnecting
                    };
                    self.announce_all(waiting);
                    if !self.wait(delay, waiting).await {
                        return;
                    }
                }
            }
        }
    }

    /// Waits out a backoff while still taking commands. `false` means shut down.
    async fn wait(&mut self, delay: Duration, waiting: ChatState) -> bool {
        let until = Instant::now() + delay;
        loop {
            tokio::select! {
                _ = sleep_until(until) => return true,
                command = self.commands.recv() => match command {
                    None => return false,
                    Some(Command::SessionChanged) => {
                        self.client_id = new_client_id();
                        return true;
                    }
                    Some(command) => {
                        if let Some(channel_id) = self.apply_offline(command) {
                            // Announce even a repeated join, so the chat view learns the state again.
                            self.states.remove(&channel_id);
                            self.announce(channel_id, waiting);
                        }
                        if self.chats.is_empty() {
                            return true;
                        }
                    }
                },
            }
        }
    }

    /// Applies a command while no connection is up; returns the joined channel once a connection was attempted.
    fn apply_offline(&mut self, command: Command) -> Option<u64> {
        match command {
            Command::Join { channel_id, chatroom_id } => {
                self.chats.insert(channel_id, chatroom_id);
                self.attempted.then_some(channel_id)
            }
            Command::Leave { channel_id } => {
                self.chats.remove(&channel_id);
                self.states.remove(&channel_id);
                None
            }
            Command::LeaveAll => {
                self.chats.clear();
                self.states.clear();
                None
            }
            Command::Staff { channel_id, staff } => {
                self.set_staff(channel_id, staff);
                None
            }
            Command::Viewer { user_id } => {
                self.viewer = user_id;
                None
            }
            Command::SessionChanged => None,
        }
    }

    fn set_staff(&mut self, channel_id: u64, staff: bool) {
        if staff {
            self.staff.insert(channel_id);
        } else {
            self.staff.remove(&channel_id);
        }
    }

    fn wants(&self, feed: Private) -> bool {
        match feed {
            Private::Staff(channel_id) => self.staff.contains(&channel_id) && self.chats.contains_key(&channel_id),
            Private::Viewer(user_id) => self.viewer == Some(user_id),
        }
    }

    /// Asks for the token of a private feed; `connection` subscribes, or renews, once it is here.
    fn request_token(&self, conn: &Conn, feed: Private, after: Duration) {
        if !self.wants(feed) {
            return;
        }
        let kick = self.kick.clone();
        let tx = conn.private_tokens.clone();
        tokio::spawn(async move {
            tokio::select! {
                _ = tx.closed() => return,
                _ = tokio::time::sleep(after) => {}
            }
            match private_token(&kick, feed).await {
                Ok(token) => {
                    let _ = tx.send((feed, token));
                }
                Err(err) => log::info!("no token for {feed:?}: {err}"),
            }
        });
    }

    fn emit(&self, event: RealtimeEvent) {
        (self.sink)(event);
    }

    fn announce(&mut self, channel_id: u64, state: ChatState) {
        if self.states.insert(channel_id, state) != Some(state) {
            self.emit(RealtimeEvent::Status { channel_id, state });
        }
    }

    fn announce_all(&mut self, state: ChatState) {
        let ids: Vec<u64> = self.chats.keys().copied().collect();
        for channel_id in ids {
            self.announce(channel_id, state);
        }
    }

    async fn connection(&mut self) -> Outcome {
        let (private_tx, mut private_rx) = mpsc::unbounded_channel();
        let mut conn = match self.connect(private_tx).await {
            Ok(conn) => conn,
            Err(failure) => return Outcome::Failed(failure),
        };
        let chats: Vec<(u64, u64)> = self.chats.iter().map(|(c, r)| (*c, *r)).collect();
        let mut subscribe = Vec::new();
        for (channel_id, chatroom_id) in chats {
            subscribe.extend(conn.subscribe_commands(channel_id, chatroom_id));
            self.request_token(&conn, Private::Staff(channel_id), Duration::ZERO);
        }
        if let Some(user_id) = self.viewer {
            self.request_token(&conn, Private::Viewer(user_id), Duration::ZERO);
        }
        if let Err(failure) = conn.send(&subscribe).await {
            return Outcome::Failed(failure);
        }
        let (refresh_tx, mut refresh_rx) = mpsc::unbounded_channel::<Result<String>>();
        loop {
            let liveness = conn.ping_window.map(|w| conn.last_frame + w);
            let refresh_due = conn.refresh_at.filter(|_| !conn.refreshing);
            tokio::select! {
                frame = conn.ws.next() => {
                    conn.last_frame = Instant::now();
                    match frame {
                        None => return Outcome::Failed(Failure::Retry),
                        Some(Err(err)) => {
                            log::info!("realtime connection lost: {err}");
                            return Outcome::Failed(Failure::Retry);
                        }
                        Some(Ok(Message::Text(text))) => {
                            for line in text.as_str().lines().filter(|l| !l.trim().is_empty()) {
                                if let Err(failure) = self.handle_line(&mut conn, line).await {
                                    conn.close().await;
                                    return Outcome::Failed(failure);
                                }
                            }
                        }
                        Some(Ok(Message::Close(frame))) => {
                            let code = frame.map(|f| u16::from(f.code)).unwrap_or(0);
                            log::info!("realtime closed by server with code {code}");
                            return Outcome::Failed(if is_terminal(code) { Failure::Terminal } else { Failure::Retry });
                        }
                        Some(Ok(_)) => {}
                    }
                }
                command = self.commands.recv() => match command {
                    None => {
                        conn.close().await;
                        return Outcome::Shutdown;
                    }
                    Some(Command::SessionChanged) => {
                        conn.close().await;
                        return Outcome::Restart;
                    }
                    Some(Command::LeaveAll) => {
                        self.chats.clear();
                        self.states.clear();
                        conn.close().await;
                        return Outcome::Idle;
                    }
                    Some(Command::Join { channel_id, chatroom_id }) => {
                        let previous = self.chats.insert(channel_id, chatroom_id);
                        if previous == Some(chatroom_id) {
                            // A repeated join (e.g. the chat view remounted) learns the current state again.
                            if let Some(state) = self.states.get(&channel_id).copied() {
                                self.emit(RealtimeEvent::Status { channel_id, state });
                            }
                            continue;
                        }
                        let mut commands = if previous.is_some() { conn.unsubscribe_commands(channel_id) } else { Vec::new() };
                        commands.extend(conn.subscribe_commands(channel_id, chatroom_id));
                        self.states.remove(&channel_id);
                        self.announce(channel_id, ChatState::Connecting);
                        if let Err(failure) = conn.send(&commands).await {
                            return Outcome::Failed(failure);
                        }
                        self.request_token(&conn, Private::Staff(channel_id), Duration::ZERO);
                    }
                    Some(Command::Viewer { user_id }) => {
                        self.viewer = user_id;
                        if let Some(feed) = user_id.map(Private::Viewer)
                            && !conn.feeds.contains_key(&feed.feed())
                        {
                            self.request_token(&conn, feed, Duration::ZERO);
                        }
                    }
                    Some(Command::Staff { channel_id, staff }) => {
                        self.set_staff(channel_id, staff);
                        if !conn.feeds.contains_key(&Private::Staff(channel_id).feed()) {
                            self.request_token(&conn, Private::Staff(channel_id), Duration::ZERO);
                        }
                    }
                    Some(Command::Leave { channel_id }) => {
                        if self.chats.remove(&channel_id).is_none() {
                            continue;
                        }
                        self.states.remove(&channel_id);
                        if self.chats.is_empty() {
                            conn.close().await;
                            return Outcome::Idle;
                        }
                        let commands = conn.unsubscribe_commands(channel_id);
                        if let Err(failure) = conn.send(&commands).await {
                            return Outcome::Failed(failure);
                        }
                    }
                },
                Some((private, token)) = private_rx.recv() => {
                    if !self.wants(private) {
                        continue;
                    }
                    let feed = private.feed();
                    let command = if conn.feeds.insert(feed.clone(), private.channel()).is_some() {
                        let body = json!({ "sub_refresh": { "channel": feed, "token": token } });
                        conn.command(Pending::PrivateRefresh { feed: private }, body)
                    } else {
                        let body = json!({ "subscribe": { "channel": feed, "token": token } });
                        conn.command(Pending::Subscribe { feed }, body)
                    };
                    if let Err(failure) = conn.send(&[command]).await {
                        return Outcome::Failed(failure);
                    }
                }
                _ = sleep_until(refresh_due.unwrap_or_else(Instant::now)), if refresh_due.is_some() => {
                    conn.refreshing = true;
                    let kick = self.kick.clone();
                    let client_id = self.client_id.clone();
                    let tx = refresh_tx.clone();
                    tokio::spawn(async move {
                        let _ = tx.send(connection_token(&kick, &client_id).await);
                    });
                }
                token = refresh_rx.recv() => {
                    conn.refreshing = false;
                    match token {
                        Some(Ok(token)) => {
                            let command = conn.command(Pending::Refresh, json!({ "refresh": { "token": token } }));
                            if let Err(failure) = conn.send(&[command]).await {
                                return Outcome::Failed(failure);
                            }
                            conn.refresh_at = None;
                        }
                        Some(Err(err)) => {
                            log::warn!("realtime token refresh failed: {err}");
                            // Try again shortly; the old token still has its margin.
                            conn.refresh_at = Some(Instant::now() + Duration::from_secs(10));
                        }
                        None => {}
                    }
                }
                _ = sleep_until(liveness.unwrap_or_else(Instant::now)), if liveness.is_some() => {
                    log::info!("realtime connection went quiet; reconnecting");
                    conn.close().await;
                    return Outcome::Failed(Failure::Retry);
                }
            }
        }
    }

    async fn connect(&mut self, private_tokens: mpsc::UnboundedSender<(Private, String)>) -> std::result::Result<Conn, Failure> {
        let channel_id = *self.chats.keys().next().ok_or(Failure::Retry)?;
        let url = connection_url(&self.kick, channel_id, &self.client_id).await.map_err(|err| {
            log::warn!("realtime connection request failed: {err}");
            failure_of(&err)
        })?;
        let token = connection_token(&self.kick, &self.client_id).await.map_err(|err| {
            log::warn!("realtime token request failed: {err}");
            failure_of(&err)
        })?;

        let mut request = url.as_str().into_client_request().map_err(|_| Failure::Retry)?;
        // Kick's realtime server refuses any other Origin (403).
        request.headers_mut().insert("Origin", HeaderValue::from_static("https://kick.com"));
        request.headers_mut().insert("User-Agent", HeaderValue::from_static("Mozilla/5.0"));
        let (ws, _) = timeout(STEP_TIMEOUT, crate::net::websocket(request))
            .await
            .map_err(|_| Failure::Retry)?
            .map_err(|err| {
                log::warn!("realtime websocket failed: {}", describe_ws_error(&err));
                Failure::Retry
            })?;

        let mut conn = Conn {
            ws,
            next_id: 2,
            pending: HashMap::new(),
            feeds: HashMap::new(),
            resubscribed: HashSet::new(),
            pong: false,
            ping_window: None,
            last_frame: Instant::now(),
            refresh_at: None,
            refreshing: false,
            private_tokens,
        };
        conn.send(&[json!({ "id": 1, "connect": { "token": token, "name": "js" } })]).await?;

        let deadline = Instant::now() + STEP_TIMEOUT;
        loop {
            let frame = timeout(deadline.saturating_duration_since(Instant::now()), conn.ws.next())
                .await
                .map_err(|_| Failure::Retry)?;
            let text = match frame {
                Some(Ok(Message::Text(text))) => text,
                Some(Ok(Message::Close(frame))) => {
                    let code = frame.map(|f| u16::from(f.code)).unwrap_or(0);
                    return Err(if is_terminal(code) { Failure::Terminal } else { Failure::Retry });
                }
                Some(Ok(_)) => continue,
                Some(Err(_)) | None => return Err(Failure::Retry),
            };
            for line in text.as_str().lines() {
                let Ok(reply) = serde_json::from_str::<Value>(line) else { continue };
                if u64_at(&reply, "/id") != Some(1) {
                    continue;
                }
                if let Some(error) = reply.get("error") {
                    log::warn!("realtime connect refused: {}", error);
                    return Err(command_failure(error));
                }
                let connect = at(&reply, "/connect");
                conn.pong = bool_at(connect, "/pong");
                // The server pings every `ping` seconds; silence beyond two intervals means a dead link.
                conn.ping_window = u64_at(connect, "/ping").filter(|p| *p > 0).map(|p| Duration::from_secs(p * 2 + 5));
                conn.schedule_refresh(bool_at(connect, "/expires"), u64_at(connect, "/ttl"));
                conn.last_frame = Instant::now();
                return Ok(conn);
            }
        }
    }

    fn renew_token(&self, conn: &Conn, feed: Private, granted: &Value) {
        if let (true, Some(ttl)) = (bool_at(granted, "/expires"), u64_at(granted, "/ttl")) {
            self.request_token(conn, feed, Duration::from_secs(ttl).saturating_sub(REFRESH_MARGIN).max(Duration::from_secs(5)));
        }
    }

    async fn handle_line(&mut self, conn: &mut Conn, line: &str) -> std::result::Result<(), Failure> {
        let Ok(frame) = serde_json::from_str::<Value>(line) else {
            log::warn!("realtime frame is not JSON");
            return Ok(());
        };
        // Server ping: an empty object.
        if frame.as_object().is_some_and(|o| o.is_empty()) {
            if conn.pong {
                conn.send(&[json!({})]).await?;
            }
            return Ok(());
        }
        if let Some(id) = u64_at(&frame, "/id") {
            return self.handle_reply(conn, id, &frame).await;
        }
        let push = at(&frame, "/push");
        let Some(feed) = str_at(push, "/channel") else { return Ok(()) };
        if push.get("pub").is_some() {
            if let Some(&channel_id) = conn.feeds.get(&feed) {
                for event in map_publication(channel_id, &feed, at(push, "/pub/data")) {
                    self.emit(event);
                }
            }
        } else if let Some(disconnect) = push.get("disconnect") {
            let code = u64_at(disconnect, "/code").unwrap_or(0) as u16;
            log::info!("realtime disconnect pushed with code {code}");
            return Err(if is_terminal(code) { Failure::Terminal } else { Failure::Retry });
        } else if let Some(unsub) = push.get("unsub") {
            let code = u64_at(unsub, "/code").unwrap_or(0);
            if let Some(&channel_id) = conn.feeds.get(&feed) {
                if let Some(private) = Private::parse(&feed) {
                    // Its token is spent; a new one also says whether the viewer may still read it.
                    conn.feeds.remove(&feed);
                    if (2500..=2999).contains(&code) && conn.resubscribed.insert(feed) {
                        self.request_token(conn, private, Duration::from_secs(1));
                    }
                    return Ok(());
                }
                // 2500–2999: the server asks us to subscribe again. Do it once; a second ask reconnects.
                if (2500..=2999).contains(&code) {
                    if !conn.resubscribed.insert(feed.clone()) {
                        return Err(Failure::Retry);
                    }
                    let command = conn.command(Pending::Subscribe { feed: feed.clone() }, json!({ "subscribe": { "channel": feed } }));
                    conn.send(&[command]).await?;
                } else {
                    conn.feeds.remove(&feed);
                    log::info!("realtime feed of channel {channel_id} unsubscribed by the server ({code})");
                }
            }
        }
        Ok(())
    }

    async fn handle_reply(&mut self, conn: &mut Conn, id: u64, reply: &Value) -> std::result::Result<(), Failure> {
        let Some(pending) = conn.pending.remove(&id) else { return Ok(()) };
        let error = reply.get("error");
        match pending {
            Pending::Subscribe { feed } => {
                let Some(&channel_id) = conn.feeds.get(&feed) else { return Ok(()) };
                if let Some(error) = error {
                    if is_retryable(error) && !feed.starts_with("private-") {
                        return Err(Failure::Retry);
                    }
                    // A refused feed (e.g. 103 permission denied) leaves the others running.
                    log::warn!("realtime feed of channel {channel_id} refused: {error}");
                    conn.feeds.remove(&feed);
                    return Ok(());
                }
                if let Some(private) = Private::parse(&feed) {
                    self.renew_token(conn, private, at(reply, "/subscribe"));
                    if let Private::Viewer(_) = private {
                        log::info!("listening for withheld messages");
                    }
                }
                if feed.ends_with(".v2") {
                    self.failures = 0;
                    self.terminal_streak = 0;
                    self.announce(channel_id, ChatState::Connected);
                }
            }
            Pending::PrivateRefresh { feed } => {
                if let Some(error) = error {
                    log::info!("{feed:?} not renewed: {error}");
                    conn.feeds.remove(&feed.feed());
                } else {
                    self.renew_token(conn, feed, at(reply, "/sub_refresh"));
                }
            }
            Pending::Refresh => {
                if let Some(error) = error {
                    log::warn!("realtime token refresh refused: {error}");
                    return Err(command_failure(error));
                }
                let refresh = at(reply, "/refresh");
                conn.schedule_refresh(bool_at(refresh, "/expires"), u64_at(refresh, "/ttl"));
            }
            Pending::Unsubscribe => {}
        }
        Ok(())
    }
}

/// 109 (token expired), `temporary` errors and transport errors are worth an ordinary retry.
fn is_retryable(error: &Value) -> bool {
    u64_at(error, "/code") == Some(109) || bool_at(error, "/temporary")
}

fn command_failure(error: &Value) -> Failure {
    if is_retryable(error) { Failure::Retry } else { Failure::Terminal }
}

fn failure_of(err: &ApiError) -> Failure {
    match err.kind {
        // Kick refusing this client outright: back off like a terminal close.
        ErrorKind::Blocked | ErrorKind::RateLimited => Failure::Terminal,
        _ => Failure::Retry,
    }
}

fn describe_ws_error(err: &tungstenite::Error) -> String {
    match err {
        tungstenite::Error::Http(response) => format!("HTTP {}", response.status()),
        other => other.to_string(),
    }
}

/// Exponential backoff with ±20 % jitter.
fn backoff(min: Duration, max: Duration, attempt: u32) -> Duration {
    let exp = min.saturating_mul(1u32 << attempt.saturating_sub(1).min(16)).min(max);
    let jitter = 0.8 + fastrand::f64() * 0.4;
    exp.mul_f64(jitter)
}

async fn connection_url(kick: &Kick, channel_id: u64, client_id: &str) -> Result<String> {
    let body = json!({
        "client": { "id": client_id, "type": "web" },
        "capabilities": { "accepted_providers": [{ "provider": "centrifugo" }] },
    });
    let url = format!("{WEB}/api/v1/realtime/channels/{channel_id}/chat/connection");
    let session = kick.session();
    let v = kick.http.send(Method::POST, &url, Some(&body), session.as_deref()).await;
    let v = match v {
        // A lapsed session must not cost the viewer the chat: continue as a guest.
        Err(err) if err.kind == ErrorKind::Unauthorized && session.is_some() => {
            kick.http.send(Method::POST, &url, Some(&body), None).await?
        }
        other => other?,
    };
    at(&v, "/data/connections")
        .as_array()
        .into_iter()
        .flatten()
        .find(|c| str_at(c, "/provider").as_deref() == Some("centrifugo"))
        .and_then(|c| str_at(c, "/credentials/url"))
        .filter(|u| u.starts_with("wss://"))
        .ok_or_else(|| ApiError::internal("no centrifugo connection offered"))
}

/// A connection JWT for `client_id`: the viewer's own when signed in, a guest's otherwise.
async fn connection_token(kick: &Kick, client_id: &str) -> Result<String> {
    let body = json!({ "client_id": client_id });
    let url = format!("{WEB}/api/v1/realtime/auth/connection");
    let session = kick.session();
    let v = match kick.http.send(Method::POST, &url, Some(&body), session.as_deref()).await {
        Err(err) if err.kind == ErrorKind::Unauthorized && session.is_some() => {
            kick.http.send(Method::POST, &url, Some(&body), None).await?
        }
        other => other?,
    };
    str_at(&v, "/data/token").ok_or_else(|| ApiError::internal("no realtime token"))
}

async fn private_token(kick: &Kick, feed: Private) -> Result<String> {
    let session = kick.require_session()?;
    let body = json!({ "channel": feed.feed() });
    let v = kick.http.send(Method::POST, &format!("{WEB}/api/v1/realtime/auth/channel"), Some(&body), Some(&session)).await?;
    str_at(&v, "/data/token").ok_or_else(|| ApiError::internal("no feed token"))
}

/// Maps one publication to contract events. Kick's envelope is `{event, data}` with `data` a JSON string.
pub(crate) fn map_publication(channel_id: u64, feed: &str, envelope: &Value) -> Vec<RealtimeEvent> {
    let envelope = json_of(envelope);
    let Some(event) = str_at(&envelope, "/event") else { return Vec::new() };
    let event = event.rsplit('\\').next().unwrap_or(&event).to_owned();
    let data = json_of(at(&envelope, "/data"));
    let is_chat_feed = feed.ends_with(".v2");
    let event = match event.as_str() {
        "ChatMessageEvent" if is_chat_feed => map_message(&data).map(|message| RealtimeEvent::Message { channel_id, message }),
        "MessageDeletedEvent" => {
            str_at(&data, "/message/id").map(|message_id| RealtimeEvent::Deleted {
                channel_id,
                message_id,
                automatic: bool_at(&data, "/aiModerated"),
                rules: at(&data, "/violatedRules").as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect(),
            })
        }
        // The feed is the viewer's; the event names its channel.
        "ChatMessageModerated" if feed.starts_with("private-") => u64_at(&data, "/channel_id")
            .zip(str_at(&data, "/client_ref"))
            .map(|(channel_id, client_ref)| RealtimeEvent::Withheld { channel_id, client_ref }),
        "UserBannedEvent" => str_at(&data, "/user/username").map(|username| RealtimeEvent::UserBanned {
            channel_id,
            username,
            permanent: bool_at(&data, "/permanent"),
            expires_at: time_at(&data, "/expires_at"),
            minutes: u64_at(&data, "/duration").filter(|m| *m > 0),
            moderator: str_at(&data, "/banned_by/username"),
            reason: str_at(&data, "/reason"),
        }),
        "UserUnbannedEvent" => str_at(&data, "/user/username").map(|username| RealtimeEvent::UserUnbanned {
            channel_id,
            username,
            moderator: str_at(&data, "/unbanned_by/username"),
        }),
        "ChatroomClearEvent" => Some(RealtimeEvent::Cleared { channel_id }),
        "PinnedMessageCreatedEvent" => {
            let message = map_message(at(&data, "/message"));
            // kick.com reads `duration` as minutes from now.
            let finish_at = time_at(&data, "/finish_at").or_else(|| {
                u64_at(&data, "/duration")
                    .filter(|m| *m > 0)
                    .map(|m| iso(chrono::Utc::now() + chrono::Duration::minutes(m.min(525_600) as i64)))
            });
            message.map(|message| RealtimeEvent::Pinned { channel_id, pin: Pin { message: Some(message), finish_at } })
        }
        "PinnedMessageDeletedEvent" => Some(RealtimeEvent::Pinned { channel_id, pin: Pin { message: None, finish_at: None } }),
        "ChatroomUpdatedEvent" => Some(RealtimeEvent::Modes { channel_id, chat_modes: map_chatroom_updated(&data) }),
        "ChatSettingsChanged" => {
            let settings = at(&data, "/settings");
            let same_channel = u64_at(settings, "/channel_id").is_none_or(|id| id == channel_id);
            (settings.is_object() && same_channel)
                .then(|| RealtimeEvent::Modes { channel_id, chat_modes: map_chat_settings(settings) })
        }
        "StreamerIsLive" => Some(RealtimeEvent::Live { channel_id, live: true }),
        "StopStreamBroadcast" => Some(RealtimeEvent::Live { channel_id, live: false }),
        "ChatMoveToSupportedChannelEvent" => {
            let slug = str_at(&data, "/hosted/slug").or_else(|| str_at(&data, "/slug"));
            slug.map(|slug| RealtimeEvent::Host {
                channel_id,
                name: str_at(&data, "/hosted/username").unwrap_or_else(|| slug.clone()),
                slug,
            })
        }
        other => map_activity(other, feed, &data).map(|activity| RealtimeEvent::Activity { channel_id, activity }),
    };
    event.into_iter().collect()
}

/// The legacy `ChatroomUpdatedEvent`: `{slow_mode: {enabled, message_interval}, followers_mode: {enabled, min_duration}, …}`.
fn map_chatroom_updated(d: &Value) -> ChatModes {
    if at(d, "/slow_mode").is_object() {
        ChatModes {
            slow: bool_at(d, "/slow_mode/enabled").then(|| u64_at(d, "/slow_mode/message_interval").unwrap_or(0)),
            followers_only: bool_at(d, "/followers_mode/enabled").then(|| u64_at(d, "/followers_mode/min_duration").unwrap_or(0)),
            subscribers_only: bool_at(d, "/subscribers_mode/enabled"),
            emotes_only: bool_at(d, "/emotes_mode/enabled"),
        }
    } else {
        map_chat_modes_v2(d)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn publication(event: &str, data: Value) -> Value {
        json!({ "event": event, "data": data.to_string() })
    }

    #[test]
    fn terminal_codes() {
        assert!(is_terminal(3500) && is_terminal(3999) && is_terminal(4500) && is_terminal(4999));
        assert!(!is_terminal(3000) && !is_terminal(3005) && !is_terminal(4000) && !is_terminal(1006) && !is_terminal(0));
    }

    #[test]
    fn backoff_grows_and_caps() {
        for attempt in 1..20 {
            let d = backoff(BACKOFF_MIN, BACKOFF_MAX, attempt);
            assert!(d >= BACKOFF_MIN.mul_f64(0.8) && d <= BACKOFF_MAX.mul_f64(1.2));
        }
        assert!(backoff(BACKOFF_MIN, BACKOFF_MAX, 1) < Duration::from_millis(1300));
        assert!(backoff(BACKOFF_MIN, BACKOFF_MAX, 10) > Duration::from_secs(23));
    }

    #[test]
    fn activity_comes_once_from_its_own_feed() {
        let reward = json!({"reward_title": "İstek şarkı", "username": "Ada", "user_input": " Tarkan ", "reward_background_color": "#fff"});
        let seen = |feed: &str, event: &str, data: &Value| map_publication(7, feed, &publication(event, data.clone()));
        let got = seen("chatroom_1", "RewardRedeemedEvent", &reward);
        assert_eq!(got[0].name(), "chat:activity");
        assert_eq!(got[0].payload()["activity"], json!({"kind":"reward","user":"Ada","title":"İstek şarkı","text":"Tarkan","amount":null,"names":[]}));
        assert!(seen("chatrooms.1.v2", "RewardRedeemedEvent", &reward).is_empty());

        let gift = |chunk: u64| json!({"gifter_username":"Ada","gifted_usernames":["B","C"],"gifted_total":50,"chunk_details":{"chunk_index":chunk,"total_chunks":2}});
        assert_eq!(seen("chatroom_1", "GiftedSubscriptionsEvent", &gift(0))[0].payload()["activity"]["amount"], 50);
        assert!(seen("chatroom_1", "GiftedSubscriptionsEvent", &gift(1)).is_empty());

        let sub = |months: u64| json!({"username":"Ada","months":months});
        assert_eq!(seen("chatrooms.1.v2", "App\\Events\\SubscriptionEvent", &sub(1)).len(), 1);
        assert_eq!(seen("chatrooms.1.v2", "App\\Events\\SubscriptionEvent", &sub(1))[0].payload()["activity"]["kind"], "sub");
        let renewed = &seen("chatrooms.1.v2", "App\\Events\\SubscriptionEvent", &sub(5))[0].payload()["activity"];
        assert_eq!((&renewed["kind"], &renewed["amount"]), (&json!("resub"), &json!(5)));

        let follow = json!({"user":{"id":4,"username":"Ada"},"created_at":"2026-12-22T16:00:00Z"});
        assert_eq!(seen(&Private::Staff(7).feed(), "FollowerAdded", &follow)[0].payload()["activity"]["kind"], "follow");
        assert!(seen("channel_7", "FollowerAdded", &follow).is_empty());

        let raid = json!({"user":{"username":"Ada"},"message":{"numberOfViewers":120}});
        assert_eq!(seen("chatrooms.1", "App\\Events\\StreamHostedEvent", &raid)[0].payload()["activity"]["amount"], 120);
        let kicks = json!({"sender":{"username":"Ada"},"gift":{"name":"Hell Yeah","amount":500},"message":"gg"});
        assert_eq!(seen("channel_7", "KicksGifted", &kicks)[0].payload()["activity"]["title"], "Hell Yeah");
    }

    #[test]
    fn moderation_events() {
        let banned = map_publication(
            7,
            "chatrooms.1.v2",
            &publication(
                "App\\Events\\UserBannedEvent",
                json!({"id": "x", "user": {"id": 1, "username": "Troll", "slug": "troll"}, "banned_by": {}, "permanent": false, "duration": 5, "expires_at": "2026-12-18T02:00:00+00:00"}),
            ),
        );
        assert_eq!(
            banned,
            vec![RealtimeEvent::UserBanned {
                channel_id: 7,
                username: "Troll".into(),
                permanent: false,
                expires_at: Some("2026-12-18T02:00:00.000Z".into()),
                minutes: Some(5),
                moderator: None,
                reason: None,
            }]
        );
        let ban = map_publication(
            7,
            "chatrooms.7.v2",
            &publication("App\\Events\\UserBannedEvent", json!({
                "user": {"username": "Viewer"}, "permanent": true,
                "banned_by": {"username": "Mod"}, "reason": "Spam"
            })),
        );
        assert_eq!(ban[0].payload()["moderator"], "Mod");
        assert_eq!(ban[0].payload()["reason"], "Spam");
        assert_eq!(ban[0].payload()["permanent"], true);
        let unbanned = map_publication(
            7,
            "chatrooms.1.v2",
            &publication("App\\Events\\UserUnbannedEvent", json!({"id": "u", "user": {"username": "Troll"}, "unbanned_by": {"username": "Mod"}, "permanent": false})),
        );
        assert_eq!(unbanned, vec![RealtimeEvent::UserUnbanned { channel_id: 7, username: "Troll".into(), moderator: Some("Mod".into()) }]);
        assert_eq!(unbanned[0].payload(), json!({"channelId": 7, "username": "Troll", "moderator": "Mod"}));
        let deleted = map_publication(7, "chatrooms.1.v2", &publication("App\\Events\\MessageDeletedEvent", json!({"id": "d", "message": {"id": "m1"}, "aiModerated": true, "violatedRules": ["hate", "spam"]})));
        assert_eq!(deleted[0].payload(), json!({"channelId": 7, "messageId": "m1", "automatic": true, "rules": ["hate", "spam"]}));
        let by_hand = map_publication(7, "chatrooms.1.v2", &publication("App\\Events\\MessageDeletedEvent", json!({"id": "d", "message": {"id": "m2"}})));
        assert_eq!(by_hand[0].payload(), json!({"channelId": 7, "messageId": "m2", "automatic": false, "rules": []}));
        let cleared = map_publication(7, "chatrooms.1.v2", &publication("App\\Events\\ChatroomClearEvent", json!({"id": "c"})));
        assert_eq!(cleared, vec![RealtimeEvent::Cleared { channel_id: 7 }]);
        assert_eq!(cleared[0].payload(), json!({"channelId": 7}));
    }

    #[test]
    fn a_withheld_message_names_its_own_channel() {
        let event = publication("ChatMessageModerated", json!({"channel_id": 9, "client_ref": "r1"}));
        let told = map_publication(0, &Private::Viewer(42).feed(), &event);
        assert_eq!((told[0].name(), told[0].payload()), ("chat:withheld", json!({"channelId": 9, "clientRef": "r1"})));
        assert!(map_publication(7, "chatrooms.1.v2", &event).is_empty());
    }

    #[test]
    fn private_feeds_are_told_apart_by_name() {
        for feed in [Private::Staff(7), Private::Viewer(42)] {
            assert_eq!(Private::parse(&feed.feed()), Some(feed));
        }
        assert_eq!(Private::parse("chatrooms.7.v2"), None);
        assert_eq!(Private::parse("private-channelpoints-42"), None);
    }

    #[test]
    fn pins_live_host_and_modes() {
        let pin = map_publication(
            7,
            "chatrooms.1.v2",
            &publication(
                "App\\Events\\PinnedMessageCreatedEvent",
                json!({"message": {"id": "p", "content": "hi", "created_at": "2026-12-18T01:00:00Z", "sender": {"id": 1, "username": "Mod", "slug": "mod", "identity": {"color": "#fff", "badges": []}}}, "duration": "20", "pinnedBy": {}}),
            ),
        );
        let RealtimeEvent::Pinned { pin, .. } = &pin[0] else { panic!("not a pin") };
        assert_eq!(pin.message.as_ref().unwrap().id, "p");
        let finish = parse_time(pin.finish_at.as_deref().unwrap()).unwrap();
        let minutes = (finish - chrono::Utc::now()).num_minutes();
        assert!((19..=20).contains(&minutes));

        let unpin = map_publication(7, "chatrooms.1.v2", &publication("App\\Events\\PinnedMessageDeletedEvent", json!([])));
        assert_eq!(unpin[0].payload(), json!({"channelId": 7, "message": null, "finishAt": null}));

        assert_eq!(
            map_publication(7, "channel.7", &publication("App\\Events\\StreamerIsLive", json!({"livestream": {"id": 1}}))),
            vec![RealtimeEvent::Live { channel_id: 7, live: true }]
        );
        assert_eq!(
            map_publication(7, "channel.7", &publication("App\\Events\\StopStreamBroadcast", json!({"livestream": {"id": 1}}))),
            vec![RealtimeEvent::Live { channel_id: 7, live: false }]
        );
        let host = map_publication(
            7,
            "channel.7",
            &publication("App\\Events\\ChatMoveToSupportedChannelEvent", json!({"slug": "other", "hosted": {"id": 9, "slug": "other", "username": "Other", "viewers_count": 3}})),
        );
        assert_eq!(host[0].payload(), json!({"channelId": 7, "target": {"slug": "other", "name": "Other"}}));

        let modes = map_publication(
            7,
            "channel_7",
            &publication("ChatSettingsChanged", json!({"settings": {"channel_id": 7, "slow_mode": {"enabled": true, "duration_seconds": 10}, "followers_only_mode": {"enabled": false}, "subscribers_only_mode": {"enabled": true}, "emotes_only_mode": {"enabled": false}}})),
        );
        assert_eq!(
            modes[0].payload(),
            json!({"channelId": 7, "chatModes": {"slow": 10, "followersOnly": null, "subscribersOnly": true, "emotesOnly": false}})
        );
        let legacy = map_publication(
            7,
            "chatrooms.1.v2",
            &publication("App\\Events\\ChatroomUpdatedEvent", json!({"slow_mode": {"enabled": false, "message_interval": 5}, "followers_mode": {"enabled": true, "min_duration": 15}, "subscribers_mode": {"enabled": false}, "emotes_mode": {"enabled": true}})),
        );
        assert_eq!(legacy, vec![RealtimeEvent::Modes { channel_id: 7, chat_modes: ChatModes { slow: None, followers_only: Some(15), subscribers_only: false, emotes_only: true } }]);
    }

    /// Publications recorded from a live chat (`examples/record_realtime.rs`).
    #[test]
    fn chat_messages_from_recording() {
        let path = format!("{}/tests/fixtures/realtime.jsonl", env!("CARGO_MANIFEST_DIR"));
        let recording = std::fs::read_to_string(path).unwrap();
        let mut ids = HashSet::new();
        let mut replies = 0;
        for line in recording.lines().filter(|l| !l.is_empty()) {
            let frame: Value = serde_json::from_str(line).unwrap();
            let feed = str_at(&frame, "/push/channel").unwrap();
            let events = map_publication(669746, &feed, at(&frame, "/push/pub/data"));
            let [RealtimeEvent::Message { channel_id, message }] = events.as_slice() else { panic!("not one message: {line}") };
            assert_eq!(*channel_id, 669746);
            assert!(ids.insert(message.id.clone()), "duplicate message id");
            assert!(message.at.ends_with('Z') && !message.user.username.is_empty() && message.user.id > 0);
            assert!(!message.tokens.is_empty());
            if let Some(reply) = &message.reply_to {
                replies += 1;
                assert!(!reply.id.is_empty() && !reply.user.is_empty());
            }
        }
        assert!(ids.len() >= 10);
        assert!(replies > 0);
    }

    #[test]
    fn unknown_events_are_ignored() {
        assert!(map_publication(7, "chatroom_1", &publication("GiftedSubscriptionsEvent", json!({}))).is_empty());
        assert!(map_publication(7, "chatrooms.1.v2", &json!("not json")).is_empty());
    }

    #[test]
    fn status_payload() {
        let e = RealtimeEvent::Status { channel_id: 3, state: ChatState::Reconnecting };
        assert_eq!(e.name(), "chat:status");
        assert_eq!(e.payload(), json!({"channelId": 3, "state": "reconnecting"}));
    }
}

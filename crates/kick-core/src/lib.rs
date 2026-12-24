//! Kick data access: website API, realtime chat (Centrifugo), session-authenticated actions. UI-agnostic.
//!
//! Every type that crosses into the app is a contract type from `docs/CONTRACT.md` ([`types`]).
//! Signed playlist URLs and session tokens are never logged.

pub mod grab;
mod browse;
mod channel;
mod chat;
mod client;
mod error;
mod http;
mod identity;
mod media;
mod moderation;
pub mod net;
mod parse;
mod presence;
pub mod rewards;
mod realtime;
mod session;
mod studio;
mod titles;
pub mod types;

pub use client::{Kick, session_token_from_cookie};
pub use error::{ApiError, ErrorKind, Result};
pub use media::Media;
pub use presence::{Presence, PresenceStatus, Watching};
pub use session::{ChannelStanding, ViewerLevel};
pub use realtime::{ChatState, EventSink, Realtime, RealtimeEvent};

//! Proves kick-core against live Kick: `cargo run -p kick-core --example live -- [slug]`.
//! Without a slug it takes the most watched live channel. Never prints signed playlist URLs.

use std::sync::Arc;
use std::time::Duration;

use kick_core::types::Token;
use kick_core::{ChatState, Kick, Realtime, RealtimeEvent};
use tokio::sync::mpsc;

const WANTED_MESSAGES: usize = 10;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let kick = Arc::new(Kick::new()?);

    let page = kick.livestreams(None, None, None).await?;
    println!("livestreams: {} cards, top {} ({} viewers), next cursor {}", page.items.len(), page.items[0].slug, page.items[0].viewers, page.next_cursor.is_some());
    let page2 = kick.livestreams(None, None, page.next_cursor.as_deref()).await?;
    println!("livestreams page 2: {} cards, first {} ({} viewers)", page2.items.len(), page2.items[0].slug, page2.items[0].viewers);

    let categories = kick.categories_top().await?;
    println!("categories_top: {} — {}", categories.len(), categories.iter().take(5).map(|c| format!("{} ({})", c.name, c.viewers.unwrap_or(0))).collect::<Vec<_>>().join(", "));
    let filtered = kick.livestreams(Some(&categories[0].slug), Some("en"), None).await?;
    println!(
        "livestreams in {} / en: {} cards, all match: {}",
        categories[0].slug,
        filtered.items.len(),
        filtered.items.iter().all(|c| c.category.as_ref().is_some_and(|k| k.id == categories[0].id) && c.language.as_deref() == Some("en"))
    );

    let slug = std::env::args().nth(1).unwrap_or_else(|| page.items[0].slug.clone());
    let channel = kick.channel_get(&slug).await?;
    println!(
        "channel_get {}: id {}, chatroom {}, {} followers, verified {}, modes {:?}, live {}",
        channel.slug,
        channel.id,
        channel.chatroom_id,
        channel.followers,
        channel.verified,
        channel.chat_modes,
        channel.live.as_ref().map(|l| format!("\"{}\" {} viewers since {}, playbackUrl {}", l.title, l.viewers, l.started_at, if l.playback_url.is_some() { "present" } else { "missing" })).unwrap_or_else(|| "no".into())
    );

    if let Some(playback) = channel.live.as_ref().and_then(|l| l.playback_url.as_deref()) {
        // What the app does for the player: master → variant → segment.
        let master = kick.media(playback).await?;
        let (master_status, master_type) = (master.status, master.content_type.clone());
        let master_text = String::from_utf8_lossy(&master.bytes().await?).into_owned();
        let variant = master_text.lines().find(|l| l.starts_with("https://")).ok_or("no variant in master")?;
        let variant_url = reqwest::Url::parse(variant)?;
        let variant = kick.media(variant).await?;
        let variant_status = variant.status;
        let variant_text = String::from_utf8_lossy(&variant.bytes().await?).into_owned();
        let segment = variant_text.lines().rfind(|l| !l.starts_with('#') && !l.is_empty()).ok_or("no segment")?;
        let segment = variant_url.join(segment)?;
        let segment = kick.media(segment.as_str()).await?;
        let segment_status = segment.status;
        println!(
            "media: master HTTP {} ({:?}), variant HTTP {}, segment {}",
            master_status,
            master_type,
            variant_status,
            format!("HTTP {segment_status} {} bytes", segment.bytes().await?.len())
        );
    }

    let search = kick.search(&slug).await?;
    println!("search \"{slug}\": {} channels (first {}), {} categories", search.channels.len(), search.channels.first().map(|c| c.slug.as_str()).unwrap_or("-"), search.categories.len());

    let vods = kick.channel_videos(&slug).await?;
    println!(
        "channel_videos: {} VODs, {} with views, {} with thumbnails",
        vods.len(),
        vods.iter().filter(|v| v.views > 0).count(),
        vods.iter().filter(|v| v.thumbnail.is_some()).count()
    );
    if let Some(oldest) = vods.last() {
        let source = kick.vod_source(channel.id, &oldest.id).await?;
        println!("  oldest {} vod_source {} ms", oldest.started_at, source.duration_ms);
    }
    if let Some(vod) = vods.first() {
        let source = kick.vod_source(channel.id, &vod.id).await?;
        let playlist = reqwest::get(&source.playback_url).await?;
        println!("  newest \"{}\" {} ms, {} views, thumbnail {}; vod_source {} ms, playlist HTTP {}", vod.title, vod.duration_ms, vod.views, vod.thumbnail.is_some(), source.duration_ms, playlist.status());
    }

    let clips = kick.channel_clips(&slug, "view", "all").await?;
    println!("channel_clips: {} clips", clips.len());
    if let Some(clip) = clips.first() {
        let source = kick.clip_source(&clip.id).await?;
        let playlist = reqwest::get(&source.video_url).await?;
        println!("  top \"{}\" {} s, {} views by {}; clip_source playlist HTTP {}", clip.title, clip.duration_s, clip.views, clip.creator, playlist.status());
    }

    let emotes = kick.channel_emotes(&slug).await?;
    println!("channel_emotes: {}", emotes.iter().map(|s| format!("{} ({})", s.name, s.emotes.len())).collect::<Vec<_>>().join(", "));

    let history = kick.chat_history(channel.id).await?;
    println!("chat_history: {} messages, pin {}", history.messages.len(), history.pin.message.is_some());

    let unauthorized = kick.followed_list().await.unwrap_err();
    println!("followed_list signed out: {:?}", unauthorized.kind);
    let bad = kick.me_with("1|not-a-real-token").await.unwrap_err();
    println!("me_with(bogus token): {:?} ({})", bad.kind, bad.message);

    let (tx, mut rx) = mpsc::unbounded_channel();
    let (realtime, task) = Realtime::new(kick.clone(), Arc::new(move |event| {
        let _ = tx.send(event);
    }));
    tokio::spawn(task);
    realtime.join(channel.id, channel.chatroom_id);

    let mut messages = 0;
    let mut emotes_seen = 0;
    let deadline = tokio::time::Instant::now() + Duration::from_secs(120);
    while messages < WANTED_MESSAGES {
        let event = tokio::time::timeout_at(deadline, rx.recv()).await.map_err(|_| format!("only {messages} messages in 120 s"))?;
        let Some(event) = event else { break };
        match &event {
            RealtimeEvent::Message { message, .. } => {
                messages += 1;
                emotes_seen += message.tokens.iter().filter(|t| matches!(t, Token::Emote { .. })).count();
                let text: String = message.tokens.iter().map(|t| match t {
                    Token::Text { text } => text.clone(),
                    Token::Emote { emote } => format!(":{}:", emote.name),
                }).collect();
                println!("  chat:message {} {}: {}", message.at, message.user.username, text.chars().take(80).collect::<String>());
            }
            RealtimeEvent::Status { state, .. } => println!("  chat:status {state:?}"),
            other => println!("  {} {}", other.name(), other.payload()),
        }
    }
    println!("realtime: {messages} messages ({emotes_seen} emotes) received");

    // Reconnect as a new client (what a sign-in or sign-out does) and expect the chat to resume.
    realtime.session_changed();
    let mut states = Vec::new();
    let mut after = 0;
    while after < 3 {
        let event = tokio::time::timeout_at(deadline + Duration::from_secs(60), rx.recv()).await.map_err(|_| "no messages after reconnecting")?;
        match event {
            Some(RealtimeEvent::Status { state, .. }) => states.push(state),
            Some(RealtimeEvent::Message { .. }) if states.last() == Some(&ChatState::Connected) => after += 1,
            Some(_) => {}
            None => break,
        }
    }
    println!("reconnect: states {states:?}, then {after} messages");
    realtime.leave(channel.id);
    tokio::time::sleep(Duration::from_millis(300)).await;
    Ok(())
}

//! Records raw realtime publications for test fixtures:
//! `cargo run -p kick-core --example record_realtime -- <channel slug> [out.jsonl]`.
//! Keeps up to 40 publications (stopping early once a reply is in), drops every `playback_url`.

use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;

fn strip(value: &mut Value) {
    match value {
        Value::Object(map) => {
            map.remove("playback_url");
            map.values_mut().for_each(strip);
        }
        Value::Array(items) => items.iter_mut().for_each(strip),
        _ => {}
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let slug = std::env::args().nth(1).ok_or("usage: record_realtime <slug> [out.jsonl]")?;
    let out = std::env::args().nth(2).unwrap_or_else(|| "realtime.jsonl".into());
    let http = reqwest::Client::builder().user_agent("Mozilla/5.0").build()?;
    let channel: Value = http.get(format!("https://kick.com/api/v2/channels/{slug}")).send().await?.json().await?;
    let channel_id = channel["id"].as_u64().ok_or("no channel id")?;
    let chatroom_id = channel["chatroom"]["id"].as_u64().ok_or("no chatroom id")?;
    let client_id = uuid::Uuid::new_v4().to_string();
    let connection: Value = http
        .post(format!("https://web.kick.com/api/v1/realtime/channels/{channel_id}/chat/connection"))
        .json(&json!({"client": {"id": client_id, "type": "web"}, "capabilities": {"accepted_providers": [{"provider": "centrifugo"}]}}))
        .send()
        .await?
        .json()
        .await?;
    let url = connection["data"]["connections"][0]["credentials"]["url"].as_str().ok_or("no url")?.to_owned();
    let auth: Value = http
        .post("https://web.kick.com/api/v1/realtime/auth/connection")
        .json(&json!({"client_id": client_id}))
        .send()
        .await?
        .json()
        .await?;
    let token = auth["data"]["token"].as_str().ok_or("no token")?.to_owned();

    let mut request = url.as_str().into_client_request()?;
    request.headers_mut().insert("Origin", HeaderValue::from_static("https://kick.com"));
    let (mut ws, _) = tokio_tungstenite::connect_async(request).await?;
    let feeds = [
        format!("chatrooms.{chatroom_id}.v2"),
        format!("chatrooms.{chatroom_id}"),
        format!("chatroom_{chatroom_id}"),
        format!("channel.{channel_id}"),
        format!("channel_{channel_id}"),
    ];
    let mut commands = vec![json!({"id": 1, "connect": {"token": token, "name": "js"}}).to_string()];
    commands.extend(feeds.iter().enumerate().map(|(i, f)| json!({"id": i + 2, "subscribe": {"channel": f}}).to_string()));
    ws.send(Message::text(commands.join("\n"))).await?;

    let mut kept = Vec::new();
    let mut replies = 0;
    let deadline = tokio::time::Instant::now() + Duration::from_secs(120);
    while kept.len() < 40 && !(replies > 0 && kept.len() >= 15) {
        let Ok(Some(frame)) = tokio::time::timeout_at(deadline, ws.next()).await else { break };
        let Message::Text(text) = frame? else { continue };
        for line in text.as_str().lines() {
            let Ok(mut value) = serde_json::from_str::<Value>(line) else { continue };
            if value.as_object().is_some_and(|o| o.is_empty()) {
                ws.send(Message::text("{}")).await?;
                continue;
            }
            if value["push"]["pub"].is_null() {
                continue;
            }
            // Decode Kick's JSON-in-a-string to strip it, then store it back as a string, as sent.
            let data = &mut value["push"]["pub"]["data"]["data"];
            if let Some(inner) = data.as_str().and_then(|s| serde_json::from_str::<Value>(s).ok()) {
                let mut inner = inner;
                strip(&mut inner);
                if inner["type"] == "reply" {
                    replies += 1;
                }
                *data = Value::String(inner.to_string());
            }
            strip(&mut value);
            kept.push(value.to_string());
        }
    }
    std::fs::write(&out, kept.join("\n") + "\n")?;
    println!("{} publications ({replies} replies) from {slug} → {out}", kept.len());
    Ok(())
}

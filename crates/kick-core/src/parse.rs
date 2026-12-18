//! Lenient readers for Kick's JSON, which varies between endpoints and over time:
//! numbers arrive as strings, times as `YYYY-MM-DD HH:MM:SS`, `+00:00` or `Z`, nested
//! JSON as strings, booleans as objects or 0/1.

use chrono::{DateTime, NaiveDateTime, SecondsFormat, Utc};
use serde_json::Value;

use crate::error::{ApiError, Result};
use crate::types::{Category, EmoteRef, Token};

pub(crate) const FILES: &str = "https://files.kick.com";

/// Reads a field by JSON pointer; `Value::Null` when absent.
pub(crate) fn at<'a>(v: &'a Value, pointer: &str) -> &'a Value {
    v.pointer(pointer).unwrap_or(&Value::Null)
}

/// A non-negative integer from a number or a numeric string.
pub(crate) fn u64_of(v: &Value) -> Option<u64> {
    match v {
        Value::Number(n) => n.as_u64().or_else(|| n.as_f64().filter(|f| f.is_finite() && *f >= 0.0).map(|f| f as u64)),
        Value::String(s) => {
            let s = s.trim();
            s.parse::<u64>().ok().or_else(|| s.parse::<f64>().ok().filter(|f| f.is_finite() && *f >= 0.0).map(|f| f as u64))
        }
        _ => None,
    }
}

pub(crate) fn u64_at(v: &Value, pointer: &str) -> Option<u64> {
    u64_of(at(v, pointer))
}

/// A trimmed, non-empty string (numbers are rendered as text).
pub(crate) fn str_of(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => {
            let s = s.trim();
            (!s.is_empty()).then(|| s.to_owned())
        }
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

pub(crate) fn str_at(v: &Value, pointer: &str) -> Option<String> {
    str_of(at(v, pointer))
}

/// A boolean from `true`/`false`, `0`/`1`, `"true"`/`"1"`; anything else is `false`.
pub(crate) fn bool_of(v: &Value) -> bool {
    match v {
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0),
        Value::String(s) => matches!(s.trim().to_ascii_lowercase().as_str(), "true" | "1" | "yes"),
        _ => false,
    }
}

pub(crate) fn bool_at(v: &Value, pointer: &str) -> bool {
    bool_of(at(v, pointer))
}

/// Kick's `verified` has been a boolean, an object (the verification record) and `null`.
pub(crate) fn verified_of(v: &Value) -> bool {
    match v {
        Value::Object(map) => !map.is_empty(),
        other => bool_of(other),
    }
}

/// A list of strings, skipping anything that isn't one.
pub(crate) fn strings_of(v: &Value) -> Vec<String> {
    v.as_array().map(|items| items.iter().filter_map(str_of).collect()).unwrap_or_default()
}

/// Nested JSON that Kick sometimes sends as a string (`metadata`, Centrifugo `data`).
pub(crate) fn json_of(v: &Value) -> Value {
    match v {
        Value::String(s) => serde_json::from_str(s).unwrap_or(Value::Null),
        other => other.clone(),
    }
}

/// An absolute `https://` image URL, or `None`.
pub(crate) fn image_of(v: &Value) -> Option<String> {
    let raw = match v {
        Value::String(_) => str_of(v)?,
        // Kick's image objects: {src, srcset} / {url} / {responsive, url}.
        Value::Object(_) => return ["/src", "/url"].iter().find_map(|p| image_of(at(v, p))),
        _ => return None,
    };
    if raw.starts_with("https://") {
        return Some(raw);
    }
    raw.strip_prefix("http://").or_else(|| raw.strip_prefix("//")).map(|rest| format!("https://{rest}"))
}

pub(crate) fn image_at(v: &Value, pointer: &str) -> Option<String> {
    image_of(at(v, pointer))
}

/// Normalizes any of Kick's time formats to ISO 8601 UTC (`2026-12-17T18:47:46.000Z`).
pub(crate) fn time_of(v: &Value) -> Option<String> {
    let s = str_of(v)?;
    parse_time(&s).map(|t| t.to_rfc3339_opts(SecondsFormat::Millis, true))
}

pub(crate) fn time_at(v: &Value, pointer: &str) -> Option<String> {
    time_of(at(v, pointer))
}

pub(crate) fn parse_time(s: &str) -> Option<DateTime<Utc>> {
    if let Ok(t) = DateTime::parse_from_rfc3339(s) {
        return Some(t.with_timezone(&Utc));
    }
    // Laravel's `Y-m-d H:i:s` (UTC) and the same with a `T` but without a zone.
    for format in ["%Y-%m-%d %H:%M:%S%.f", "%Y-%m-%dT%H:%M:%S%.f"] {
        if let Ok(t) = NaiveDateTime::parse_from_str(s, format) {
            return Some(t.and_utc());
        }
    }
    // A zone without a colon: `+0000`.
    DateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S%.f%z")
        .or_else(|_| DateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S%.f%z"))
        .ok()
        .map(|t| t.with_timezone(&Utc))
}

pub(crate) fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

pub(crate) fn iso(t: DateTime<Utc>) -> String {
    t.to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// A category from any of Kick's shapes (`{id, name, slug, banner|thumbnail|image_url, viewers|viewer_count, tags}`).
pub(crate) fn category_of(v: &Value) -> Option<Category> {
    let id = u64_at(v, "/id")?;
    let slug = str_at(v, "/slug")?;
    let name = str_at(v, "/name")?;
    let thumbnail = ["/banner", "/thumbnail", "/image_url"].iter().find_map(|p| image_at(v, p));
    let viewers = u64_at(v, "/viewers").or_else(|| u64_at(v, "/viewer_count")).or_else(|| u64_at(v, "/viewers_count"));
    let tags = at(v, "/tags").is_array().then(|| strings_of(at(v, "/tags")));
    Some(Category { id, slug, name, thumbnail, viewers, tags })
}

/// A category as it appears inside a stream or video: only id, name, slug and maybe a banner.
pub(crate) fn category_ref_of(v: &Value) -> Option<Category> {
    category_of(v).map(|c| Category { viewers: None, tags: None, ..c })
}

pub(crate) fn emote_src(id: u64) -> String {
    format!("{FILES}/emotes/{id}/fullsize")
}

/// Splits chat text into text and emote tokens. Kick inlines emotes as `[emote:<id>:<name>]`.
pub(crate) fn tokenize(content: &str) -> Vec<Token> {
    let mut tokens = Vec::new();
    let mut text = String::new();
    let mut rest = content;
    while let Some(start) = rest.find("[emote:") {
        let after = &rest[start + "[emote:".len()..];
        let parsed = after.find(']').and_then(|end| {
            let inner = &after[..end];
            let (id, name) = inner.split_once(':')?;
            let id = id.parse::<u64>().ok()?;
            (!name.is_empty() && !name.contains('[')).then(|| (id, name.to_owned(), end))
        });
        match parsed {
            Some((id, name, end)) => {
                text.push_str(&rest[..start]);
                if !text.is_empty() {
                    tokens.push(Token::Text { text: std::mem::take(&mut text) });
                }
                tokens.push(Token::Emote { emote: EmoteRef { id, name, src: emote_src(id) } });
                rest = &after[end + 1..];
            }
            None => {
                let literal = start + "[emote:".len();
                text.push_str(&rest[..literal]);
                rest = &rest[literal..];
            }
        }
    }
    text.push_str(rest);
    if !text.is_empty() {
        tokens.push(Token::Text { text });
    }
    tokens
}

/// Parses a response body, mapping malformed JSON to `internal`.
pub(crate) fn json_body(body: &str) -> Result<Value> {
    serde_json::from_str(body).map_err(|e| ApiError::internal(format!("unexpected response: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn numbers_from_strings() {
        assert_eq!(u64_of(&json!("5906833")), Some(5906833));
        assert_eq!(u64_of(&json!(12)), Some(12));
        assert_eq!(u64_of(&json!(12.0)), Some(12));
        assert_eq!(u64_of(&json!("x")), None);
        assert_eq!(u64_of(&json!(-3)), None);
    }

    #[test]
    fn times_normalize_to_utc_z() {
        let want = "2026-12-17T18:47:46.000Z";
        assert_eq!(time_of(&json!("2026-12-17 18:47:46")).as_deref(), Some(want));
        assert_eq!(time_of(&json!("2026-12-17T18:47:46Z")).as_deref(), Some(want));
        assert_eq!(time_of(&json!("2026-12-17T18:47:46+00:00")).as_deref(), Some(want));
        assert_eq!(time_of(&json!("2026-12-17T20:47:46+02:00")).as_deref(), Some(want));
        assert_eq!(time_of(&json!("2026-12-17T18:47:46.000000Z")).as_deref(), Some(want));
        assert_eq!(time_of(&json!("2026-11-18T18:38:41.637663Z")).as_deref(), Some("2026-11-18T18:38:41.637Z"));
        assert_eq!(time_of(&json!("0001-01-01T00:00:00Z")).as_deref(), Some("0001-01-01T00:00:00.000Z"));
        assert_eq!(time_of(&json!("")), None);
    }

    #[test]
    fn images_are_absolute_https() {
        assert_eq!(image_of(&json!("https://files.kick.com/a.webp")).as_deref(), Some("https://files.kick.com/a.webp"));
        assert_eq!(image_of(&json!("http://x/a")).as_deref(), Some("https://x/a"));
        assert_eq!(image_of(&json!({"src": "https://a", "srcset": "…"})).as_deref(), Some("https://a"));
        assert_eq!(image_of(&json!({"responsive": "…", "url": "https://b"})).as_deref(), Some("https://b"));
        assert_eq!(image_of(&json!("")), None);
        assert_eq!(image_of(&json!("/img/default.png")), None);
    }

    #[test]
    fn emote_tokens() {
        let tokens = tokenize("hi [emote:37243:gachiGASM] there[emote:1:a][emote:x:y] [emote:2:]");
        assert_eq!(
            tokens,
            vec![
                Token::Text { text: "hi ".into() },
                Token::Emote { emote: EmoteRef { id: 37243, name: "gachiGASM".into(), src: emote_src(37243) } },
                Token::Text { text: " there".into() },
                Token::Emote { emote: EmoteRef { id: 1, name: "a".into(), src: emote_src(1) } },
                Token::Text { text: "[emote:x:y] [emote:2:]".into() },
            ]
        );
        assert_eq!(tokenize(""), vec![]);
        assert_eq!(
            tokenize("[emote:5:x]"),
            vec![Token::Emote { emote: EmoteRef { id: 5, name: "x".into(), src: emote_src(5) } }]
        );
    }

    #[test]
    fn verified_shapes() {
        assert!(verified_of(&json!(true)));
        assert!(verified_of(&json!({"id": 1, "channel_id": 2})));
        assert!(!verified_of(&json!(null)));
        assert!(!verified_of(&json!(false)));
    }
}

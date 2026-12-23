//! The names behind song links, from the music sites' own public oEmbed pages.
//!
//! Only these fixed addresses are ever asked; a viewer's link travels as a parameter and is never
//! fetched itself, so chat cannot make the app call an address of its choosing.

use std::time::Duration;

use reqwest::Url;
use serde_json::Value;

use crate::client::Kick;
use crate::error::{ApiError, Result};
use crate::parse::str_at;
use crate::types::LinkTitle;

const TIMEOUT: Duration = Duration::from_secs(8);
const MAX_BODY: usize = 64 * 1024;

fn endpoint(link: &str) -> Option<Url> {
    let url = Url::parse(link).ok().filter(|u| matches!(u.scheme(), "https" | "http") && u.port().is_none())?;
    let page = match url.host_str()?.trim_start_matches("www.") {
        "youtube.com" | "m.youtube.com" | "music.youtube.com" | "youtu.be" => "https://www.youtube.com/oembed",
        "open.spotify.com" => "https://open.spotify.com/oembed",
        "soundcloud.com" | "m.soundcloud.com" | "on.soundcloud.com" => "https://soundcloud.com/oembed",
        _ => return None,
    };
    Url::parse_with_params(page, [("format", "json"), ("url", url.as_str())]).ok()
}

fn map_title(v: &Value) -> Option<LinkTitle> {
    let short = |s: String| s.trim().chars().take(200).collect::<String>();
    let title = short(str_at(v, "/title")?);
    (!title.is_empty()).then(|| LinkTitle { title, author: str_at(v, "/author_name").map(short).filter(|a| !a.is_empty()) })
}

impl Kick {
    /// `NotFound` for a link that is not a song's, or that the site knows nothing about.
    pub async fn link_title(&self, link: &str) -> Result<LinkTitle> {
        let unknown = || ApiError::not_found("no title for this link");
        let url = endpoint(link).ok_or_else(unknown)?;
        let mut response = self.http.client().get(url).timeout(TIMEOUT).send().await?;
        if !response.status().is_success() {
            return Err(unknown());
        }
        let mut body = Vec::new();
        while let Some(piece) = response.chunk().await? {
            if body.len() + piece.len() > MAX_BODY {
                return Err(unknown());
            }
            body.extend_from_slice(&piece);
        }
        serde_json::from_slice(&body).ok().as_ref().and_then(map_title).ok_or_else(unknown)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_the_music_sites_are_asked_and_the_link_stays_a_parameter() {
        let asked = |link: &str| endpoint(link).map(|u| (u.host_str().unwrap().to_owned(), u.query_pairs().find(|(k, _)| k == "url").unwrap().1.into_owned()));
        assert_eq!(asked("https://youtu.be/a?x=1&format=xml"), Some(("www.youtube.com".into(), "https://youtu.be/a?x=1&format=xml".into())));
        assert_eq!(asked("https://open.spotify.com/track/1").unwrap().0, "open.spotify.com");
        assert_eq!(asked("https://soundcloud.com/a/b").unwrap().0, "soundcloud.com");
        for other in ["https://youtube.com.evil.org/x", "https://127.0.0.1/x", "https://youtu.be:8443/x", "file:///c:/x", "https://evil.org/?u=youtube.com", ""] {
            assert_eq!(asked(other), None, "{other}");
        }
    }

    #[test]
    fn titles_are_trimmed_and_an_empty_one_is_none() {
        let t = map_title(&json!({"title": "  Song  ", "author_name": ""})).unwrap();
        assert_eq!((t.title.as_str(), t.author), ("Song", None));
        assert_eq!(map_title(&json!({"title": "x".repeat(500)})).unwrap().title.len(), 200);
        assert!(map_title(&json!({"title": " "})).is_none());
        assert!(map_title(&json!({})).is_none());
    }
}

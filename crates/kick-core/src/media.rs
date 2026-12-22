//! Fetching Kick's media (HLS playlists and segments) on the webview's behalf.
//!
//! The live IVS playlist's token only allows kick.com origins (CORS), so the app's player
//! loads it through this.

use std::time::Duration;

use reqwest::{Url, header};

use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};

/// An upstream answer whose body is read piece by piece: the newest live segments are sent
/// while the streamer's encoder is still producing them, so waiting for the end adds seconds of delay.
pub struct Media {
    pub status: u16,
    pub content_type: Option<String>,
    response: reqwest::Response,
}

impl Media {
    /// The next piece of the body, or `None` at its end.
    pub async fn chunk(&mut self) -> Result<Option<Vec<u8>>> {
        match tokio::time::timeout(IDLE_TIMEOUT, self.response.chunk()).await {
            Ok(chunk) => Ok(chunk?.map(Into::into)),
            Err(_) => Err(ApiError::new(ErrorKind::Network, "media stalled")),
        }
    }

    /// The rest of the body at once.
    pub async fn bytes(mut self) -> Result<Vec<u8>> {
        let mut body = Vec::new();
        while let Some(chunk) = self.chunk().await? {
            body.extend_from_slice(&chunk);
        }
        Ok(body)
    }
}

/// How long the upstream may stay silent before the request counts as failed.
const IDLE_TIMEOUT: Duration = Duration::from_secs(10);
/// Upper bound for one request; a live segment takes as long to arrive as it lasts.
const TOTAL_TIMEOUT: Duration = Duration::from_secs(60);

/// Only Kick's own hosts and the Amazon IVS edges that serve its streams.
fn allowed(url: &Url) -> bool {
    let Some(host) = url.host_str() else { return false };
    url.scheme() == "https"
        && (host == "kick.com"
            || host.ends_with(".kick.com")
            || host.ends_with(".live-video.net")
            || host.ends_with(".ttvnw.net"))
}

impl Kick {
    /// Opens a media URL as kick.com's player would. The URL is signed: it is never logged.
    pub async fn media(&self, url: &str) -> Result<Media> {
        let url = Url::parse(url).map_err(|_| ApiError::invalid("not a URL"))?;
        if !allowed(&url) {
            return Err(ApiError::new(ErrorKind::Blocked, "host not allowed"));
        }
        if let Some(host) = url.host_str() {
            crate::net::note_media_host(host);
        }
        let request = self
            .http
            .client()
            .get(url)
            .timeout(TOTAL_TIMEOUT)
            .header(header::ORIGIN, "https://kick.com")
            .header(header::REFERER, "https://kick.com/");
        let result = match tokio::time::timeout(IDLE_TIMEOUT, request.send()).await {
            Ok(response) => response.map_err(ApiError::from),
            Err(_) => Err(ApiError::network("media did not answer")),
        };
        crate::net::note(result.as_ref().map(|_| ()));
        let response = result?;
        let status = response.status().as_u16();
        let content_type =
            response.headers().get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).map(str::to_owned);
        Ok(Media { status, content_type, response })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allowlist() {
        let ok = |u: &str| allowed(&Url::parse(u).unwrap());
        assert!(ok("https://fa723fc1b171.us-west-2.playback.live-video.net/api/video/v1/x.m3u8"));
        assert!(ok("https://video-weaver.fra05.hls.ttvnw.net/v1/playlist/x.m3u8"));
        assert!(ok("https://stream.kick.com/a/master.m3u8"));
        assert!(ok("https://kick.com/x"));
        assert!(!ok("http://stream.kick.com/a"));
        assert!(!ok("https://evilkick.com/a"));
        assert!(!ok("https://live-video.net.evil.com/a"));
        assert!(!ok("https://127.0.0.1/a"));
    }
}

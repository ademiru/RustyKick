//! Saving streams to disk in their original quality: live recording, past broadcasts and clips.
//! Segments are written as Kick serves them, so nothing is re-encoded and nothing is lost.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use futures_util::future::join_all;
use reqwest::Url;
use tokio::io::AsyncWriteExt;

use crate::client::Kick;
use crate::error::{ApiError, ErrorKind, Result};

/// Segments fetched at once when downloading something already finished.
const PARALLEL: usize = 6;
const LIVE_POLL: Duration = Duration::from_millis(1500);
/// A live source that stays unreachable this many polls in a row counts as ended.
const LIVE_GIVE_UP: u32 = 20;

#[derive(Default)]
pub struct Control {
    pub stop: AtomicBool,
    pub pause: AtomicBool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Progress {
    pub bytes: u64,
    /// Seconds of video written.
    pub seconds: f64,
    /// Seconds of video there will be; `None` for a live recording.
    pub total: Option<f64>,
}

#[derive(Debug, PartialEq)]
struct Segment {
    url: Url,
    seconds: f64,
}

#[derive(Debug, Default)]
struct Playlist {
    sequence: u64,
    /// fMP4 header, when the segments aren't MPEG-TS.
    init: Option<Url>,
    segments: Vec<Segment>,
    ended: bool,
}

fn attribute<'a>(line: &'a str, name: &str) -> Option<&'a str> {
    let at = line.find(&format!("{name}="))? + name.len() + 1;
    let rest = &line[at..];
    match rest.strip_prefix('"') {
        Some(quoted) => quoted.split('"').next(),
        None => rest.split(',').next(),
    }
}

/// The variant to save: the tallest one not above `height`, or the best one.
fn pick_variant(master: &str, base: &Url, height: Option<u32>) -> Option<Url> {
    let mut variants: Vec<(u32, u64, Url)> = Vec::new();
    let mut lines = master.lines();
    while let Some(line) = lines.next() {
        if !line.starts_with("#EXT-X-STREAM-INF:") {
            continue;
        }
        let tall = attribute(line, "RESOLUTION").and_then(|r| r.split_once('x')).and_then(|(_, h)| h.parse().ok());
        let rate = line.split([':', ',']).find_map(|a| a.strip_prefix("BANDWIDTH=")).and_then(|b| b.parse().ok());
        let url = lines.by_ref().map(str::trim).find(|l| !l.is_empty() && !l.starts_with('#'))?;
        variants.push((tall.unwrap_or(0), rate.unwrap_or(0), base.join(url).ok()?));
    }
    variants.sort_by_key(|v| (v.0, v.1));
    let fits = variants.iter().rposition(|v| height.is_none_or(|h| v.0 <= h)).unwrap_or(0);
    (!variants.is_empty()).then(|| variants.swap_remove(fits).2)
}

fn parse_playlist(text: &str, base: &Url) -> Playlist {
    let mut playlist = Playlist::default();
    let mut seconds = 0.0;
    for line in text.lines().map(str::trim) {
        if let Some(n) = line.strip_prefix("#EXT-X-MEDIA-SEQUENCE:") {
            playlist.sequence = n.parse().unwrap_or(0);
        } else if line.starts_with("#EXT-X-MAP:") {
            playlist.init = attribute(line, "URI").and_then(|u| base.join(u).ok());
        } else if let Some(d) = line.strip_prefix("#EXTINF:") {
            seconds = d.split(',').next().and_then(|d| d.parse().ok()).unwrap_or(0.0);
        } else if line == "#EXT-X-ENDLIST" {
            playlist.ended = true;
        } else if !line.is_empty()
            && !line.starts_with('#')
            && let Ok(url) = base.join(line)
        {
            playlist.segments.push(Segment { url, seconds });
        }
    }
    playlist
}

/// A title usable as a Windows file name.
pub fn file_stem(parts: &[&str]) -> String {
    let joined = parts.iter().map(|p| p.trim()).filter(|p| !p.is_empty()).collect::<Vec<_>>().join(" - ");
    let clean: String = joined
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c })
        .take(140)
        .collect();
    let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    let clean = clean.trim_end_matches(['.', ' ']);
    if clean.is_empty() { "RustyKick".into() } else { clean.into() }
}

/// `dir/stem.ext`, numbered when that already exists.
pub fn free_path(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let first = dir.join(format!("{stem}.{ext}"));
    if !first.exists() {
        return first;
    }
    (2..).map(|n| dir.join(format!("{stem} ({n}).{ext}"))).find(|p| !p.exists()).unwrap_or(first)
}

fn io(e: std::io::Error) -> ApiError {
    ApiError::internal(format!("writing the file: {e}"))
}

impl Kick {
    async fn media_ok(&self, url: &Url) -> Result<Vec<u8>> {
        let media = self.media(url.as_str()).await?;
        if !(200..300).contains(&media.status) {
            return Err(ApiError::from_status(media.status, ""));
        }
        media.bytes().await
    }

    async fn media_retry(&self, url: &Url) -> Result<Vec<u8>> {
        let mut wait = Duration::from_millis(400);
        for _ in 0..4 {
            match self.media_ok(url).await {
                Err(e) if matches!(e.kind, ErrorKind::Network | ErrorKind::Internal | ErrorKind::RateLimited) => {
                    tokio::time::sleep(wait).await;
                    wait *= 2;
                }
                done => return done,
            }
        }
        self.media_ok(url).await
    }

    async fn variant(&self, url: &str, height: Option<u32>) -> Result<(Url, String)> {
        let base = Url::parse(url).map_err(|_| ApiError::invalid("not a URL"))?;
        let text = String::from_utf8_lossy(&self.media_retry(&base).await?).into_owned();
        match pick_variant(&text, &base, height) {
            Some(variant) => {
                let text = String::from_utf8_lossy(&self.media_retry(&variant).await?).into_owned();
                Ok((variant, text))
            }
            None => Ok((base, text)),
        }
    }

    /// Saves a finished HLS video (past broadcast or clip), optionally only `range` (seconds).
    pub async fn save_video(
        &self,
        url: &str,
        height: Option<u32>,
        range: Option<(f64, f64)>,
        path: impl FnOnce(&str) -> PathBuf,
        control: &Control,
        mut report: impl FnMut(Progress, &Path),
    ) -> Result<PathBuf> {
        let (base, text) = self.variant(url, height).await?;
        let playlist = parse_playlist(&text, &base);
        let mut at = 0.0;
        let segments: Vec<Segment> = playlist
            .segments
            .into_iter()
            .filter(|s| {
                let start = at;
                at += s.seconds;
                range.is_none_or(|(from, to)| at > from && start < to)
            })
            .collect();
        if segments.is_empty() {
            return Err(ApiError::new(ErrorKind::NotFound, "nothing to save"));
        }
        let path = path(if playlist.init.is_some() { "mp4" } else { "ts" });
        let mut file = tokio::fs::File::create(&path).await.map_err(io)?;
        let mut progress = Progress { total: Some(segments.iter().map(|s| s.seconds).sum()), ..Default::default() };
        if let Some(init) = &playlist.init {
            file.write_all(&self.media_retry(init).await?).await.map_err(io)?;
        }
        for batch in segments.chunks(PARALLEL) {
            while control.pause.load(Ordering::Relaxed) && !control.stop.load(Ordering::Relaxed) {
                tokio::time::sleep(Duration::from_millis(200)).await;
            }
            if control.stop.load(Ordering::Relaxed) {
                break;
            }
            for (segment, data) in batch.iter().zip(join_all(batch.iter().map(|s| self.media_retry(&s.url))).await) {
                let data = data?;
                file.write_all(&data).await.map_err(io)?;
                progress.bytes += data.len() as u64;
                progress.seconds += segment.seconds;
            }
            report(progress, &path);
        }
        file.flush().await.map_err(io)?;
        Ok(path)
    }

    /// Records a live channel until it is stopped or the broadcast ends.
    pub async fn record_live(
        &self,
        slug: &str,
        height: Option<u32>,
        path: PathBuf,
        control: &Control,
        mut report: impl FnMut(Progress, &Path),
    ) -> Result<PathBuf> {
        let mut file: Option<tokio::fs::File> = None;
        let mut progress = Progress::default();
        let mut source: Option<Url> = None;
        let mut failures = 0;
        // The last segments taken, by address: sequence numbers restart when the broadcast reconnects.
        let mut taken: VecDeque<String> = VecDeque::new();
        while !control.stop.load(Ordering::Relaxed) {
            let polled = async {
                let url = match &source {
                    Some(url) => url.clone(),
                    None => {
                        let live = self.channel_get(slug).await?.live;
                        let Some(playback) = live.and_then(|l| l.playback_url) else {
                            return Err(ApiError::new(ErrorKind::NotFound, "offline"));
                        };
                        self.variant(&playback, height).await?.0
                    }
                };
                let text = String::from_utf8_lossy(&self.media_ok(&url).await?).into_owned();
                Ok((parse_playlist(&text, &url), url))
            }
            .await;
            let playlist = match polled {
                Ok((playlist, url)) => {
                    source = Some(url);
                    failures = 0;
                    playlist
                }
                Err(e) if progress.bytes == 0 && e.kind == ErrorKind::NotFound => return Err(e),
                Err(_) => {
                    failures += 1;
                    source = None;
                    if failures >= LIVE_GIVE_UP {
                        break;
                    }
                    tokio::time::sleep(LIVE_POLL).await;
                    continue;
                }
            };
            let first = taken.is_empty();
            let skip = if first { playlist.segments.len().saturating_sub(1) } else { 0 };
            for segment in &playlist.segments[skip..] {
                let key = segment.url.path().to_owned();
                if taken.contains(&key) {
                    continue;
                }
                taken.push_back(key);
                if taken.len() > 64 {
                    taken.pop_front();
                }
                if control.pause.load(Ordering::Relaxed) {
                    continue;
                }
                // One lost segment is a short skip in the recording, not the end of it.
                let Ok(data) = self.media_retry(&segment.url).await else { continue };
                let file = match &mut file {
                    Some(file) => file,
                    None => file.insert(tokio::fs::File::create(&path).await.map_err(io)?),
                };
                file.write_all(&data).await.map_err(io)?;
                progress.bytes += data.len() as u64;
                progress.seconds += segment.seconds;
                report(progress, &path);
            }
            if playlist.ended {
                break;
            }
            tokio::time::sleep(LIVE_POLL).await;
        }
        match file {
            Some(mut file) => {
                file.flush().await.map_err(io)?;
                Ok(path)
            }
            None => Err(ApiError::new(ErrorKind::NotFound, "nothing recorded")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> Url {
        Url::parse("https://stream.kick.com/a/master.m3u8").unwrap()
    }

    #[test]
    fn picks_variants_by_height() {
        let master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=8000000,RESOLUTION=1920x1080,CODECS=\"avc1,mp4a\"\n1080/p.m3u8\n\
                      #EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720\n720/p.m3u8\n";
        let at = |h| pick_variant(master, &base(), h).unwrap().path().to_owned();
        assert_eq!(at(None), "/a/1080/p.m3u8");
        assert_eq!(at(Some(720)), "/a/720/p.m3u8");
        assert_eq!(at(Some(100)), "/a/1080/p.m3u8".replace("1080", "720"));
        assert!(pick_variant("#EXTM3U\n#EXTINF:2,\na.ts\n", &base(), None).is_none());
    }

    #[test]
    fn parses_media_playlists() {
        let p = parse_playlist("#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:7\n#EXT-X-MAP:URI=\"init.mp4\"\n#EXTINF:4.167,live\nx.ts\n#EXT-X-PREFETCH:https://a/b.ts\n#EXT-X-ENDLIST\n", &base());
        assert_eq!((p.sequence, p.ended, p.segments.len()), (7, true, 1));
        assert_eq!(p.segments[0].seconds, 4.167);
        assert_eq!(p.init.unwrap().path(), "/a/init.mp4");
    }

    #[test]
    fn file_names_are_safe() {
        assert_eq!(file_stem(&["Jahrein", "a/b: c? | !dc..", ""]), "Jahrein - a b c !dc");
        assert_eq!(file_stem(&["  "]), "RustyKick");
    }
}

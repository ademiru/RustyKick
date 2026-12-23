//! The one HTTP client every Kick call goes through.

use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use reqwest::{Method, RequestBuilder, header};
use serde_json::Value;
use tokio::sync::Semaphore;
use tokio::time::{Instant, sleep_until};

use crate::error::{ApiError, ErrorKind, Result};
use crate::parse::json_body;

pub(crate) const KICK: &str = "https://kick.com";
pub(crate) const WEB: &str = "https://web.kick.com";
pub(crate) const SEARCH: &str = "https://search.kick.com";

/// Kick refuses a full browser User-Agent from a non-browser client (403 "blocked by security
/// policy") and accepts this one.
const USER_AGENT: &str = "Mozilla/5.0";
const TIMEOUT: Duration = Duration::from_secs(15);

/// Opening a page asks for many things at once; more than this in flight gets us rate limited.
const PARALLEL: usize = 4;
/// Pauses after "too many requests" when Kick doesn't name one.
const PAUSES: [Duration; 2] = [Duration::from_secs(2), Duration::from_secs(5)];
const LONGEST_PAUSE: Duration = Duration::from_secs(8);

fn is_firewall(e: &ApiError) -> bool {
    e.kind == ErrorKind::RateLimited && e.message.contains("security policy")
}

#[derive(Clone)]
pub(crate) struct Http {
    client: reqwest::Client,
    slots: Arc<Semaphore>,
    /// Every read waits until then: one refusal slows all of them down, not just its own.
    quiet_until: Arc<Mutex<Instant>>,
    follow_until: Arc<tokio::sync::Mutex<Instant>>,
}

impl Http {
    fn builder() -> reqwest::ClientBuilder {
        reqwest::Client::builder()
            .dns_resolver(crate::net::resolver())
            .user_agent(USER_AGENT)
            .gzip(true)
            .timeout(TIMEOUT)
            .connect_timeout(Duration::from_secs(10))
    }

    pub(crate) fn new() -> Result<Self> {
        let client = Self::builder().build().map_err(|e| ApiError::internal(format!("http client: {}", e.without_url())))?;
        Ok(Self {
            client,
            slots: Arc::new(Semaphore::new(PARALLEL)),
            quiet_until: Arc::new(Mutex::new(Instant::now())),
            follow_until: Arc::new(tokio::sync::Mutex::new(Instant::now())),
        })
    }

    pub(crate) fn client(&self) -> &reqwest::Client {
        &self.client
    }

    /// Even a 307/308 redirect or a protocol-level retry must not replay a moderation action.
    pub(crate) fn single_attempt(method: Method, url: &str) -> Result<RequestBuilder> {
        static CLIENT: LazyLock<Result<reqwest::Client>> = LazyLock::new(|| {
            Http::builder()
                .redirect(reqwest::redirect::Policy::none())
                .retry(reqwest::retry::never())
                .build()
                .map_err(ApiError::from)
        });
        Ok(CLIENT.as_ref().map_err(Clone::clone)?.request(method, url))
    }

    /// `GET` returning JSON. `bearer` is the kick.com session token, sent like kick.com's own page does.
    pub(crate) async fn get(&self, url: &str, query: &[(&str, String)], bearer: Option<&str>) -> Result<Value> {
        let mut pauses = PAUSES.into_iter();
        loop {
            let slot = self.slots.acquire().await;
            let until = *self.quiet_until.lock().unwrap_or_else(|e| e.into_inner());
            sleep_until(until).await;
            let (result, retry_after) = self.run(self.client.get(url).query(query), bearer).await;
            drop(slot);
            match (&result, pauses.next()) {
                // Kick's firewall turns away single addresses for minutes while the others work. One
                // more try for that address, without holding up every other read.
                (Err(e), pause) if is_firewall(e) => {
                    if pause != Some(PAUSES[0]) {
                        return result;
                    }
                    sleep_until(Instant::now() + PAUSES[0]).await;
                }
                (Err(e), Some(pause)) if e.kind == ErrorKind::RateLimited => {
                    let pause = retry_after.unwrap_or(pause);
                    if pause > LONGEST_PAUSE {
                        return result;
                    }
                    let until = Instant::now() + pause;
                    let mut quiet = self.quiet_until.lock().unwrap_or_else(|e| e.into_inner());
                    *quiet = until.max(*quiet);
                }
                _ => return result,
            }
        }
    }

    /// One small read a person is waiting for with the pointer on it. It neither queues behind a
    /// page's own reads nor sits out their pause, and a refusal is its own: nothing is retried here.
    pub(crate) async fn get_now(&self, url: &str) -> Result<Value> {
        self.run(self.client.get(url), None).await.0
    }

    /// Any method with an optional JSON body, returning JSON (`Value::Null` for an empty body).
    pub(crate) async fn send(&self, method: Method, url: &str, body: Option<&Value>, bearer: Option<&str>) -> Result<Value> {
        let mut request = self.client.request(method, url);
        if let Some(body) = body {
            request = request.json(body);
        }
        self.run(request, bearer).await.0
    }

    /// Never replay a write. A follow limit applies across channels, not to chat or playback.
    pub(crate) async fn follow(&self, method: Method, url: &str, bearer: &str) -> Result<Value> {
        let mut until = self.follow_until.lock().await;
        if *until > Instant::now() {
            return Err(ApiError::new(ErrorKind::RateLimited, "follow on cooldown"));
        }
        let (result, delay) = self.run(self.client.request(method, url), Some(bearer)).await;
        if matches!(&result, Err(e) if e.kind == ErrorKind::RateLimited) {
            *until = Instant::now() + delay.unwrap_or(Duration::from_secs(60)).clamp(Duration::from_secs(1), Duration::from_secs(86400));
        }
        result
    }

    /// A prepared request (extra headers) with the usual auth and error handling; never retried.
    pub(crate) async fn run_request(&self, request: RequestBuilder, bearer: Option<&str>) -> Result<Value> {
        self.run(request, bearer).await.0
    }

    /// The answer, and how long Kick asked us to wait if it said so.
    async fn run(&self, request: RequestBuilder, bearer: Option<&str>) -> (Result<Value>, Option<Duration>) {
        let mut retry_after = None;
        let result = self.answer(request, bearer, &mut retry_after).await;
        crate::net::note(result.as_ref().map(|_| ()));
        (result, retry_after)
    }

    async fn answer(&self, request: RequestBuilder, bearer: Option<&str>, retry_after: &mut Option<Duration>) -> Result<Value> {
        let mut request = request.header(header::ACCEPT, "application/json");
        if let Some(token) = bearer {
            request = request.bearer_auth(token).header("x-app-platform", "web");
        }
        let response = request.send().await?;
        let status = response.status();
        *retry_after = response.headers().get(header::RETRY_AFTER).and_then(|v| v.to_str().ok()?.parse().ok()).map(Duration::from_secs);
        let body = response.text().await?;
        if !status.is_success() {
            return Err(ApiError::from_status(status.as_u16(), &body));
        }
        if body.trim().is_empty() {
            return Ok(Value::Null);
        }
        json_body(&body)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    #[tokio::test]
    async fn follow_limit_blocks_subsequent_writes_across_channels() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", server.local_addr().unwrap());
        let reply = std::thread::spawn(move || {
            let (mut stream, _) = server.accept().unwrap();
            let mut buf = [0; 1024];
            stream.read_exact(&mut buf[..4]).unwrap();
            assert_eq!(&buf[..4], b"POST");
            stream.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
            let mut read = 4;
            while !buf[..read].windows(4).any(|v| v == b"\r\n\r\n") {
                let n = stream.read(&mut buf[read..]).unwrap();
                assert_ne!(n, 0);
                read += n;
            }
            stream.write_all(b"HTTP/1.1 429 Too Many Requests\r\nRetry-After: 120\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
        });
        let http = Http::new().unwrap();
        let before = Instant::now();
        let first = http.follow(Method::POST, &format!("{url}/a"), "test").await.unwrap_err();
        reply.join().unwrap();
        assert_eq!(first.kind, ErrorKind::RateLimited);
        assert!(*http.follow_until.lock().await >= before + Duration::from_secs(120));
        let second = http.follow(Method::DELETE, &format!("{url}/b"), "test").await.unwrap_err();
        assert_eq!(second.kind, ErrorKind::RateLimited);
    }

    #[tokio::test]
    async fn a_firewall_refusal_is_retried_once_and_holds_up_nothing_else() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", server.local_addr().unwrap());
        let count = std::thread::spawn(move || {
            server.set_nonblocking(false).unwrap();
            let body = r#"{"error":"Request blocked by security policy."}"#;
            for _ in 0..2 {
                let (mut stream, _) = server.accept().unwrap();
                let mut buf = [0; 2048];
                let _ = stream.read(&mut buf).unwrap();
                write!(stream, "HTTP/1.1 429 Too Many Requests\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
            }
            server.set_nonblocking(true).unwrap();
            std::thread::sleep(Duration::from_millis(300));
            server.accept().is_err()
        });
        let http = Http::new().unwrap();
        let err = http.get(&url, &[], None).await.unwrap_err();
        assert!(is_firewall(&err));
        assert!(*http.quiet_until.lock().unwrap() <= Instant::now());
        assert!(count.join().unwrap(), "asked a third time");
    }
}

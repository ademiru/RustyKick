//! The one HTTP client every Kick call goes through.

use std::sync::{Arc, Mutex};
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

#[derive(Clone)]
pub(crate) struct Http {
    client: reqwest::Client,
    slots: Arc<Semaphore>,
    /// Every read waits until then: one refusal slows all of them down, not just its own.
    quiet_until: Arc<Mutex<Instant>>,
}

impl Http {
    pub(crate) fn new() -> Result<Self> {
        let client = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .gzip(true)
            .timeout(TIMEOUT)
            .connect_timeout(Duration::from_secs(10))
            .build()
            .map_err(|e| ApiError::internal(format!("http client: {}", e.without_url())))?;
        Ok(Self { client, slots: Arc::new(Semaphore::new(PARALLEL)), quiet_until: Arc::new(Mutex::new(Instant::now())) })
    }

    pub(crate) fn client(&self) -> &reqwest::Client {
        &self.client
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

    /// Any method with an optional JSON body, returning JSON (`Value::Null` for an empty body).
    pub(crate) async fn send(&self, method: Method, url: &str, body: Option<&Value>, bearer: Option<&str>) -> Result<Value> {
        let mut request = self.client.request(method, url);
        if let Some(body) = body {
            request = request.json(body);
        }
        self.run(request, bearer).await.0
    }

    /// The answer, and how long Kick asked us to wait if it said so.
    async fn run(&self, request: RequestBuilder, bearer: Option<&str>) -> (Result<Value>, Option<Duration>) {
        let mut retry_after = None;
        let result = self.answer(request, bearer, &mut retry_after).await;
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

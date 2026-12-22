//! Name lookups and connection health for every connection the app makes to Kick.
//!
//! Some networks answer Kick's names wrongly or not at all, and the stream stays black. Secure DNS
//! asks Cloudflare, or Google when Cloudflare can't be reached, over HTTPS instead of the network's
//! own resolver. It changes only how names are found: what is fetched and from where stays the same.

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};
use std::time::Duration;

use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use serde::{Deserialize, Serialize};
use tokio::net::TcpStream;
use tokio::sync::watch;
use tokio::time::{Instant, timeout};

use crate::error::{ApiError, ErrorKind, Result};

/// Providers reached by address, so looking them up needs no DNS. Each certificate names its address.
const PROVIDERS: [&str; 2] = ["https://1.1.1.1/dns-query", "https://8.8.8.8/resolve"];
const LOOKUP_TIMEOUT: Duration = Duration::from_secs(5);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const MIN_TTL: u64 = 30;
const MAX_TTL: u64 = 600;
/// Failed connections in a row, with nothing working in between, before the network counts as in trouble.
const TROUBLE_AFTER: u32 = 3;

static SECURE: AtomicBool = AtomicBool::new(false);
static HEALTH: LazyLock<Health> = LazyLock::new(Health::default);

struct Health {
    failures: AtomicU32,
    trouble: watch::Sender<bool>,
}

impl Default for Health {
    fn default() -> Self {
        Self { failures: AtomicU32::new(0), trouble: watch::channel(false).0 }
    }
}

impl Health {
    fn record(&self, failed: bool) {
        if failed {
            if self.failures.fetch_add(1, Ordering::Relaxed) == TROUBLE_AFTER - 1 {
                self.trouble.send_replace(true);
            }
        } else if self.failures.swap(0, Ordering::Relaxed) >= TROUBLE_AFTER {
            self.trouble.send_replace(false);
        }
    }
}
static CACHE: LazyLock<Mutex<HashMap<String, (Vec<IpAddr>, Instant)>>> = LazyLock::new(Default::default);
/// The host the player's media came from last; the check tests it next to kick.com.
static MEDIA_HOST: Mutex<Option<String>> = Mutex::new(None);

pub fn set_secure_dns(on: bool) {
    if SECURE.swap(on, Ordering::Relaxed) != on {
        CACHE.lock().unwrap_or_else(PoisonError::into_inner).clear();
        HEALTH.record(false);
    }
}

pub fn secure_dns() -> bool {
    SECURE.load(Ordering::Relaxed)
}

/// Whether connections keep failing. Changes are announced through the receiver.
pub fn trouble() -> watch::Receiver<bool> {
    HEALTH.trouble.subscribe()
}

/// Counts what a connection attempt says about the network. A reply of any kind, even an error
/// status, shows the network works.
pub(crate) fn note(result: std::result::Result<(), &ApiError>) {
    HEALTH.record(matches!(result, Err(e) if e.kind == ErrorKind::Network));
}

pub(crate) fn note_media_host(host: &str) {
    let mut last = MEDIA_HOST.lock().unwrap_or_else(PoisonError::into_inner);
    if last.as_deref() != Some(host) {
        *last = Some(host.to_owned());
    }
}

/// The resolver every HTTP client of the app uses.
#[derive(Clone, Copy)]
pub(crate) struct Resolver;

impl Resolve for Resolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_owned();
        Box::pin(async move {
            let ips = lookup(&host).await.map_err(|e| Box::new(e) as Box<dyn std::error::Error + Send + Sync>)?;
            Ok(Box::new(ips.into_iter().map(|ip| SocketAddr::new(ip, 0))) as Addrs)
        })
    }
}

pub(crate) fn resolver() -> Arc<Resolver> {
    Arc::new(Resolver)
}

/// Addresses for `host` the way the current setting says.
pub(crate) async fn lookup(host: &str) -> Result<Vec<IpAddr>> {
    if let Ok(ip) = host.parse::<IpAddr>() {
        return Ok(vec![ip]);
    }
    if !secure_dns() {
        return system_lookup(host).await;
    }
    match secure_lookup(host).await {
        Ok(ips) => Ok(ips),
        // Better the network's own answer than none: some networks block the providers too.
        Err(e) => {
            log::warn!("secure DNS failed, using the system resolver: {}", e.message);
            system_lookup(host).await
        }
    }
}

async fn system_lookup(host: &str) -> Result<Vec<IpAddr>> {
    let found = timeout(LOOKUP_TIMEOUT, tokio::net::lookup_host((host, 0)))
        .await
        .map_err(|_| ApiError::network("name lookup timed out"))?
        .map_err(|e| ApiError::network(format!("name lookup: {e}")))?;
    let ips: Vec<IpAddr> = found.map(|a| a.ip()).collect();
    if ips.is_empty() {
        return Err(ApiError::network("name not found"));
    }
    Ok(ips)
}

async fn secure_lookup(host: &str) -> Result<Vec<IpAddr>> {
    let key = host.to_ascii_lowercase();
    if let Some((ips, until)) = CACHE.lock().unwrap_or_else(PoisonError::into_inner).get(&key) {
        if *until > Instant::now() {
            return Ok(ips.clone());
        }
    }
    let mut last = ApiError::network("secure DNS unavailable");
    for provider in PROVIDERS {
        match ask(provider, &key).await {
            Ok((ips, ttl)) => {
                let until = Instant::now() + Duration::from_secs(ttl.clamp(MIN_TTL, MAX_TTL));
                let mut cache = CACHE.lock().unwrap_or_else(PoisonError::into_inner);
                if cache.len() >= 256 {
                    cache.retain(|_, expires| expires.1 > Instant::now());
                }
                if cache.len() < 256 {
                    cache.insert(key, (ips.clone(), until));
                }
                return Ok(ips);
            }
            Err(e) => last = e,
        }
    }
    Err(last)
}

#[derive(Deserialize)]
struct DnsAnswer {
    #[serde(rename = "Status")]
    status: u32,
    #[serde(rename = "Answer", default)]
    answer: Vec<DnsRecord>,
}

#[derive(Deserialize)]
struct DnsRecord {
    #[serde(rename = "type")]
    kind: u16,
    #[serde(rename = "TTL", default)]
    ttl: u64,
    data: String,
}

/// Addresses (IPv4 first, IPv6 when there is no IPv4) and the shortest lifetime among them.
fn parse_answers(answers: &[DnsAnswer]) -> Option<(Vec<IpAddr>, u64)> {
    let mut ips = Vec::new();
    let mut ttl = MAX_TTL;
    for answer in answers.iter().filter(|a| a.status == 0) {
        for record in answer.answer.iter().filter(|r| r.kind == 1 || r.kind == 28) {
            if let Ok(ip) = record.data.parse::<IpAddr>() {
                ips.push(ip);
                ttl = ttl.min(record.ttl);
            }
        }
        if !ips.is_empty() {
            break;
        }
    }
    (!ips.is_empty()).then_some((ips, ttl))
}

async fn ask(provider: &str, host: &str) -> Result<(Vec<IpAddr>, u64)> {
    static CLIENT: LazyLock<Result<reqwest::Client>> = LazyLock::new(|| {
        reqwest::Client::builder().timeout(LOOKUP_TIMEOUT).build().map_err(ApiError::from)
    });
    let client = CLIENT.as_ref().map_err(Clone::clone)?;
    let mut answers = Vec::new();
    for kind in ["A", "AAAA"] {
        let answer: DnsAnswer = client
            .get(provider)
            .query(&[("name", host), ("type", kind)])
            .header(reqwest::header::ACCEPT, "application/dns-json")
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        answers.push(answer);
        if let Some(found) = parse_answers(&answers) {
            return Ok(found);
        }
    }
    Err(ApiError::network("secure DNS found no address"))
}

/// Resolve just the socket address; TLS and the handshake still use the original host.
pub(crate) async fn websocket(
    request: tokio_tungstenite::tungstenite::handshake::client::Request,
) -> std::result::Result<
    (
        tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<TcpStream>>,
        tokio_tungstenite::tungstenite::handshake::client::Response,
    ),
    tokio_tungstenite::tungstenite::Error,
> {
    if !secure_dns() {
        return tokio_tungstenite::connect_async(request).await;
    }
    let host = request.uri().host().ok_or_else(|| std::io::Error::other("missing websocket host"))?;
    let socket = connect(host, request.uri().port_u16().unwrap_or(443)).await.map_err(std::io::Error::other)?;
    tokio_tungstenite::client_async_tls(request, socket).await
}

/// A TCP connection to `host:port` through the same lookups as HTTP, for the websockets.
pub(crate) async fn connect(host: &str, port: u16) -> Result<TcpStream> {
    let ips = lookup(host).await?;
    let mut last = ApiError::network("no address");
    for ip in ips {
        match timeout(CONNECT_TIMEOUT, TcpStream::connect(SocketAddr::new(ip, port))).await {
            Ok(Ok(stream)) => {
                let _ = stream.set_nodelay(true);
                return Ok(stream);
            }
            Ok(Err(e)) => last = ApiError::network(format!("connect: {e}")),
            Err(_) => last = ApiError::network("connect timed out"),
        }
    }
    Err(last)
}

/// What one way of looking up a host found.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
    /// Addresses found; empty when the lookup failed.
    pub addresses: Vec<String>,
    /// Whether a connection to one of them opened.
    pub reachable: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostCheck {
    pub host: String,
    pub system: Probe,
    pub secure: Probe,
}

/// A TCP probe cannot establish the cause of a failure. Recommend secure DNS only
/// when it reached every host and the system resolver did not.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Verdict {
    Ok,
    Dns,
    Blocked,
    Offline,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetCheck {
    pub verdict: Verdict,
    pub secure_dns: bool,
    pub hosts: Vec<HostCheck>,
}

async fn reachable(ips: &[IpAddr]) -> bool {
    use futures_util::{StreamExt, stream::FuturesUnordered};
    let mut attempts: FuturesUnordered<_> = ips.iter().take(3)
        .map(|ip| timeout(CONNECT_TIMEOUT, TcpStream::connect(SocketAddr::new(*ip, 443))))
        .collect();
    while let Some(result) = attempts.next().await {
        if matches!(result, Ok(Ok(_))) {
            return true;
        }
    }
    false
}

async fn probe(found: Result<Vec<IpAddr>>) -> Probe {
    let ips = found.unwrap_or_default();
    Probe { reachable: reachable(&ips).await, addresses: ips.iter().map(ToString::to_string).collect() }
}

fn verdict(hosts: &[HostCheck]) -> Verdict {
    if hosts.iter().all(|h| h.system.reachable) {
        Verdict::Ok
    } else if hosts.iter().all(|h| h.secure.reachable) {
        Verdict::Dns
    } else if hosts.iter().all(|h| h.secure.addresses.is_empty() && h.system.addresses.is_empty()) {
        Verdict::Offline
    } else {
        Verdict::Blocked
    }
}

/// Looks up kick.com and the last media host both ways and tries to connect to each answer.
/// Opens connections only; nothing is sent to Kick.
pub async fn check() -> NetCheck {
    async fn check_host(host: String) -> HostCheck {
        let (system, secure) = tokio::join!(
            async { probe(system_lookup(&host).await).await },
            async { probe(secure_lookup(&host).await).await }
        );
        HostCheck { host, system, secure }
    }
    let media = MEDIA_HOST.lock().unwrap_or_else(PoisonError::into_inner).clone();
    let (site, api, edge) = tokio::join!(
        check_host("kick.com".into()),
        check_host("web.kick.com".into()),
        async {
            match media {
                Some(h) if h != "kick.com" && h != "web.kick.com" => Some(check_host(h).await),
                _ => None,
            }
        }
    );
    let mut checks = vec![site, api];
    checks.extend(edge);
    NetCheck { verdict: verdict(&checks), secure_dns: secure_dns(), hosts: checks }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(status: u32, records: &[(u16, &str, u64)]) -> DnsAnswer {
        DnsAnswer {
            status,
            answer: records.iter().map(|&(kind, data, ttl)| DnsRecord { kind, ttl, data: data.into() }).collect(),
        }
    }

    #[test]
    fn reads_addresses_and_skips_aliases() {
        let a = answer(0, &[(5, "edge.example.", 300), (1, "104.18.1.1", 120), (1, "104.18.2.2", 60)]);
        let (ips, ttl) = parse_answers(&[a]).unwrap();
        assert_eq!(ips, vec!["104.18.1.1".parse::<IpAddr>().unwrap(), "104.18.2.2".parse().unwrap()]);
        assert_eq!(ttl, 60);
        assert!(parse_answers(&[answer(3, &[(1, "1.2.3.4", 60)])]).is_none());
        assert!(parse_answers(&[answer(0, &[(1, "not an ip", 60)])]).is_none());
        let v6 = parse_answers(&[answer(0, &[]), answer(0, &[(28, "2606:4700::1", 90)])]).unwrap();
        assert_eq!(v6.0.len(), 1);
    }

    fn host(system: (bool, bool), secure: (bool, bool)) -> HostCheck {
        let p = |(found, reachable): (bool, bool)| Probe {
            addresses: if found { vec!["1.2.3.4".into()] } else { vec![] },
            reachable,
        };
        HostCheck { host: "kick.com".into(), system: p(system), secure: p(secure) }
    }

    #[test]
    fn verdicts() {
        assert_eq!(verdict(&[host((true, true), (true, true))]), Verdict::Ok);
        assert_eq!(verdict(&[host((false, false), (true, true))]), Verdict::Dns);
        assert_eq!(verdict(&[host((true, false), (true, true))]), Verdict::Dns);
        assert_eq!(verdict(&[host((true, true), (true, true)), host((true, false), (true, true))]), Verdict::Dns);
        assert_eq!(verdict(&[host((true, false), (true, false))]), Verdict::Blocked);
        assert_eq!(verdict(&[host((true, true), (true, false)), host((true, false), (true, true))]), Verdict::Blocked);
        assert_eq!(verdict(&[host((false, false), (false, false))]), Verdict::Offline);
    }

    #[test]
    fn trouble_needs_failures_in_a_row() {
        let health = Health::default();
        let rx = health.trouble.subscribe();
        health.record(true);
        health.record(true);
        health.record(false);
        health.record(true);
        assert!(!*rx.borrow());
        health.record(true);
        health.record(true);
        assert!(*rx.borrow());
        health.record(false);
        assert!(!*rx.borrow());
    }
}

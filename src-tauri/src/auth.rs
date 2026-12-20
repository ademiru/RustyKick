//! The kick.com session: sign-in through Kick's own page in a separate window, secure storage,
//! sign-out, and noticing when Kick has ended the session.

use std::sync::PoisonError;
use std::time::Duration;

use kick_core::types::Me;
use kick_core::{ApiError, ErrorKind, session_token_from_cookie};
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder};

use crate::AppState;

pub const LOGIN_WINDOW: &str = "login";
const KICK_HOME: &str = "https://kick.com/";
/// Kick's own sign-in page (captcha, 2FA, social sign-in); it returns to kick.com when done.
const KICK_LOGIN: &str = "https://id.kick.com/login?redirect=https%3A%2F%2Fkick.com%2F";
const SESSION_COOKIE: &str = "session_token";
const FOLLOW_WINDOW: &str = "follow";
const COOKIE_POLL: Duration = Duration::from_millis(700);

/// The session token lives in Windows Credential Manager, never in plain files.
mod store {
    use kick_core::ApiError;

    const SERVICE: &str = "com.kicik.app";
    const ACCOUNT: &str = "kick-session";

    fn entry() -> Result<keyring::Entry, ApiError> {
        keyring::Entry::new(SERVICE, ACCOUNT).map_err(|e| ApiError::internal(format!("credential store: {e}")))
    }

    pub fn load() -> Result<Option<String>, ApiError> {
        match entry()?.get_password() {
            Ok(token) if !token.trim().is_empty() => Ok(Some(token)),
            Ok(_) | Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(ApiError::internal(format!("credential store: {e}"))),
        }
    }

    pub fn save(token: &str) -> Result<(), ApiError> {
        entry()?.set_password(token).map_err(|e| ApiError::internal(format!("credential store: {e}")))
    }

    pub fn delete() -> Result<(), ApiError> {
        match entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(ApiError::internal(format!("credential store: {e}"))),
        }
    }
}

/// Restores the stored session at startup (validated lazily by `auth_status`).
pub fn restore(state: &AppState) {
    match store::load() {
        Ok(token) => state.kick.set_session(token),
        Err(err) => log::warn!("could not read the stored session: {err}"),
    }
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, ApiError> + Send + 'static) -> Result<T, ApiError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| ApiError::internal(format!("background task: {e}")))?
}

fn emit_changed(app: &AppHandle, me: Option<&Me>) {
    if let Err(err) = app.emit_to("main", "auth:changed", me) {
        log::warn!("auth:changed not delivered: {err}");
    }
}

/// Forgets the session locally: memory, credential store, realtime identity.
async fn forget(app: &AppHandle) -> Result<(), ApiError> {
    let state = app.state::<AppState>();
    let had_session = state.kick.signed_in();
    state.kick.set_session(None);
    state.presence.set(state.kick.clone(), None);
    if let Some(window) = app.get_webview_window(FOLLOW_WINDOW) {
        let _ = window.destroy();
    }
    blocking(store::delete).await?;
    if had_session {
        state.realtime.session_changed();
    }
    emit_changed(app, None);
    Ok(())
}

pub async fn status(app: &AppHandle) -> Result<Option<Me>, ApiError> {
    let state = app.state::<AppState>();
    if !state.kick.signed_in() {
        return Ok(None);
    }
    match state.kick.me().await {
        Ok(me) => Ok(Some(me)),
        Err(err) if err.kind == ErrorKind::Unauthorized => {
            forget(app).await?;
            Ok(None)
        }
        Err(err) => Err(err),
    }
}

/// A session call failed as unauthorized: if Kick really ended the session, sign out everywhere.
pub async fn check_unauthorized<T>(app: &AppHandle, result: Result<T, ApiError>) -> Result<T, ApiError> {
    if let Err(err) = &result
        && err.kind == ErrorKind::Unauthorized
        && app.state::<AppState>().kick.signed_in()
    {
        // `status` clears the session when Kick no longer knows it.
        if let Err(check) = status(app).await {
            log::warn!("session check failed: {check}");
        }
    }
    result
}

pub async fn logout(app: &AppHandle) -> Result<(), ApiError> {
    if let Some(window) = app.get_webview_window(LOGIN_WINDOW) {
        // The login window is private (incognito): closing it discards its cookies.
        finish(app, Err(ApiError::invalid("signed out")));
        window.destroy().map_err(|e| ApiError::internal(format!("closing the sign-in window: {e}")))?;
    }
    forget(app).await
}

/// Follows or unfollows on Kick's own page, which Kick's follow limits accept when the API refuses.
/// No session data crosses frontend IPC; the command resolves when the window closes.
pub async fn follow_window(app: &AppHandle, slug: &str, follow: bool, turkish: bool) -> Result<(), ApiError> {
    use tauri::webview::{Cookie, NewWindowResponse};

    if slug.is_empty() || slug.len() > 100 || !slug.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return Err(ApiError::invalid("invalid channel"));
    }
    let state = app.state::<AppState>();
    let token = state.kick.session().ok_or_else(|| ApiError::unauthorized("not signed in"))?;
    let main = app.get_webview_window("main").ok_or_else(|| ApiError::internal("missing main window"))?;
    let url = Url::parse(&format!("{KICK_HOME}{slug}")).map_err(|_| ApiError::invalid("invalid channel"))?;
    let blank = Url::parse("about:blank").expect("valid blank page");
    let error = |_| ApiError::internal("could not open Kick");
    let prompt = match (turkish, follow) {
        (true, true) => "Takip et ve bu pencereyi kapat",
        (true, false) => "Takipten çık ve bu pencereyi kapat",
        (false, true) => "Follow and close this window",
        (false, false) => "Unfollow and close this window",
    };
    let window = WebviewWindowBuilder::new(app, FOLLOW_WINDOW, WebviewUrl::External(blank))
        .title(format!("RustyKick · {slug} · {prompt}"))
        .inner_size(860.0, 650.0)
        .parent(&main).map_err(error)?
        .center()
        .incognito(true)
        .visible(false)
        .on_navigation(|url| url.as_str() == "about:blank"
            || (url.scheme() == "https" && matches!(url.host_str(), Some("kick.com" | "id.kick.com")) && url.port().is_none()))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build().map_err(error)?;
    let (tx, rx) = tokio::sync::oneshot::channel();
    let sender = std::sync::Mutex::new(Some(tx));
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed)
            && let Some(tx) = sender.lock().unwrap_or_else(PoisonError::into_inner).take()
        {
            let _ = tx.send(());
        }
    });
    let encoded = percent_encoding::utf8_percent_encode(&token, percent_encoding::NON_ALPHANUMERIC).to_string();
    // kick.com's own scripts read this cookie to authorize their API calls (the follow button among
    // them), exactly as kick.com sets it; hidden from them, the page only looks signed in.
    let cookie = Cookie::build((SESSION_COOKIE, encoded)).domain("kick.com").path("/").secure(true).http_only(false).build();
    if state.kick.session().as_ref() != Some(&token) {
        let _ = window.destroy();
        return Err(ApiError::unauthorized("session changed"));
    }
    // The page works out of sight; the window only shows up if that stalls.
    if let Err(err) = window.set_cookie(cookie).and_then(|_| window.navigate(url)) {
        let _ = window.destroy();
        return Err(error(err));
    }
    tauri::async_runtime::spawn(press_follow(app.clone(), window.clone(), slug.to_owned(), follow));
    rx.await.map_err(|_| ApiError::internal("Kick window interrupted"))
}

/// Kick's follow button, by the labels its English and Turkish pages use, pressed once per page.
/// Unfollowing presses "Following" and then the "Unfollow" Kick asks to confirm with.
fn follow_script(want: bool) -> String {
    let (press, confirm) = if want {
        (r#"["Follow","Takip Et"]"#, "[]")
    } else {
        (r#"["Following","Takip ediliyor"]"#, r#"["Unfollow","Takibi Bırak"]"#)
    };
    format!(
        r#"(() => {{
  const named = (labels) => (b) => labels.includes(b.getAttribute("aria-label")) || labels.includes(b.innerText.trim());
  const usable = (b) => !b.disabled && !b.hasAttribute("inert") && b.getAttribute("aria-hidden") !== "true";
  const confirm = [...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find((b) => named({confirm})(b) && usable(b));
  if (confirm) return confirm.click();
  if (window.__rustykickPressed) return;
  const button = [...document.querySelectorAll("button")].find((b) => named({press})(b) && usable(b));
  if (button) {{ window.__rustykickPressed = true; button.click(); }}
}})()"#
    )
}

/// Presses follow on the page and closes it as soon as Kick confirms the change.
/// Shown after ten seconds without a confirmation, so the viewer can finish it by hand.
async fn press_follow(app: AppHandle, window: tauri::WebviewWindow, slug: String, want: bool) {
    const STEP: Duration = Duration::from_millis(750);
    let script = follow_script(want);
    let mut channel = None;
    let mut next_check = tokio::time::Instant::now() + STEP * 2;
    let mut pause = STEP * 2;
    for step in 0u32..80 {
        tokio::time::sleep(STEP).await;
        if app.get_webview_window(FOLLOW_WINDOW).is_none() {
            return;
        }
        let _ = window.eval(&script);
        if tokio::time::Instant::now() >= next_check {
            let kick = app.state::<AppState>().kick.clone();
            let state = async {
                if channel.is_none() {
                    channel = Some(kick.channel_id(&slug).await?);
                }
                kick.follow_state(channel.unwrap_or_default()).await
            };
            match state.await {
                Ok(Some(now)) if now == want => {
                    let _ = window.destroy();
                    return;
                }
                Ok(_) => {}
                Err(err) => {
                    log::warn!("follow check for {slug}: {err}");
                    // Asking on while Kick refuses only keeps the refusal alive.
                    pause = (pause * 2).min(Duration::from_secs(15));
                }
            }
            next_check = tokio::time::Instant::now() + pause;
        }
        if step == 13 {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

pub async fn login(app: &AppHandle, turkish: bool) -> Result<Me, ApiError> {
    let state = app.state::<AppState>();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let first = {
        let mut waiters = state.login_waiters.lock().unwrap_or_else(PoisonError::into_inner);
        waiters.push(tx);
        waiters.len() == 1
    };
    if first {
        if let Err(err) = open_window(app, turkish) {
            finish(app, Err(err));
        }
    } else if let Some(window) = app.get_webview_window(LOGIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    rx.await.unwrap_or_else(|_| Err(ApiError::internal("sign-in was interrupted")))
}

/// Resolves every pending `auth_login` call.
fn finish(app: &AppHandle, result: Result<Me, ApiError>) {
    let waiters = std::mem::take(&mut *app.state::<AppState>().login_waiters.lock().unwrap_or_else(PoisonError::into_inner));
    for waiter in waiters {
        let _ = waiter.send(result.clone());
    }
}

fn open_window(app: &AppHandle, turkish: bool) -> Result<(), ApiError> {
    let url: Url = KICK_LOGIN.parse().map_err(|e| ApiError::internal(format!("{e}")))?;
    let main = app.get_webview_window("main");
    let mut builder = WebviewWindowBuilder::new(app, LOGIN_WINDOW, WebviewUrl::External(url))
        .title(if turkish { "Kick ile giriş yap" } else { "Sign in with Kick" })
        .inner_size(520.0, 780.0)
        .min_inner_size(420.0, 560.0)
        // A private profile: nothing of the sign-in survives the window, so signing out is complete.
        .incognito(true)
        .focused(true);
    builder = match &main {
        Some(main) => builder.parent(main).map_err(|e| ApiError::internal(format!("sign-in window: {e}")))?.center(),
        None => builder.center(),
    };
    builder.build().map_err(|e| ApiError::internal(format!("sign-in window: {e}")))?;
    let app = app.clone();
    tauri::async_runtime::spawn(async move { watch(app).await });
    Ok(())
}

/// Watches the sign-in window's cookies until kick.com sets a session that `/api/v1/user` accepts.
async fn watch(app: AppHandle) {
    let home: Url = match KICK_HOME.parse() {
        Ok(url) => url,
        Err(_) => return,
    };
    let mut rejected: Option<String> = None;
    loop {
        tokio::time::sleep(COOKIE_POLL).await;
        let Some(window) = app.get_webview_window(LOGIN_WINDOW) else {
            finish(&app, Err(ApiError::invalid("the sign-in window was closed")));
            return;
        };
        // Must run off the main thread on Windows (WebView2 cookie manager), which this task is.
        let cookies = match window.cookies_for_url(home.clone()) {
            Ok(cookies) => cookies,
            Err(err) => {
                log::warn!("reading sign-in cookies failed: {err}");
                continue;
            }
        };
        let Some(token) =
            cookies.iter().find(|c| c.name() == SESSION_COOKIE).and_then(|c| session_token_from_cookie(c.value()))
        else {
            continue;
        };
        if rejected.as_deref() == Some(token.as_str()) {
            continue;
        }
        let state = app.state::<AppState>();
        match state.kick.me_with(&token).await {
            Ok(me) => {
                let stored = token.clone();
                if let Err(err) = blocking(move || store::save(&stored)).await {
                    // Still signed in for this run; the next start asks again.
                    log::warn!("could not store the session: {err}");
                }
                state.kick.set_session(Some(token));
                state.realtime.session_changed();
                emit_changed(&app, Some(&me));
                let _ = window.destroy();
                finish(&app, Ok(me));
                return;
            }
            // A cookie that isn't (yet) a signed-in session; wait for the next one.
            Err(err) if err.kind == ErrorKind::Unauthorized => rejected = Some(token),
            Err(err) => log::warn!("checking the new session failed: {err}"),
        }
    }
}

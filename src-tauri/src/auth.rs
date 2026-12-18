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
    if let Err(err) = app.emit("auth:changed", me) {
        log::warn!("auth:changed not delivered: {err}");
    }
}

/// Forgets the session locally: memory, credential store, realtime identity.
async fn forget(app: &AppHandle) -> Result<(), ApiError> {
    let state = app.state::<AppState>();
    let had_session = state.kick.signed_in();
    state.kick.set_session(None);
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

pub async fn login(app: &AppHandle) -> Result<Me, ApiError> {
    let state = app.state::<AppState>();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let first = {
        let mut waiters = state.login_waiters.lock().unwrap_or_else(PoisonError::into_inner);
        waiters.push(tx);
        waiters.len() == 1
    };
    if first {
        if let Err(err) = open_window(app) {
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

fn open_window(app: &AppHandle) -> Result<(), ApiError> {
    let url: Url = KICK_LOGIN.parse().map_err(|e| ApiError::internal(format!("{e}")))?;
    let main = app.get_webview_window("main");
    let mut builder = WebviewWindowBuilder::new(app, LOGIN_WINDOW, WebviewUrl::External(url))
        .title("Kick ile giriş yap")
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

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError, RwLock};

use percent_encoding::percent_decode_str;

use crate::types::ChatIdentity;
use crate::error::{ApiError, Result};
use crate::http::Http;

/// Kick's website API with an optional signed-in session. Cheap to share behind an `Arc`.
pub struct Kick {
    pub(crate) http: Http,
    session: RwLock<Option<String>>,
    /// Category slug → numeric id, for the livestream filter (which takes ids).
    pub(crate) category_ids: Mutex<HashMap<String, u64>>,
    /// Chat identities as last read or saved, by channel and user.
    pub(crate) identities: Mutex<HashMap<(u64, u64), ChatIdentity>>,
}

impl Kick {
    pub fn new() -> Result<Self> {
        Ok(Self { http: Http::new()?, session: RwLock::new(None), category_ids: Mutex::new(HashMap::new()), identities: Mutex::new(HashMap::new()) })
    }

    /// Sets or clears the kick.com session token (the decoded `session_token` cookie).
    pub fn set_session(&self, token: Option<String>) {
        *self.session.write().unwrap_or_else(PoisonError::into_inner) = token;
    }

    pub fn session(&self) -> Option<String> {
        self.session.read().unwrap_or_else(PoisonError::into_inner).clone()
    }

    pub fn signed_in(&self) -> bool {
        self.session.read().unwrap_or_else(PoisonError::into_inner).is_some()
    }

    pub(crate) fn require_session(&self) -> Result<String> {
        self.session().ok_or_else(|| ApiError::unauthorized("not signed in"))
    }
}

/// The `session_token` cookie is URL-encoded (`123%7Cabc…`); kick.com sends it decoded as the bearer.
pub fn session_token_from_cookie(value: &str) -> Option<String> {
    let decoded = percent_decode_str(value.trim()).decode_utf8().ok()?;
    let token = decoded.trim();
    (!token.is_empty()).then(|| token.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_session_cookie() {
        assert_eq!(session_token_from_cookie("123456%7CAbCdEf").as_deref(), Some("123456|AbCdEf"));
        assert_eq!(session_token_from_cookie("  "), None);
    }
}

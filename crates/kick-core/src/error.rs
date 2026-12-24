use serde::Serialize;
use std::fmt;

/// What went wrong, as the frontend distinguishes it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ErrorKind {
    Network,
    NotFound,
    Unauthorized,
    Blocked,
    RateLimited,
    Invalid,
    Internal,
}

/// The error every command returns: `{ kind, message }`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ApiError {
    pub kind: ErrorKind,
    pub message: String,
}

impl ApiError {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Self { kind, message: message.into() }
    }

    pub fn network(message: impl Into<String>) -> Self {
        Self::new(ErrorKind::Network, message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(ErrorKind::NotFound, message)
    }

    pub fn unauthorized(message: impl Into<String>) -> Self {
        Self::new(ErrorKind::Unauthorized, message)
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new(ErrorKind::Invalid, message)
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(ErrorKind::Internal, message)
    }

    /// Maps a non-success HTTP answer from Kick. `body` is the (possibly empty) response text.
    pub fn from_status(status: u16, body: &str) -> Self {
        let detail = kick_message(body);
        let message = if detail.is_empty() { format!("HTTP {status}") } else { format!("HTTP {status}: {detail}") };
        let kind = match status {
            401 | 419 => ErrorKind::Unauthorized,
            // Kick answers 403 both for a missing/expired session ("User is not authenticated.")
            // and for its security policy ("Request blocked by security policy.").
            403 if is_auth_refusal(&detail) => ErrorKind::Unauthorized,
            403 => ErrorKind::Blocked,
            404 | 410 => ErrorKind::NotFound,
            429 => ErrorKind::RateLimited,
            400 | 422 => ErrorKind::Invalid,
            _ => ErrorKind::Internal,
        };
        Self { kind, message }
    }
}

fn is_auth_refusal(detail: &str) -> bool {
    let lower = detail.to_ascii_lowercase();
    lower.contains("not authenticated") || lower.contains("unauthenticated") || lower.contains("unauthorized")
}

/// Kick's error bodies are `{"message": "..."}`, `{"error": "..."}` or `{"data":{"type":"..."}}`;
/// `details` is a code that says more than the message beside it.
fn kick_message(body: &str) -> String {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(body) else {
        return String::new();
    };
    for pointer in ["/data/details", "/message", "/error", "/data/type", "/status/message"] {
        if let Some(text) = value.pointer(pointer).and_then(|v| v.as_str()) {
            let text = text.trim();
            if !text.is_empty() {
                return text.chars().take(200).collect();
            }
        }
    }
    String::new()
}

impl fmt::Display for ApiError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:?}: {}", self.kind, self.message)
    }
}

impl std::error::Error for ApiError {}

impl From<reqwest::Error> for ApiError {
    fn from(err: reqwest::Error) -> Self {
        // Never include the URL: signed playlist URLs and tokens must not leak into messages.
        let err = err.without_url();
        if err.is_timeout() || err.is_connect() || err.is_request() || err.is_body() {
            Self::network(err.to_string())
        } else if err.is_decode() {
            Self::internal(format!("unexpected response: {err}"))
        } else if let Some(status) = err.status() {
            Self::from_status(status.as_u16(), "")
        } else {
            Self::network(err.to_string())
        }
    }
}

impl From<serde_json::Error> for ApiError {
    fn from(err: serde_json::Error) -> Self {
        Self::internal(format!("unexpected response shape: {err}"))
    }
}

pub type Result<T, E = ApiError> = std::result::Result<T, E>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_kick_refusals() {
        assert_eq!(ApiError::from_status(401, r#"{"message":"Unauthenticated."}"#).kind, ErrorKind::Unauthorized);
        assert_eq!(
            ApiError::from_status(403, "{\n    \"message\": \"User is not authenticated.\"\n}").kind,
            ErrorKind::Unauthorized
        );
        assert_eq!(
            ApiError::from_status(403, r#"{"error":"Request blocked by security policy."}"#).kind,
            ErrorKind::Blocked
        );
        assert_eq!(ApiError::from_status(404, r#"{"message":""}"#).kind, ErrorKind::NotFound);
        assert_eq!(ApiError::from_status(429, "").kind, ErrorKind::RateLimited);
        assert_eq!(ApiError::from_status(400, r#"{"data":{"type":"Bad Request"}}"#).kind, ErrorKind::Invalid);
        assert_eq!(ApiError::from_status(502, "<html>").kind, ErrorKind::Internal);
    }

    #[test]
    fn serializes_as_contract() {
        let json = serde_json::to_string(&ApiError::new(ErrorKind::RateLimited, "x")).unwrap();
        assert_eq!(json, r#"{"kind":"rateLimited","message":"x"}"#);
    }
}

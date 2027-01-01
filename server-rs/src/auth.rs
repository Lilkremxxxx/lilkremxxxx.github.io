// Admin auth. Same password hash and token format as the former Node API, so the .env and open sessions keep working.
use std::collections::HashMap;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use axum::extract::{FromRequestParts, State};
use axum::http::request::Parts;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::{Json, body::Bytes};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hmac::{Hmac, Mac};
use serde_json::{Value, json};
use sha2::Sha256;
use subtle::ConstantTimeEq;

use crate::{ApiError, App, api_error, parse_json, text};

const LOGIN_WINDOW: Duration = Duration::from_secs(15 * 60);
const LOGIN_MAX_FAILURES: u32 = 5;

pub type LoginAttempts = HashMap<String, (u32, Instant)>;

pub struct Auth {
    pub api_key: String,
    pub password_hash: String,
    pub token_secret: String,
    pub token_ttl_ms: u64,
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as u64
}

/// ADMIN_PASSWORD_HASH format: scrypt:<salt hex>:<hash hex> (written by scripts/set-admin-password.mjs).
fn verify_password(stored: &str, password: &str) -> bool {
    let mut parts = stored.split(':');
    let (Some("scrypt"), Some(salt), Some(hash)) = (parts.next(), parts.next(), parts.next()) else { return false };
    let (Ok(salt), Ok(expected)) = (hex::decode(salt), hex::decode(hash)) else { return false };
    if salt.is_empty() || expected.is_empty() {
        return false;
    }
    // Node's scryptSync defaults: N = 2^14, r = 8, p = 1.
    let Ok(params) = scrypt::Params::new(14, 8, 1, 32) else { return false };
    let mut actual = vec![0u8; expected.len()];
    scrypt::scrypt(password.as_bytes(), &salt, &params, &mut actual).is_ok() && bool::from(actual.ct_eq(&expected))
}

impl Auth {
    fn password_login_enabled(&self) -> bool {
        !self.password_hash.is_empty() && !self.token_secret.is_empty()
    }

    // The signing key includes the password hash, so changing the password revokes every issued token.
    fn mac(&self, body: &str) -> Hmac<Sha256> {
        let key = format!("{}:{}", self.token_secret, self.password_hash);
        let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("HMAC takes any key length");
        mac.update(body.as_bytes());
        mac
    }

    fn sign_token(&self, expires_at: u64) -> String {
        let body = URL_SAFE_NO_PAD.encode(json!({ "sub": "admin", "exp": expires_at }).to_string());
        let signature = URL_SAFE_NO_PAD.encode(self.mac(&body).finalize().into_bytes());
        format!("{body}.{signature}")
    }

    fn token_is_valid(&self, token: &str) -> bool {
        if !self.password_login_enabled() {
            return false;
        }
        let Some((body, signature)) = token.split_once('.') else { return false };
        let Ok(signature) = URL_SAFE_NO_PAD.decode(signature) else { return false };
        if self.mac(body).verify_slice(&signature).is_err() {
            return false;
        }
        URL_SAFE_NO_PAD
            .decode(body)
            .ok()
            .and_then(|raw| serde_json::from_slice::<Value>(&raw).ok())
            .and_then(|payload| payload["exp"].as_u64())
            .is_some_and(|exp| exp > now_ms())
    }

    pub fn is_admin(&self, headers: &HeaderMap) -> bool {
        let get = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
        if get("authorization").and_then(|value| value.strip_prefix("Bearer ")).is_some_and(|token| self.token_is_valid(token)) {
            return true;
        }
        !self.api_key.is_empty() && get("x-admin-key").is_some_and(|key| bool::from(key.as_bytes().ct_eq(self.api_key.as_bytes())))
    }
}

/// Extractor that guards a route. Put it before the body so strangers cannot make the server read uploads.
pub struct Admin;

impl FromRequestParts<App> for Admin {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, app: &App) -> Result<Self, ApiError> {
        if !app.auth.password_login_enabled() && app.auth.api_key.is_empty() {
            return Err(api_error(StatusCode::SERVICE_UNAVAILABLE, "Admin auth is not configured on the server"));
        }
        if !app.auth.is_admin(&parts.headers) {
            return Err(api_error(StatusCode::UNAUTHORIZED, "Unauthorized"));
        }
        Ok(Admin)
    }
}

// The server only listens on localhost behind cloudflared, which always sets cf-connecting-ip.
fn client_ip(headers: &HeaderMap) -> String {
    headers.get("cf-connecting-ip").and_then(|value| value.to_str().ok()).unwrap_or("local").to_string()
}

pub async fn login(State(app): State<App>, headers: HeaderMap, body: Bytes) -> Result<Response, ApiError> {
    if !app.auth.password_login_enabled() {
        return Err(api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "Password login is not configured. Run npm run admin:set-password on the server.",
        ));
    }
    let password = text(&parse_json(&body)?["password"]);
    let ip = client_ip(&headers);

    // Held while hashing: parallel guesses must not slip past the limit or stack up 16 MB scrypt buffers.
    let mut attempts = app.login_attempts.lock().await;
    let now = Instant::now();
    attempts.retain(|_, (_, reset_at)| *reset_at > now);
    if let Some((failures, reset_at)) = attempts.get(&ip)
        && *failures >= LOGIN_MAX_FAILURES
    {
        let wait = (*reset_at - now).as_secs() + 1;
        let error = api_error(StatusCode::TOO_MANY_REQUESTS, format!("Too many attempts. Try again in {} min.", wait.div_ceil(60)));
        return Ok(([(header::RETRY_AFTER, wait.to_string())], error).into_response());
    }

    let stored = app.auth.password_hash.clone();
    let correct = tokio::task::spawn_blocking(move || verify_password(&stored, &password)).await.unwrap_or(false);
    if !correct {
        attempts.entry(ip).or_insert((0, now + LOGIN_WINDOW)).0 += 1;
        return Err(api_error(StatusCode::UNAUTHORIZED, "Wrong password"));
    }
    attempts.remove(&ip);

    let expires_at = now_ms() + app.auth.token_ttl_ms;
    Ok(Json(json!({ "token": app.auth.sign_token(expires_at), "expiresAt": expires_at })).into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    // Both values produced by Node: scryptSync('correct horse battery', salt, 32) and the old signToken().
    const NODE_HASH: &str = "scrypt:00112233445566778899aabbccddeeff:8cc0de9218d3d6723ae203a934c046cf2bb9aa70723c2cf4b1cf06ca35c89adb";
    const NODE_TOKEN: &str = "eyJzdWIiOiJhZG1pbiIsImV4cCI6NDEwMjQ0NDgwMDAwMH0.jLdLkTKw_LAoXh2cZD5p3mMymGx3G9jreOBIkq-39oU";

    fn auth() -> Auth {
        Auth { api_key: String::new(), password_hash: NODE_HASH.into(), token_secret: "test-secret".into(), token_ttl_ms: 1000 }
    }

    #[test]
    fn accepts_hashes_written_by_node() {
        assert!(verify_password(NODE_HASH, "correct horse battery"));
        assert!(!verify_password(NODE_HASH, "correct horse batterz"));
        assert!(!verify_password("", ""));
        assert!(!verify_password("scrypt::", ""));
    }

    #[test]
    fn tokens_match_node_and_expire() {
        let auth = auth();
        assert!(auth.token_is_valid(NODE_TOKEN));
        assert!(auth.token_is_valid(&auth.sign_token(now_ms() + 5000)));
        assert!(!auth.token_is_valid(&auth.sign_token(now_ms() - 1)));
        assert!(!auth.token_is_valid(&format!("{NODE_TOKEN}x")));
        assert!(!Auth { password_hash: "scrypt:00:00".into(), ..auth }.token_is_valid(NODE_TOKEN));
    }

    #[test]
    fn empty_api_key_never_matches() {
        let mut headers = HeaderMap::new();
        headers.insert("x-admin-key", "".parse().unwrap());
        assert!(!auth().is_admin(&headers));
    }
}

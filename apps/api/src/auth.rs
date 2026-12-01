use std::{io::Read, net::SocketAddr};

use axum::{
    Json,
    extract::{ConnectInfo, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{AppendHeaders, IntoResponse, Response},
};
use chrono::Utc;
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{PgPool, Postgres, Transaction};
use subtle::ConstantTimeEq;
use uuid::Uuid;

use crate::{App, Error, Result, data};

const IDLE: i64 = 1800;
const MAX_AGE: i64 = 43200;
const COOKIE: &str = "paaredi_session";
const REMEMBER_COOKIE: &str = "paaredi_remembered";

#[derive(Clone, Serialize, sqlx::FromRow)]
pub struct Actor {
    pub uid: i32,
    pub username: String,
    pub email: Option<String>,
    pub role: String,
    pub must_change_password: bool,
    #[serde(skip)]
    pub auth_version: Uuid,
    #[serde(skip)]
    pub auth_epoch: Uuid,
}

impl Actor {
    pub fn rw(&self) -> Option<i32> {
        self.role
            .strip_prefix("RW")
            .and_then(|value| value.parse().ok())
    }

    pub fn view(&self) -> Value {
        let mut result = json!(self);
        result["rw_scope"] = json!(self.rw());
        result
    }

    pub fn scope(&self) -> Result<Option<i32>> {
        match self.role.as_str() {
            "ADMIN" | "SUPERADMIN" => Ok(None),
            _ => self.rw().map(Some).ok_or_else(Error::denied),
        }
    }
}

#[derive(Deserialize, Serialize)]
pub struct Session {
    csrf: String,
    expires: i64,
    actor: Option<(i32, Uuid, Uuid)>,
    #[serde(default)]
    remember_me: bool,
}

impl Session {
    fn ttl_at(&self, now: i64) -> Option<i64> {
        let permanent = self.remember_me && self.actor.is_some();
        (!permanent).then(|| self.expires.saturating_sub(now).min(IDLE))
    }
}

pub fn token() -> String {
    hex::encode(rand::random::<[u8; 32]>())
}

fn cookie_token(headers: &HeaderMap) -> Option<&str> {
    let cookies = headers.get(header::COOKIE)?.to_str().ok()?;
    // A delayed renewal from another tab must not supersede a newer login.
    [COOKIE, REMEMBER_COOKIE].into_iter().find_map(|wanted| {
        cookies
            .split(';')
            .filter_map(|cookie| cookie.trim().split_once('='))
            .find(|(name, value)| {
                *name == wanted && value.len() == 64 && value.bytes().all(|c| c.is_ascii_hexdigit())
            })
            .map(|(_, value)| value)
    })
}

enum CookieLifetime {
    Browser,
    MaxAge(i64),
    Permanent,
}

fn cookie(name: &str, secure: bool, id: &str, lifetime: CookieLifetime) -> HeaderValue {
    let mut value = format!("{name}={id}; Path=/; HttpOnly; SameSite=Lax");
    match lifetime {
        CookieLifetime::Browser => {}
        CookieLifetime::MaxAge(seconds) => value.push_str(&format!("; Max-Age={seconds}")),
        CookieLifetime::Permanent => value.push_str("; Expires=Fri, 31 Dec 9999 23:59:59 GMT"),
    }
    if secure {
        value.push_str("; Secure");
    }
    HeaderValue::from_str(&value).expect("cookie contains only known ASCII")
}

async fn write_session(app: &App, id: &str, session: &Session) -> Result<()> {
    let serialized = serde_json::to_string(session).map_err(|_| Error::unavailable())?;
    let key = format!("session:{id}");
    let mut redis = app.redis.clone();
    match session.ttl_at(Utc::now().timestamp()) {
        None => redis.set::<_, _, ()>(key, serialized).await?,
        Some(ttl) => {
            redis
                .set_ex::<_, _, ()>(key, serialized, ttl.max(1) as u64)
                .await?
        }
    }
    Ok(())
}

async fn new_session(
    app: &App,
    actor: Option<&Actor>,
    remember_me: bool,
) -> Result<(Session, HeaderValue)> {
    let id = token();
    let remember_me = remember_me && actor.is_some();
    let session = Session {
        csrf: token(),
        expires: if remember_me {
            0
        } else {
            Utc::now().timestamp() + MAX_AGE
        },
        actor: actor.map(|actor| (actor.uid, actor.auth_version, actor.auth_epoch)),
        remember_me,
    };
    write_session(app, &id, &session).await?;
    let lifetime = if remember_me {
        CookieLifetime::Permanent
    } else if actor.is_some() {
        CookieLifetime::Browser
    } else {
        CookieLifetime::MaxAge(MAX_AGE)
    };
    Ok((session, cookie(COOKIE, app.secure, &id, lifetime)))
}

async fn read_session(app: &App, headers: &HeaderMap) -> Result<Option<Session>> {
    let Some(id) = cookie_token(headers) else {
        return Ok(None);
    };
    let key = format!("session:{id}");
    let mut redis = app.redis.clone();
    let raw: Option<String> = redis.get(&key).await?;
    let Some(raw) = raw else { return Ok(None) };
    let session: Session = serde_json::from_str(&raw).map_err(|_| Error::unavailable())?;
    let Some(ttl) = session.ttl_at(Utc::now().timestamp()) else {
        // Older remembered sessions have a Redis expiry. PERSIST cannot recreate a deleted key.
        if session.expires != 0 {
            redis.persist::<_, bool>(&key).await?;
        }
        return Ok(Some(session));
    };
    if ttl <= 0 {
        return Ok(None);
    }
    let extended: bool = redis.expire(key, ttl).await?;
    Ok(extended.then_some(session))
}

async fn drop_session(app: &App, headers: &HeaderMap) -> Result<()> {
    if let Some(id) = cookie_token(headers) {
        app.redis
            .clone()
            .del::<_, ()>(format!("session:{id}"))
            .await?;
    }
    Ok(())
}

async fn actor_for(app: &App, session: &Session) -> Result<Option<Actor>> {
    let Some((uid, version, epoch)) = session.actor else {
        return Ok(None);
    };
    Ok(sqlx::query_as(
        "SELECT uid, username, email, role, must_change_password, auth_version, auth_epoch
         FROM users CROSS JOIN system_state WHERE uid=$1 AND auth_version=$2 AND auth_epoch=$3",
    )
    .bind(uid)
    .bind(version)
    .bind(epoch)
    .fetch_optional(&app.db)
    .await?)
}

fn loopback_http_origin(origin: &str) -> Option<(&str, &str)> {
    let rest = origin.strip_prefix("http://")?;
    let (host, port) = if let Some(after) = rest.strip_prefix("localhost") {
        ("localhost", after)
    } else if let Some(after) = rest.strip_prefix("127.0.0.1") {
        ("127.0.0.1", after)
    } else {
        return None;
    };
    if port.is_empty() {
        return Some((host, ""));
    }
    let digits = port.strip_prefix(':')?;
    if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    digits.parse::<u16>().ok().filter(|&value| value > 0)?;
    Some((host, port))
}

fn origin_allowed(configured: &str, supplied: &str) -> bool {
    if supplied == configured {
        return true;
    }
    let Some((cfg_host, cfg_port)) = loopback_http_origin(configured) else {
        return false;
    };
    let Some((sup_host, sup_port)) = loopback_http_origin(supplied) else {
        return false;
    };
    cfg_port == sup_port && cfg_host != sup_host
}

fn verify_origin_header(configured: &str, headers: &HeaderMap) -> Result<()> {
    let Some(origin) = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
    else {
        return Err(Error::denied());
    };
    if !origin_allowed(configured, origin) {
        return Err(Error::denied());
    }
    Ok(())
}

fn verify_origin(app: &App, headers: &HeaderMap) -> Result<()> {
    verify_origin_header(&app.origin, headers)
}

pub async fn checked_session(app: &App, headers: &HeaderMap, write: bool) -> Result<Session> {
    if write {
        verify_origin(app, headers)?;
    }
    let session = read_session(app, headers)
        .await?
        .ok_or_else(Error::unauth)?;
    if write {
        let csrf = headers
            .get("x-csrf-token")
            .map(HeaderValue::as_bytes)
            .unwrap_or_default();
        if !bool::from(session.csrf.as_bytes().ct_eq(csrf)) {
            return Err(Error::denied());
        }
    }
    Ok(session)
}

pub async fn require(
    app: &App,
    headers: &HeaderMap,
    write: bool,
    allow_temporary: bool,
) -> Result<Actor> {
    let session = checked_session(app, headers, write).await?;
    let actor = actor_for(app, &session).await?.ok_or_else(Error::unauth)?;
    if actor.must_change_password && !allow_temporary {
        return Err(Error::denied());
    }
    Ok(actor)
}

pub async fn mutation(app: &App, actor: &Actor) -> Result<Transaction<'static, Postgres>> {
    let mut tx = app.db.begin().await?;
    let epoch: Uuid = sqlx::query_scalar("SELECT auth_epoch FROM system_state FOR UPDATE")
        .fetch_one(&mut *tx)
        .await?;
    let version: Option<Uuid> = sqlx::query_scalar("SELECT auth_version FROM users WHERE uid=$1")
        .bind(actor.uid)
        .fetch_optional(&mut *tx)
        .await?;
    if epoch != actor.auth_epoch || version != Some(actor.auth_version) {
        return Err(Error::unauth());
    }
    Ok(tx)
}

pub async fn audit(
    tx: &mut Transaction<'_, Postgres>,
    actor: &Actor,
    operation: &str,
    target: Option<i32>,
    metadata: Value,
) -> Result<()> {
    sqlx::query("INSERT INTO audit_logs (actor_uid,actor_username,actor_role,operation,object_id,request_id,metadata) VALUES ($1,$2,$3,$4,$5,$6,$7)")
        .bind(actor.uid).bind(&actor.username).bind(&actor.role).bind(operation).bind(target).bind(Uuid::new_v4()).bind(metadata)
        .execute(&mut **tx).await?;
    Ok(())
}

pub async fn session(State(app): State<App>, headers: HeaderMap) -> Result<Response> {
    if let Some(session) = read_session(&app, &headers).await? {
        let actor = actor_for(&app, &session).await?;
        if session.actor.is_none() || actor.is_some() {
            let mut response =
                data(json!({"user":actor.map(|user| user.view()),"csrf_token":session.csrf}))
                    .into_response();
            if session.remember_me
                && session.actor.is_some()
                && let Some(id) = cookie_token(&headers)
            {
                // Browsers cap cookie lifetimes, so renew upon authenticated app startup.
                response.headers_mut().insert(
                    header::SET_COOKIE,
                    cookie(REMEMBER_COOKIE, app.secure, id, CookieLifetime::Permanent),
                );
            }
            return Ok(response);
        }
        drop_session(&app, &headers).await?;
    }
    let (session, cookie) = new_session(&app, None, false).await?;
    Ok((
        [(header::SET_COOKIE, cookie)],
        data(json!({"user":null,"csrf_token":session.csrf})),
    )
        .into_response())
}

pub async fn me(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    Ok(data(require(&app, &headers, false, true).await?.view()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Credentials {
    username: String,
    password: String,
    #[serde(default)]
    remember_me: bool,
}

pub async fn throttle(app: &App, key: String, max: i64, seconds: i64) -> Result<()> {
    let count: i64 = redis::cmd("EVAL")
        .arg("local n=redis.call('INCR', KEYS[1]); if n==1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return n")
        .arg(1).arg(key).arg(seconds).query_async(&mut app.redis.clone()).await?;
    if count > max {
        return Err(Error(
            StatusCode::TOO_MANY_REQUESTS,
            "rate_limited",
            "Terlalu banyak percobaan. Coba lagi nanti.",
            None,
        ));
    }
    Ok(())
}

pub async fn verify(app: &App, password: String, hash: String) -> Result<bool> {
    let _permit = app.work.acquire().await.map_err(|_| Error::unavailable())?;
    tokio::task::spawn_blocking(move || bcrypt::verify(password, &hash).unwrap_or(false))
        .await
        .map_err(|_| Error::unavailable())
}

pub async fn password_hash(app: &App, password: String) -> Result<String> {
    if !(12..=72).contains(&password.len()) {
        return Err(Error::bad("Password harus memiliki panjang 12–72 byte."));
    }
    let _permit = app.work.acquire().await.map_err(|_| Error::unavailable())?;
    tokio::task::spawn_blocking(move || bcrypt::hash(password, 12))
        .await
        .map_err(|_| Error::unavailable())?
        .map_err(|_| Error::bad("Password tidak dapat diproses."))
}

pub async fn login(
    State(app): State<App>,
    ConnectInfo(address): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(input): Json<Credentials>,
) -> Result<Response> {
    checked_session(&app, &headers, true).await?;
    let username = input.username.trim().to_lowercase();
    let key = format!("login:user:{}:{username}", app.client_ip(&headers, address));
    throttle(
        &app,
        format!("login:ip:{}", app.client_ip(&headers, address)),
        30,
        900,
    )
    .await?;
    if username.len() > 80 {
        return Err(Error::unauth());
    }
    throttle(&app, key.clone(), 5, 900).await?;
    let row: Option<(i32,String,Uuid,Uuid)> = sqlx::query_as(
        "SELECT uid,password_hash,auth_version,auth_epoch FROM users CROSS JOIN system_state WHERE username=$1"
    ).bind(username).fetch_optional(&app.db).await?;
    let supplied_hash = row
        .as_ref()
        .map(|row| row.1.as_str())
        .unwrap_or("$2b$12$7jSq4IYIzg.Ei4PFJ7J5V.K.cM9fLrppWjTyW.KTbOyrmMKpDSY2G");
    let verified = input.password.len() <= 72
        && verify(&app, input.password, supplied_hash.to_owned()).await?;
    let Some((uid, _, version, epoch)) = row.filter(|_| verified) else {
        return Err(Error::unauth());
    };
    let identity = Session {
        actor: Some((uid, version, epoch)),
        csrf: String::new(),
        expires: 0,
        remember_me: false,
    };
    let actor = actor_for(&app, &identity)
        .await?
        .ok_or_else(Error::unauth)?;
    app.redis.clone().del::<_, ()>(key).await?;
    drop_session(&app, &headers).await?;
    let (_, session_cookie) = new_session(&app, Some(&actor), input.remember_me).await?;
    Ok((
        AppendHeaders([
            (header::SET_COOKIE, session_cookie),
            (
                header::SET_COOKIE,
                cookie(REMEMBER_COOKIE, app.secure, "", CookieLifetime::MaxAge(0)),
            ),
        ]),
        data(actor.view()),
    )
        .into_response())
}

pub async fn logout(State(app): State<App>, headers: HeaderMap) -> Result<Response> {
    checked_session(&app, &headers, true).await?;
    drop_session(&app, &headers).await?;
    Ok((StatusCode::NO_CONTENT, clear_cookies(app.secure)).into_response())
}

fn clear_cookies(secure: bool) -> AppendHeaders<[(header::HeaderName, HeaderValue); 2]> {
    AppendHeaders([COOKIE, REMEMBER_COOKIE].map(|name| {
        (
            header::SET_COOKIE,
            cookie(name, secure, "", CookieLifetime::MaxAge(0)),
        )
    }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PasswordChange {
    current_password: String,
    new_password: String,
    confirm_password: String,
}

pub async fn change_password(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<PasswordChange>,
) -> Result<Response> {
    let actor = require(&app, &headers, true, true).await?;
    if input.new_password != input.confirm_password {
        return Err(Error::bad("Konfirmasi password berbeda."));
    }
    let old_hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE uid=$1")
        .bind(actor.uid)
        .fetch_one(&app.db)
        .await?;
    if input.current_password.len() > 72 || !verify(&app, input.current_password, old_hash).await? {
        return Err(Error::bad("Password saat ini salah."));
    }
    let hash = password_hash(&app, input.new_password).await?;
    let mut tx = mutation(&app, &actor).await?;
    sqlx::query("UPDATE users SET password_hash=$1,must_change_password=false,auth_version=gen_random_uuid(),updated_at=now() WHERE uid=$2")
        .bind(hash).bind(actor.uid).execute(&mut *tx).await?;
    sqlx::query("UPDATE system_state SET user_revision=user_revision+1")
        .execute(&mut *tx)
        .await?;
    audit(
        &mut tx,
        &actor,
        "password_change",
        Some(actor.uid),
        json!({}),
    )
    .await?;
    tx.commit().await?;
    let _ = drop_session(&app, &headers).await;
    Ok((StatusCode::NO_CONTENT, clear_cookies(app.secure)).into_response())
}

pub fn identity(username: &str, email: &str) -> Result<(String, String)> {
    let username = username.trim().to_lowercase();
    let email = email.trim().to_lowercase();
    let valid_email = email.split_once('@').is_some_and(|(local, domain)| {
        !local.is_empty()
            && domain.contains('.')
            && !domain.contains('@')
            && !domain.starts_with('.')
            && !domain.ends_with('.')
    });
    if username.is_empty()
        || username.chars().count() > 20
        || username.chars().any(char::is_whitespace)
        || email.chars().count() > 50
        || email.chars().any(char::is_whitespace)
        || !valid_email
    {
        return Err(Error::bad("Username atau alamat email tidak valid."));
    }
    Ok((username, email))
}

pub async fn bootstrap(db: &PgPool) -> anyhow::Result<()> {
    let (username, email) = identity(
        &std::env::var("BOOTSTRAP_USERNAME")?,
        &std::env::var("BOOTSTRAP_EMAIL")?,
    )
    .map_err(|_| anyhow::anyhow!("invalid bootstrap identity"))?;
    let mut password = String::new();
    std::io::stdin().take(75).read_to_string(&mut password)?;
    let password = password.strip_suffix('\n').unwrap_or(&password);
    anyhow::ensure!(
        (12..=72).contains(&password.len()),
        "provide a 12–72 byte password on stdin"
    );
    let mut tx = db.begin().await?;
    sqlx::query("SELECT singleton FROM system_state FOR UPDATE")
        .execute(&mut *tx)
        .await?;
    let exists: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM users WHERE role='SUPERADMIN')")
            .fetch_one(&mut *tx)
            .await?;
    anyhow::ensure!(!exists, "a SUPERADMIN already exists");
    sqlx::query(
        "INSERT INTO users(username,email,password_hash,role) VALUES($1,$2,$3,'SUPERADMIN')",
    )
    .bind(username)
    .bind(email)
    .bind(bcrypt::hash(password, 12)?)
    .execute(&mut *tx)
    .await?;
    sqlx::query("UPDATE system_state SET user_revision=user_revision+1")
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_sessions_and_login_requests_default_to_short_lived() {
        let session: Session =
            serde_json::from_value(json!({"csrf":"test","expires":4000,"actor":null})).unwrap();
        assert!(!session.remember_me);
        assert_eq!(session.ttl_at(1000), Some(IDLE));
        assert_eq!(session.ttl_at(3900), Some(100));

        let credentials: Credentials =
            serde_json::from_value(json!({"username":"user","password":"test"})).unwrap();
        assert!(!credentials.remember_me);
    }

    #[test]
    fn remembered_sessions_have_no_ttl_including_previous_records() {
        let mut session = Session {
            csrf: "test".into(),
            expires: 0,
            actor: Some((1, Uuid::nil(), Uuid::nil())),
            remember_me: true,
        };
        assert_eq!(session.ttl_at(i64::MAX), None);
        session.expires = 2_592_000;
        assert_eq!(session.ttl_at(2_592_001), None);
        session.actor = None;
        assert_eq!(session.ttl_at(1000), Some(IDLE));
    }

    #[test]
    fn cookie_persistence_is_explicit_and_logout_expires_the_same_cookie() {
        let browser = cookie(COOKIE, true, "test", CookieLifetime::Browser);
        let persistent = cookie(COOKIE, true, "test", CookieLifetime::Permanent);
        let logout = cookie(COOKIE, true, "", CookieLifetime::MaxAge(0));
        assert_eq!(
            browser.to_str().unwrap(),
            "paaredi_session=test; Path=/; HttpOnly; SameSite=Lax; Secure"
        );
        assert_eq!(
            persistent.to_str().unwrap(),
            "paaredi_session=test; Path=/; HttpOnly; SameSite=Lax; Expires=Fri, 31 Dec 9999 23:59:59 GMT; Secure"
        );
        assert_eq!(
            logout.to_str().unwrap(),
            "paaredi_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure"
        );
    }

    #[test]
    fn renewal_cookie_bridges_expiry_without_overwriting_a_rotated_login() {
        let old = "a".repeat(64);
        let new = "b".repeat(64);
        let mut headers = HeaderMap::new();
        headers.insert(
            header::COOKIE,
            format!("{REMEMBER_COOKIE}={old}").parse().unwrap(),
        );
        assert_eq!(cookie_token(&headers), Some(old.as_str()));
        for both in [
            format!("{REMEMBER_COOKIE}={old}; {COOKIE}={new}"),
            format!("{COOKIE}={new}; {REMEMBER_COOKIE}={old}"),
        ] {
            headers.insert(header::COOKIE, both.parse().unwrap());
            assert_eq!(cookie_token(&headers), Some(new.as_str()));
        }
    }

    fn headers_with_origin(origin: Option<&str>) -> HeaderMap {
        let mut headers = HeaderMap::new();
        if let Some(origin) = origin {
            headers.insert(
                header::ORIGIN,
                HeaderValue::from_str(origin).expect("valid header value"),
            );
        }
        headers
    }

    #[test]
    fn verify_origin_allows_exact_and_same_port_http_loopback_aliases() {
        let configured = "http://127.0.0.1:5173";
        assert!(verify_origin_header(configured, &headers_with_origin(Some("http://127.0.0.1:5173"))).is_ok());
        assert!(verify_origin_header(configured, &headers_with_origin(Some("http://localhost:5173"))).is_ok());

        let configured_localhost = "http://localhost:5173";
        assert!(verify_origin_header(configured_localhost, &headers_with_origin(Some("http://localhost:5173"))).is_ok());
        assert!(verify_origin_header(configured_localhost, &headers_with_origin(Some("http://127.0.0.1:5173"))).is_ok());

        let configured_default_port = "http://127.0.0.1";
        assert!(verify_origin_header(configured_default_port, &headers_with_origin(Some("http://localhost"))).is_ok());
    }

    #[test]
    fn verify_origin_rejects_missing_foreign_port_and_scheme_mismatches() {
        let configured = "http://127.0.0.1:5173";
        for rejected in [
            None,
            Some(""),
            Some("null"),
            Some("http://localhost"),
            Some("http://127.0.0.1"),
            Some("http://localhost:5174"),
            Some("http://127.0.0.1:5174"),
            Some("http://localhost:05173"),
            Some("https://localhost:5173"),
            Some("https://127.0.0.1:5173"),
            Some("http://localhost:5173/"),
            Some("http://localhost.evil.com:5173"),
            Some("http://127.0.0.1.evil.com:5173"),
            Some("http://evil.com:5173"),
        ] {
            let err = verify_origin_header(configured, &headers_with_origin(rejected))
                .expect_err("origin must be rejected");
            assert_eq!(err.0, StatusCode::FORBIDDEN);
        }

        let mut non_utf8 = HeaderMap::new();
        non_utf8.insert(
            header::ORIGIN,
            HeaderValue::from_bytes(b"http://localhost:5173/\xff").expect("valid raw header"),
        );
        assert_eq!(
            verify_origin_header(configured, &non_utf8)
                .expect_err("non-utf8 origin must be rejected")
                .0,
            StatusCode::FORBIDDEN
        );
    }

    #[test]
    fn verify_origin_keeps_https_and_non_loopback_origins_exact() {
        let https_loopback = "https://127.0.0.1:5173";
        assert!(verify_origin_header(https_loopback, &headers_with_origin(Some("https://127.0.0.1:5173"))).is_ok());
        assert_eq!(
            verify_origin_header(https_loopback, &headers_with_origin(Some("https://localhost:5173")))
                .expect_err("https loopback must stay exact")
                .0,
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            verify_origin_header(https_loopback, &headers_with_origin(Some("http://127.0.0.1:5173")))
                .expect_err("http must not match https")
                .0,
            StatusCode::FORBIDDEN
        );

        let prod = "https://paaredi.example.com";
        assert!(verify_origin_header(prod, &headers_with_origin(Some("https://paaredi.example.com"))).is_ok());
        for foreign in [
            Some("http://localhost:5173"),
            Some("http://127.0.0.1:5173"),
            Some("https://evil.example.com"),
            None,
        ] {
            assert_eq!(
                verify_origin_header(prod, &headers_with_origin(foreign))
                    .expect_err("production origin must stay exact")
                    .0,
                StatusCode::FORBIDDEN
            );
        }
    }
}

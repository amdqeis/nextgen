use std::{env, net::SocketAddr};

use axum::{
    Json,
    extract::{ConnectInfo, State},
    http::{HeaderMap, StatusCode},
};
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    transport::smtp::authentication::Credentials,
};
use rand::Rng;
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{
    App, Error, Result,
    auth::{self, Actor},
    data,
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    email: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Confirm {
    challenge_id: String,
    otp: String,
    new_password: String,
    confirm_password: String,
}

#[derive(Serialize, Deserialize)]
struct Challenge {
    uid: i32,
    version: Uuid,
    epoch: Uuid,
    hash: String,
}

fn key(value: &str) -> String {
    hex::encode(Sha256::digest(value.as_bytes()))
}

fn transport() -> Result<(AsyncSmtpTransport<Tokio1Executor>, String)> {
    let host = env::var("SMTP_HOST").map_err(|_| Error::unavailable())?;
    let from = env::var("SMTP_FROM").map_err(|_| Error::unavailable())?;
    let username = env::var("SMTP_USERNAME").map_err(|_| Error::unavailable())?;
    let password = env::var("SMTP_PASSWORD").map_err(|_| Error::unavailable())?;
    let mode = env::var("SMTP_TLS_MODE").unwrap_or_else(|_| "starttls".into());
    let (builder, default_port) = match mode.as_str() {
        "starttls" => (
            AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&host),
            587,
        ),
        "tls" => (AsyncSmtpTransport::<Tokio1Executor>::relay(&host), 465),
        _ => return Err(Error::unavailable()),
    };
    let port = env::var("SMTP_PORT")
        .ok()
        .filter(|value| !value.is_empty())
        .map(|value| value.parse::<u16>())
        .transpose()
        .map_err(|_| Error::unavailable())?
        .unwrap_or(default_port);
    Ok((
        builder
            .map_err(|_| Error::unavailable())?
            .port(port)
            .credentials(Credentials::new(username, password))
            .timeout(Some(std::time::Duration::from_secs(10)))
            .build(),
        from,
    ))
}

pub async fn request(
    State(app): State<App>,
    ConnectInfo(address): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(input): Json<Request>,
) -> Result<(StatusCode, Json<Value>)> {
    auth::checked_session(&app, &headers, true).await?;
    let email = input.email.trim().to_lowercase();
    let (_, email) = auth::identity("reset", &email)?;
    let identity = key(&email);
    auth::throttle(
        &app,
        format!("otp:ip:{}", app.client_ip(&headers, address)),
        20,
        3600,
    )
    .await?;
    auth::throttle(&app, format!("otp:email:{identity}"), 3, 3600).await?;
    let (smtp, from) = transport()?;
    let from = from.parse().map_err(|_| Error::unavailable())?;
    if !smtp
        .test_connection()
        .await
        .map_err(|_| Error::unavailable())?
    {
        return Err(Error::unavailable());
    }
    let challenge_id = auth::token();
    let actor: Option<Actor> = sqlx::query_as(
        "SELECT uid,username,email,role,must_change_password,auth_version,auth_epoch
        FROM users CROSS JOIN system_state WHERE email=$1",
    )
    .bind(&email)
    .fetch_optional(&app.db)
    .await?;
    if let Some(actor) = actor {
        let otp = format!("{:06}", rand::rng().random_range(0..1_000_000));
        let message = Message::builder()
            .from(from)
            .to(email
                .parse()
                .map_err(|_| Error::bad("Email tidak valid."))?)
            .subject("Kode reset password PAAREDI")
            .body(format!(
                "Kode Anda: {otp}. Kode ini berlaku selama 10 menit."
            ))
            .map_err(|_| Error::unavailable())?;
        let challenge = Challenge {
            uid: actor.uid,
            version: actor.auth_version,
            epoch: actor.auth_epoch,
            hash: key(&format!("{challenge_id}:{otp}")),
        };
        let id_key = format!("otp:challenge:{challenge_id}");
        let pointer = format!("otp:current:{}", actor.uid);
        let raw = serde_json::to_string(&challenge).map_err(|_| Error::unavailable())?;
        let _: () = redis::pipe()
            .atomic()
            .set_ex(&id_key, raw, 600)
            .ignore()
            .set_ex(&pointer, &challenge_id, 600)
            .ignore()
            .query_async(&mut app.redis.clone())
            .await?;
        if smtp.send(message).await.is_err() {
            let _ = app.redis.clone().del::<_, ()>(&id_key).await;
            // A mailbox-specific error must not disclose that the account exists.
            eprintln!("PAAREDI SMTP did not accept a password-reset message");
        }
    }
    Ok((
        StatusCode::ACCEPTED,
        data(
            json!({"challenge_id":challenge_id,"message":"Jika akun memenuhi syarat, kode reset akan dikirim."}),
        ),
    ))
}

pub async fn confirm(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Confirm>,
) -> Result<StatusCode> {
    auth::checked_session(&app, &headers, true).await?;
    if input.challenge_id.len() != 64
        || !input.challenge_id.bytes().all(|ch| ch.is_ascii_hexdigit())
        || input.otp.len() != 6
        || !input.otp.bytes().all(|ch| ch.is_ascii_digit())
    {
        return Err(Error::bad("Kode reset tidak valid atau sudah kedaluwarsa."));
    }
    if input.new_password != input.confirm_password {
        return Err(Error::bad("Konfirmasi password berbeda."));
    }
    if !(12..=72).contains(&input.new_password.len()) {
        return Err(Error::bad("Password harus memiliki panjang 12–72 byte."));
    }
    let id_key = format!("otp:challenge:{}", input.challenge_id);
    let mut connection = app.redis.clone();
    let raw: Option<String> = connection.get(&id_key).await?;
    let invalid = || Error::bad("Kode reset tidak valid atau sudah kedaluwarsa.");
    let raw = raw.ok_or_else(invalid)?;
    let challenge: Challenge = serde_json::from_str(&raw).map_err(|_| Error::unavailable())?;
    let pointer = format!("otp:current:{}", challenge.uid);
    let attempts = format!("otp:attempt:{}", input.challenge_id);
    let matched:i32=redis::cmd("EVAL").arg(
        "if redis.call('GET',KEYS[1])~=ARGV[1] or redis.call('GET',KEYS[2])~=ARGV[2] then return 0 end
         local n=redis.call('INCR',KEYS[3]); if n==1 then redis.call('EXPIRE',KEYS[3],600) end
         if n>5 then return 0 end
         if ARGV[3]~=ARGV[4] then return 0 end
         redis.call('DEL',KEYS[1],KEYS[2],KEYS[3]); return 1")
        .arg(3).arg(&id_key).arg(pointer).arg(attempts)
        .arg(raw).arg(&input.challenge_id).arg(&challenge.hash).arg(key(&format!("{}:{}",input.challenge_id,input.otp)))
        .query_async(&mut connection).await?;
    if matched != 1 {
        return Err(invalid());
    }
    let actor: Actor = sqlx::query_as(
        "SELECT uid,username,email,role,must_change_password,auth_version,auth_epoch
        FROM users CROSS JOIN system_state WHERE uid=$1 AND auth_version=$2 AND auth_epoch=$3",
    )
    .bind(challenge.uid)
    .bind(challenge.version)
    .bind(challenge.epoch)
    .fetch_optional(&app.db)
    .await?
    .ok_or_else(invalid)?;
    let hash = auth::password_hash(&app, input.new_password).await?;
    let mut tx = auth::mutation(&app, &actor).await?;
    sqlx::query("UPDATE users SET password_hash=$1,must_change_password=false,auth_version=gen_random_uuid(),updated_at=now() WHERE uid=$2")
        .bind(hash).bind(actor.uid).execute(&mut *tx).await?;
    sqlx::query("UPDATE system_state SET user_revision=user_revision+1")
        .execute(&mut *tx)
        .await?;
    auth::audit(
        &mut tx,
        &actor,
        "password_reset",
        Some(actor.uid),
        json!({}),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

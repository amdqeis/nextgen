mod auth;
mod children;
mod excel;
mod reports;
mod reset;
mod users;

use std::{
    env,
    net::{IpAddr, SocketAddr},
    sync::Arc,
};

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    middleware,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::Serialize;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio::sync::Semaphore;
use uuid::Uuid;

#[derive(Clone)]
struct App {
    db: PgPool,
    redis: redis::aio::ConnectionManager,
    origin: String,
    secure: bool,
    work: Arc<Semaphore>,
    behind_web_proxy: bool,
}

impl App {
    fn client_ip(&self, headers: &HeaderMap, peer: SocketAddr) -> IpAddr {
        if self.behind_web_proxy {
            return headers
                .get("x-paaredi-client-ip")
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.parse().ok())
                .unwrap_or_else(|| peer.ip());
        }
        peer.ip()
    }
}

#[derive(Debug)]
struct Error(StatusCode, &'static str, &'static str, Option<Value>);
type Result<T> = std::result::Result<T, Error>;

impl Error {
    fn bad(message: &'static str) -> Self {
        Self(
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_error",
            message,
            None,
        )
    }
    fn unauth() -> Self {
        Self(
            StatusCode::UNAUTHORIZED,
            "unauthorized",
            "Silakan masuk kembali.",
            None,
        )
    }
    fn denied() -> Self {
        Self(
            StatusCode::FORBIDDEN,
            "forbidden",
            "Anda tidak memiliki akses untuk tindakan ini.",
            None,
        )
    }
    fn missing() -> Self {
        Self(
            StatusCode::NOT_FOUND,
            "not_found",
            "Data tidak ditemukan.",
            None,
        )
    }
    fn conflict(message: &'static str) -> Self {
        Self(StatusCode::CONFLICT, "conflict", message, None)
    }
    fn unavailable() -> Self {
        Self(
            StatusCode::SERVICE_UNAVAILABLE,
            "unavailable",
            "Layanan sedang tidak tersedia. Coba lagi.",
            None,
        )
    }
}
impl From<sqlx::Error> for Error {
    fn from(error: sqlx::Error) -> Self {
        if error
            .as_database_error()
            .is_some_and(|error| error.is_unique_violation())
        {
            return Self::conflict("Data tersebut sudah digunakan.");
        }
        Self::unavailable()
    }
}
impl From<redis::RedisError> for Error {
    fn from(_: redis::RedisError) -> Self {
        Self::unavailable()
    }
}
impl IntoResponse for Error {
    fn into_response(self) -> Response {
        let mut error = json!({"code": self.1, "message": self.2});
        if let Some(fields) = self.3 {
            error["fields"] = fields;
        }
        (
            self.0,
            Json(json!({"error": error, "request_id": Uuid::new_v4()})),
        )
            .into_response()
    }
}
fn data<T: Serialize>(value: T) -> Json<Value> {
    Json(json!({"data": value}))
}
fn today() -> chrono::NaiveDate {
    chrono::Utc::now()
        .with_timezone(&chrono_tz::Asia::Jakarta)
        .date_naive()
}

async fn live() -> Json<Value> {
    data("ok")
}

async fn ready(State(app): State<App>) -> Result<Json<Value>> {
    sqlx::query_scalar::<_, bool>("SELECT singleton FROM system_state")
        .fetch_one(&app.db)
        .await?;
    tokio::time::timeout(
        std::time::Duration::from_secs(2),
        redis::cmd("PING").query_async::<String>(&mut app.redis.clone()),
    )
    .await
    .map_err(|_| Error::unavailable())??;
    Ok(data("ready"))
}

async fn private_response(request: axum::extract::Request, next: middleware::Next) -> Response {
    let mut response = next.run(request).await;
    let is_json = response
        .headers()
        .get(header::CONTENT_TYPE)
        .is_some_and(|content| content.as_bytes().starts_with(b"application/json"));
    if !is_json {
        response = match response.status() {
            StatusCode::BAD_REQUEST
            | StatusCode::UNPROCESSABLE_ENTITY
            | StatusCode::UNSUPPORTED_MEDIA_TYPE => {
                Error::bad("Parameter atau isi permintaan tidak valid.").into_response()
            }
            StatusCode::PAYLOAD_TOO_LARGE => Error(
                StatusCode::PAYLOAD_TOO_LARGE,
                "limit",
                "Ukuran permintaan melebihi batas.",
                None,
            )
            .into_response(),
            _ => response,
        };
    }
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    if env::args().nth(1).as_deref() == Some("healthcheck") {
        use std::io::{BufRead, Write};
        let address = env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".into());
        let port = address.parse::<SocketAddr>()?.port();
        let target = SocketAddr::from(([127, 0, 0, 1], port));
        let timeout = std::time::Duration::from_secs(2);
        let mut socket = std::net::TcpStream::connect_timeout(&target, timeout)?;
        socket.set_read_timeout(Some(timeout))?;
        socket.set_write_timeout(Some(timeout))?;
        socket.write_all(
            b"GET /api/v1/health/ready HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
        )?;
        let mut status = String::new();
        std::io::BufReader::new(socket).read_line(&mut status)?;
        anyhow::ensure!(status.starts_with("HTTP/1.1 200 "), "API is not ready");
        return Ok(());
    }
    let db = PgPool::connect(&env::var("DATABASE_URL")?).await?;
    sqlx::migrate!().run(&db).await?;
    match env::args().nth(1).as_deref() {
        Some("migrate") => return Ok(()),
        Some("bootstrap") => return auth::bootstrap(&db).await,
        Some(_) => anyhow::bail!("expected migrate or bootstrap"),
        None => {}
    }
    let origin = env::var("PUBLIC_APP_URL")?;
    let redis = redis::Client::open(env::var("REDIS_URL")?)?
        .get_connection_manager()
        .await?;
    let app = App {
        db,
        redis,
        secure: origin.starts_with("https://"),
        origin,
        work: Arc::new(Semaphore::new(4)),
        behind_web_proxy: env::var("BEHIND_WEB_PROXY").as_deref() == Ok("1"),
    };
    let cleanup = app.db.clone();
    tokio::spawn(async move {
        let mut schedule = tokio::time::interval(std::time::Duration::from_secs(60));
        loop {
            schedule.tick().await;
            if sqlx::query("DELETE FROM file_operations WHERE expires_at <= now()")
                .execute(&cleanup)
                .await
                .is_err()
            {
                eprintln!("PAAREDI preview cleanup could not reach the database");
            }
        }
    });
    let routes = Router::new()
        .route("/health/live", get(live))
        .route("/health/ready", get(ready))
        .route("/auth/session", get(auth::session))
        .route("/auth/login", post(auth::login))
        .route("/auth/logout", post(auth::logout))
        .route("/auth/change-password", post(auth::change_password))
        .route("/auth/password-reset/request", post(reset::request))
        .route("/auth/password-reset/confirm", post(reset::confirm))
        .route("/me", get(auth::me))
        .merge(children::router())
        .merge(users::router())
        .merge(reports::router())
        .merge(excel::router())
        .layer(DefaultBodyLimit::max(25 * 1024 * 1024 + 1024))
        .layer(middleware::from_fn(private_response))
        .with_state(app);
    let address: SocketAddr = env::var("BIND_ADDR")
        .unwrap_or_else(|_| "127.0.0.1:8080".into())
        .parse()?;
    let listener = tokio::net::TcpListener::bind(address).await?;
    eprintln!("PAAREDI API listening on {address}");
    axum::serve(
        listener,
        Router::new()
            .nest("/api/v1", routes)
            .into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
    })
    .await?;
    Ok(())
}

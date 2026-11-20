use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, patch, post},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::{Postgres, Transaction};

use crate::{
    App, Error, Result,
    auth::{self, Actor},
    data,
};

const FIELDS: &str = "uid,username,email,role,must_change_password,auth_version,auth_epoch";

pub fn admin(actor: &Actor) -> Result<()> {
    if matches!(actor.role.as_str(), "ADMIN" | "SUPERADMIN") {
        Ok(())
    } else {
        Err(Error::denied())
    }
}

pub fn role_valid(role: &str) -> bool {
    matches!(role, "USER" | "ADMIN" | "SUPERADMIN")
        || role
            .strip_prefix("RW")
            .and_then(|value| value.parse::<i32>().ok())
            .is_some_and(|rw| (1..=12).contains(&rw) && role == format!("RW{rw}"))
}

fn allowed(actor: &Actor, role: &str) -> Result<()> {
    admin(actor)?;
    if !role_valid(role) {
        return Err(Error::bad("Peran tidak valid."));
    }
    if actor.role == "ADMIN" && matches!(role, "ADMIN" | "SUPERADMIN") {
        return Err(Error::denied());
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Filters {
    page: Option<u32>,
    page_size: Option<u32>,
    search: Option<String>,
    role: Option<String>,
}

async fn list(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<Filters>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, false, false).await?;
    admin(&actor)?;
    if let Some(role) = &filters.role {
        allowed(&actor, role)?;
    }
    let page = filters.page.unwrap_or(1);
    let size = filters.page_size.unwrap_or(10);
    if page == 0 || !matches!(size, 10 | 20 | 50 | 100) {
        return Err(Error::bad("Paginasi tidak valid."));
    }
    let like = filters
        .search
        .unwrap_or_default()
        .trim()
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    let like = format!("%{like}%");
    let base =
        " FROM users CROSS JOIN system_state WHERE ($1 OR role NOT IN ('ADMIN','SUPERADMIN'))
        AND ($2::text IS NULL OR role=$2) AND (username ILIKE $3 OR coalesce(email,'') ILIKE $3)";
    let mut tx = app.db.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *tx)
        .await?;
    let total: i64 = sqlx::query_scalar(&format!("SELECT count(*){base}"))
        .bind(actor.role == "SUPERADMIN")
        .bind(&filters.role)
        .bind(&like)
        .fetch_one(&mut *tx)
        .await?;
    let rows: Vec<Actor> = sqlx::query_as(&format!(
        "SELECT {FIELDS}{base} ORDER BY uid LIMIT $4 OFFSET $5"
    ))
    .bind(actor.role == "SUPERADMIN")
    .bind(filters.role)
    .bind(like)
    .bind(i64::from(size))
    .bind(i64::from(page - 1) * i64::from(size))
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(
        json!({"data":rows.iter().map(Actor::view).collect::<Vec<_>>(),
        "pagination":{"page":page,"page_size":size,"total":total,"total_pages":((total+i64::from(size)-1)/i64::from(size)).max(1)}}),
    ))
}

async fn detail(
    State(app): State<App>,
    headers: HeaderMap,
    Path(uid): Path<i32>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, false, false).await?;
    admin(&actor)?;
    let target: Actor = sqlx::query_as(&format!(
        "SELECT {FIELDS} FROM users CROSS JOIN system_state WHERE uid=$1"
    ))
    .bind(uid)
    .fetch_optional(&app.db)
    .await?
    .ok_or_else(Error::missing)?;
    allowed(&actor, &target.role)?;
    Ok(data(target.view()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Create {
    username: String,
    email: String,
    role: String,
    temporary_password: String,
}
async fn create(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Create>,
) -> Result<(StatusCode, Json<Value>)> {
    let actor = auth::require(&app, &headers, true, false).await?;
    allowed(&actor, &input.role)?;
    let (username, email) = auth::identity(&input.username, &input.email)?;
    let hash = auth::password_hash(&app, input.temporary_password).await?;
    let mut tx = auth::mutation(&app, &actor).await?;
    let target: Actor = sqlx::query_as(&format!(
        "WITH new_user AS (INSERT INTO users(username,email,password_hash,role)
        VALUES($1,$2,$3,$4) RETURNING *) SELECT {FIELDS} FROM new_user CROSS JOIN system_state"
    ))
    .bind(username)
    .bind(email)
    .bind(hash)
    .bind(&input.role)
    .fetch_one(&mut *tx)
    .await?;
    finish(
        tx,
        &actor,
        "user_create",
        target.uid,
        json!({"role":input.role}),
    )
    .await?;
    Ok((StatusCode::CREATED, data(target.view())))
}

async fn target(tx: &mut Transaction<'_, Postgres>, actor: &Actor, uid: i32) -> Result<Actor> {
    let target: Actor = sqlx::query_as(&format!(
        "SELECT {FIELDS} FROM users CROSS JOIN system_state WHERE uid=$1"
    ))
    .bind(uid)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or_else(Error::missing)?;
    allowed(actor, &target.role)?;
    Ok(target)
}

async fn preserve_superadmin(tx: &mut Transaction<'_, Postgres>, target: &Actor) -> Result<()> {
    if target.role == "SUPERADMIN" {
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM users WHERE role='SUPERADMIN'")
            .fetch_one(&mut **tx)
            .await?;
        if count < 2 {
            return Err(Error::conflict(
                "SUPERADMIN terakhir tidak dapat dihapus atau diturunkan.",
            ));
        }
    }
    Ok(())
}

async fn finish(
    mut tx: Transaction<'_, Postgres>,
    actor: &Actor,
    operation: &str,
    uid: i32,
    metadata: Value,
) -> Result<()> {
    sqlx::query("UPDATE system_state SET user_revision=user_revision+1")
        .execute(&mut *tx)
        .await?;
    auth::audit(&mut tx, actor, operation, Some(uid), metadata).await?;
    tx.commit().await?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RoleChange {
    role: String,
}

async fn role(
    State(app): State<App>,
    headers: HeaderMap,
    Path(uid): Path<i32>,
    Json(input): Json<RoleChange>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, true, false).await?;
    allowed(&actor, &input.role)?;
    let mut tx = auth::mutation(&app, &actor).await?;
    let mut target = target(&mut tx, &actor, uid).await?;
    if target.role != input.role {
        preserve_superadmin(&mut tx, &target).await?;
        sqlx::query(
            "UPDATE users SET role=$1,auth_version=gen_random_uuid(),updated_at=now() WHERE uid=$2",
        )
        .bind(&input.role)
        .bind(uid)
        .execute(&mut *tx)
        .await?;
        let old = std::mem::replace(&mut target.role, input.role);
        finish(
            tx,
            &actor,
            "user_role",
            uid,
            json!({"before":old,"after":target.role}),
        )
        .await?;
    }
    Ok(data(target.view()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Temporary {
    temporary_password: String,
}
async fn temporary(
    State(app): State<App>,
    headers: HeaderMap,
    Path(uid): Path<i32>,
    Json(input): Json<Temporary>,
) -> Result<StatusCode> {
    let actor = auth::require(&app, &headers, true, false).await?;
    admin(&actor)?;
    if actor.uid == uid {
        return Err(Error::denied());
    }
    let hash = auth::password_hash(&app, input.temporary_password).await?;
    let mut tx = auth::mutation(&app, &actor).await?;
    target(&mut tx, &actor, uid).await?;
    sqlx::query("UPDATE users SET password_hash=$1,must_change_password=true,auth_version=gen_random_uuid(),updated_at=now() WHERE uid=$2")
        .bind(hash).bind(uid).execute(&mut *tx).await?;
    finish(tx, &actor, "user_temporary_password", uid, json!({})).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn delete(
    State(app): State<App>,
    headers: HeaderMap,
    Path(uid): Path<i32>,
) -> Result<StatusCode> {
    let actor = auth::require(&app, &headers, true, false).await?;
    admin(&actor)?;
    if actor.uid == uid {
        return Err(Error::denied());
    }
    let mut tx = auth::mutation(&app, &actor).await?;
    let target = target(&mut tx, &actor, uid).await?;
    preserve_superadmin(&mut tx, &target).await?;
    sqlx::query("DELETE FROM users WHERE uid=$1")
        .bind(uid)
        .execute(&mut *tx)
        .await?;
    finish(tx, &actor, "user_delete", uid, json!({"role":target.role})).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/users", get(list).post(create))
        .route("/users/{uid}", get(detail).delete(delete))
        .route("/users/{uid}/role", patch(role))
        .route("/users/{uid}/temporary-password", post(temporary))
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    fn actor(role: &str) -> Actor {
        Actor {
            uid: 1,
            username: "synthetic".into(),
            email: None,
            role: role.into(),
            must_change_password: false,
            auth_version: Uuid::nil(),
            auth_epoch: Uuid::nil(),
        }
    }

    #[test]
    fn permissions_cover_each_rw_and_all_account_roles() {
        let administrator = actor("ADMIN");
        let superadmin = actor("SUPERADMIN");
        for rw in 1..=12 {
            let role = format!("RW{rw}");
            let operator = actor(&role);
            assert_eq!(operator.scope().unwrap(), Some(rw));
            assert!(allowed(&operator, "USER").is_err());
            assert!(allowed(&administrator, &role).is_ok());
            assert!(allowed(&superadmin, &role).is_ok());
        }
        assert!(actor("USER").scope().is_err());
        assert_eq!(administrator.scope().unwrap(), None);
        assert_eq!(superadmin.scope().unwrap(), None);
        assert!(allowed(&administrator, "ADMIN").is_err());
        assert!(allowed(&administrator, "SUPERADMIN").is_err());
        assert!(allowed(&superadmin, "ADMIN").is_ok());
        assert!(allowed(&superadmin, "SUPERADMIN").is_ok());
        assert!(!role_valid("RW01"));
        assert!(!role_valid("RW13"));
    }
}

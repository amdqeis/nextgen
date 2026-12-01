use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    routing::get,
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{Postgres, QueryBuilder, Transaction};

use crate::{
    App, Error, Result,
    auth::{self, Actor},
    data, today,
};

#[derive(Serialize, sqlx::FromRow)]
pub struct Child {
    pub id: i32,
    pub name: String,
    pub nik: String,
    pub parent_name: String,
    pub gender: String,
    pub date_of_birth: NaiveDate,
    pub address: Option<String>,
    pub rt: Option<i32>,
    pub rw: i32,
    pub akte: String,
    pub kia: String,
    pub ktp: String,
    pub version: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Input {
    pub name: String,
    pub nik: String,
    pub parent_name: String,
    pub gender: String,
    pub date_of_birth: NaiveDate,
    pub address: Option<String>,
    pub rt: Option<i32>,
    pub rw: Option<i32>,
    #[serde(default = "no")]
    pub akte: String,
    #[serde(default = "no")]
    pub kia: String,
    #[serde(default = "no")]
    pub ktp: String,
}
fn no() -> String {
    "NO".into()
}

pub fn district(actor: &Actor, supplied: Option<i32>) -> Result<Option<i32>> {
    let scope = actor.scope()?;
    if scope.is_some() && supplied.is_some() && scope != supplied {
        return Err(Error::denied());
    }
    if supplied.is_some_and(|rw| !(1..=12).contains(&rw)) {
        return Err(Error::bad("RW harus 1–12."));
    }
    Ok(scope.or(supplied))
}

impl Input {
    pub fn validate(self, actor: &Actor) -> Result<Self> {
        self.validate_with_mode(actor, false)
    }

    pub fn validate_snapshot(self, actor: &Actor) -> Result<Self> {
        self.validate_with_mode(actor, true)
    }

    fn validate_with_mode(mut self, actor: &Actor, snapshot: bool) -> Result<Self> {
        self.rw = district(actor, self.rw)?;
        if !snapshot {
            self.name = self.name.trim().into();
            self.nik = self.nik.trim().into();
            self.parent_name = self.parent_name.trim().into();
            self.address = self
                .address
                .map(|v| v.trim().to_owned())
                .filter(|v| !v.is_empty());
        }
        let mut fields = serde_json::Map::new();
        for (key, value, max) in [
            ("name", &self.name, 100),
            ("nik", &self.nik, 50),
            ("parent_name", &self.parent_name, 100),
        ] {
            if value.trim().is_empty() || value.chars().count() > max {
                fields.insert(
                    key.into(),
                    json!([format!("Wajib diisi, maksimal {max} karakter.")]),
                );
            }
        }
        if !matches!(self.gender.as_str(), "L" | "P") {
            fields.insert("gender".into(), json!(["Pilih jenis kelamin."]));
        }
        if !snapshot && self.date_of_birth > today() {
            fields.insert(
                "date_of_birth".into(),
                json!(["Tanggal lahir melewati hari ini."]),
            );
        }
        if self.rt.is_some_and(|rt| rt < i32::from(!snapshot)) {
            fields.insert(
                "rt".into(),
                json!([if snapshot {
                    "RT tidak boleh negatif."
                } else {
                    "RT harus bilangan bulat positif."
                }]),
            );
        }
        if self.rw.is_none() {
            fields.insert("rw".into(), json!(["Pilih RW."]));
        }
        for (key, value) in [("akte", &self.akte), ("kia", &self.kia), ("ktp", &self.ktp)] {
            if !matches!(value.as_str(), "YES" | "NO") {
                fields.insert(key.into(), json!(["Pilih Ya atau Tidak."]));
            }
        }
        if !fields.is_empty() {
            return Err(Error(
                StatusCode::UNPROCESSABLE_ENTITY,
                "validation_error",
                "Periksa isian formulir.",
                Some(Value::Object(fields)),
            ));
        }
        Ok(self)
    }
}

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Filters {
    page: Option<u32>,
    page_size: Option<u32>,
    search: Option<String>,
    sort: Option<String>,
    direction: Option<String>,
    rw: Option<i32>,
    rt: Option<i32>,
}

impl Filters {
    fn validate(&self, actor: &Actor) -> Result<(Option<i32>, &str, &str)> {
        let sort = match self.sort.as_deref().unwrap_or("id") {
            value @ ("id" | "name" | "parent_name" | "gender" | "date_of_birth" | "rt" | "rw") => {
                value
            }
            _ => return Err(Error::bad("Pengurutan tidak valid.")),
        };
        let direction = match self.direction.as_deref().unwrap_or("asc") {
            "asc" => " ASC",
            "desc" => " DESC",
            _ => return Err(Error::bad("Arah pengurutan tidak valid.")),
        };
        if self.rt.is_some_and(|rt| rt < 1)
            || self
                .search
                .as_ref()
                .is_some_and(|term| term.chars().count() > 200)
        {
            return Err(Error::bad("Filter tidak valid."));
        }
        Ok((district(actor, self.rw)?, sort, direction))
    }

    fn predicate<'a>(&self, sql: &mut QueryBuilder<'a, Postgres>, rw: Option<i32>) {
        sql.push(" WHERE true");
        if let Some(rw) = rw {
            sql.push(" AND rw=").push_bind(rw);
        }
        if let Some(rt) = self.rt {
            sql.push(" AND rt=").push_bind(rt);
        }
        if let Some(term) = self
            .search
            .as_ref()
            .map(|term| term.trim())
            .filter(|term| !term.is_empty())
        {
            let pattern = format!(
                "%{}%",
                term.replace('\\', "\\\\")
                    .replace('%', "\\%")
                    .replace('_', "\\_")
            );
            sql.push(" AND (name ILIKE ")
                .push_bind(pattern.clone())
                .push(" OR nik ILIKE ")
                .push_bind(pattern.clone())
                .push(" OR parent_name ILIKE ")
                .push_bind(pattern.clone())
                .push(" OR address ILIKE ")
                .push_bind(pattern)
                .push(")");
        }
    }
}

pub async fn search(
    app: &App,
    actor: &Actor,
    filters: Filters,
    export: bool,
) -> Result<(Vec<Child>, Value)> {
    let (rw, sort, direction) = filters.validate(actor)?;
    let page = filters.page.unwrap_or(1);
    let size = filters.page_size.unwrap_or(10);
    if page == 0
        || !matches!(size, 10 | 20 | 50 | 100)
        || (export && (filters.page.is_some() || filters.page_size.is_some()))
    {
        return Err(Error::bad("Paginasi tidak valid."));
    }
    let mut tx = app.db.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *tx)
        .await?;
    let mut count = QueryBuilder::new("SELECT count(*) FROM children");
    filters.predicate(&mut count, rw);
    let total: i64 = count.build_query_scalar().fetch_one(&mut *tx).await?;
    let mut query = QueryBuilder::new("SELECT * FROM children");
    filters.predicate(&mut query, rw);
    query
        .push(" ORDER BY ")
        .push(sort)
        .push(direction)
        .push(",id ASC");
    if export {
        query.push(" LIMIT 100001");
    } else {
        query
            .push(" LIMIT ")
            .push_bind(i64::from(size))
            .push(" OFFSET ")
            .push_bind(i64::from(page - 1) * i64::from(size));
    }
    let result = query.build_query_as().fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok((
        result,
        json!({"page":page,"page_size":size,"total":total,"total_pages":((total+i64::from(size)-1)/i64::from(size)).max(1)}),
    ))
}

async fn list(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<Filters>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, false, false).await?;
    let (rows, pagination) = search(&app, &actor, filters, false).await?;
    Ok(Json(json!({"data":rows,"pagination":pagination})))
}

async fn detail(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<i32>,
) -> Result<Json<Value>> {
    let rw = auth::require(&app, &headers, false, false).await?.scope()?;
    let record: Child =
        sqlx::query_as("SELECT * FROM children WHERE id=$1 AND ($2::int IS NULL OR rw=$2)")
            .bind(id)
            .bind(rw)
            .fetch_optional(&app.db)
            .await?
            .ok_or_else(Error::missing)?;
    Ok(data(record))
}

pub async fn insert(tx: &mut Transaction<'_, Postgres>, input: Input) -> Result<Child> {
    Ok(sqlx::query_as(
        "INSERT INTO children(name,nik,parent_name,gender,date_of_birth,address,rt,rw,akte,kia,ktp)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
    )
    .bind(input.name)
    .bind(input.nik)
    .bind(input.parent_name)
    .bind(input.gender)
    .bind(input.date_of_birth)
    .bind(input.address)
    .bind(input.rt)
    .bind(input.rw)
    .bind(input.akte)
    .bind(input.kia)
    .bind(input.ktp)
    .fetch_one(&mut **tx)
    .await?)
}

pub async fn bump(tx: &mut Transaction<'_, Postgres>) -> Result<()> {
    sqlx::query("UPDATE system_state SET child_revision=child_revision+1")
        .execute(&mut **tx)
        .await?;
    Ok(())
}

async fn create(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Input>,
) -> Result<(StatusCode, Json<Value>)> {
    let actor = auth::require(&app, &headers, true, false).await?;
    let input = input.validate(&actor)?;
    let mut tx = auth::mutation(&app, &actor).await?;
    let child = insert(&mut tx, input).await?;
    bump(&mut tx).await?;
    auth::audit(
        &mut tx,
        &actor,
        "child_create",
        Some(child.id),
        json!({"rw":child.rw}),
    )
    .await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, data(child)))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Version {
    version: i32,
}

async fn update(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<i32>,
    Json(mut patch): Json<serde_json::Map<String, Value>>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, true, false).await?;
    let rw = actor.scope()?;
    let version = patch
        .remove("version")
        .and_then(|v| v.as_i64())
        .ok_or_else(|| Error::bad("Versi data wajib diisi."))?;
    let mut tx = auth::mutation(&app, &actor).await?;
    let old: Child = sqlx::query_as(
        "SELECT * FROM children WHERE id=$1 AND ($2::int IS NULL OR rw=$2) FOR UPDATE",
    )
    .bind(id)
    .bind(rw)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(Error::missing)?;
    if i64::from(old.version) != version {
        return Err(Error::conflict(
            "Data telah berubah. Muat ulang data terbaru.",
        ));
    }
    let mut fields = json!({"name":old.name,"nik":old.nik,"parent_name":old.parent_name,"gender":old.gender,
        "date_of_birth":old.date_of_birth,"address":old.address,"rt":old.rt,"rw":old.rw,"akte":old.akte,"kia":old.kia,"ktp":old.ktp});
    let changed: Vec<_> = patch.keys().cloned().collect();
    fields.as_object_mut().expect("fields object").extend(patch);
    let input: Input = serde_json::from_value(fields)
        .map_err(|_| Error::bad("Field atau tipe data tidak valid."))?;
    let input = input.validate(&actor)?;
    let child: Child = sqlx::query_as("UPDATE children SET name=$1,nik=$2,parent_name=$3,gender=$4,date_of_birth=$5,
        address=$6,rt=$7,rw=$8,akte=$9,kia=$10,ktp=$11,version=version+1,updated_at=now() WHERE id=$12 RETURNING *")
        .bind(input.name).bind(input.nik).bind(input.parent_name).bind(input.gender).bind(input.date_of_birth)
        .bind(input.address).bind(input.rt).bind(input.rw).bind(input.akte).bind(input.kia).bind(input.ktp)
        .bind(id).fetch_one(&mut *tx).await?;
    bump(&mut tx).await?;
    auth::audit(
        &mut tx,
        &actor,
        "child_update",
        Some(id),
        json!({"rw_before":old.rw,"rw_after":child.rw,"fields":changed}),
    )
    .await?;
    tx.commit().await?;
    Ok(data(child))
}

async fn delete(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<i32>,
    Json(input): Json<Version>,
) -> Result<StatusCode> {
    let actor = auth::require(&app, &headers, true, false).await?;
    let mut tx = auth::mutation(&app, &actor).await?;
    let row: (i32, i32) = sqlx::query_as(
        "SELECT version,rw FROM children WHERE id=$1 AND ($2::int IS NULL OR rw=$2) FOR UPDATE",
    )
    .bind(id)
    .bind(actor.scope()?)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(Error::missing)?;
    if row.0 != input.version {
        return Err(Error::conflict(
            "Data telah berubah. Muat ulang data terbaru.",
        ));
    }
    sqlx::query("DELETE FROM children WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    bump(&mut tx).await?;
    auth::audit(
        &mut tx,
        &actor,
        "child_delete",
        Some(id),
        json!({"rw":row.1}),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/children", get(list).post(create))
        .route("/children/{id}", get(detail).patch(update).delete(delete))
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    fn superadmin() -> Actor {
        Actor {
            uid: 1,
            username: "superadmin".into(),
            email: None,
            role: "SUPERADMIN".into(),
            must_change_password: false,
            auth_version: Uuid::nil(),
            auth_epoch: Uuid::nil(),
        }
    }

    fn sample_input(rt: Option<i32>, date_of_birth: NaiveDate) -> Input {
        Input {
            name: "Anak Uji".into(),
            nik: "-".into(),
            parent_name: "Orang Tua".into(),
            gender: "L".into(),
            date_of_birth,
            address: None,
            rt,
            rw: Some(1),
            akte: "NO".into(),
            kia: "NO".into(),
            ktp: "NO".into(),
        }
    }

    #[test]
    fn snapshot_validation_allows_zero_rt_and_future_dob_without_weakening_standard_validation() {
        let actor = superadmin();
        let future = today() + chrono::Duration::days(30);
        assert!(sample_input(Some(0), today()).validate(&actor).is_err());
        assert!(sample_input(Some(1), future).validate(&actor).is_err());
        assert!(sample_input(Some(0), future).validate_snapshot(&actor).is_ok());
        assert!(sample_input(Some(-1), today()).validate_snapshot(&actor).is_err());

        let mut ws = sample_input(Some(0), future);
        ws.name = "  Anak Uji  ".into();
        ws.nik = " 123 ".into();
        ws.parent_name = " Orang Tua ".into();
        ws.address = Some("  Jl. Uji  ".into());
        let snap = ws.validate_snapshot(&actor).unwrap();
        assert_eq!(snap.name, "  Anak Uji  ");
        assert_eq!(snap.nik, " 123 ");
        assert_eq!(snap.parent_name, " Orang Tua ");
        assert_eq!(snap.address.as_deref(), Some("  Jl. Uji  "));

        let mut ws_std = sample_input(Some(1), today());
        ws_std.name = "  Anak Uji  ".into();
        ws_std.address = Some("   ".into());
        let std_val = ws_std.validate(&actor).unwrap();
        assert_eq!(std_val.name, "Anak Uji");
        assert_eq!(std_val.address, None);
    }
}

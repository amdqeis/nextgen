use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::HeaderMap,
    routing::get,
};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    App, Error, Result,
    auth::{self, Actor},
    children::{self, Child},
    data, today,
};

#[derive(Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Filters {
    pub reference_date: Option<NaiveDate>,
    pub rw: Option<i32>,
}
impl Filters {
    fn scoped(self, actor: &Actor) -> Result<(NaiveDate, Option<i32>)> {
        Ok((
            self.reference_date.unwrap_or_else(today),
            children::district(actor, self.rw)?,
        ))
    }
}
pub fn groups(kind: &str) -> Result<[(i32, i32); 5]> {
    match kind {
        "age-groups" => Ok([(0, 2), (3, 6), (7, 10), (11, 18), (19, 24)]),
        "kb" => Ok([(0, 4), (5, 9), (10, 14), (15, 19), (20, 24)]),
        _ => Err(Error::missing()),
    }
}

#[derive(Clone, Serialize)]
pub struct Group {
    pub group: String,
    pub count_l: i64,
    pub count_p: i64,
    pub total: i64,
}
type Distribution = Vec<(i32, String, i64)>;

async fn distribution(app: &App, date: NaiveDate, rw: Option<i32>) -> Result<Distribution> {
    Ok(sqlx::query_as("SELECT least(extract(year FROM age($1::date,date_of_birth))::int,25) AS age_years,gender,count(*)
         FROM children WHERE date_of_birth <= $1 AND ($2::int IS NULL OR rw=$2) GROUP BY 1,2 ORDER BY 1")
       .bind(date).bind(rw).fetch_all(&app.db).await?)
}
fn aggregate(rows: &Distribution, min: i32, max: i32) -> Group {
    let mut count_l = 0;
    let mut count_p = 0;
    for (age, gender, count) in rows.iter().filter(|(age, _, _)| (min..=max).contains(age)) {
        let _ = age;
        if gender == "L" {
            count_l += count;
        } else {
            count_p += count;
        }
    }
    Group {
        group: format!("{min}-{max}"),
        count_l,
        count_p,
        total: count_l + count_p,
    }
}

pub async fn report(
    app: &App,
    actor: &Actor,
    filters: Filters,
    kind: &str,
) -> Result<(NaiveDate, Option<i32>, Vec<Group>)> {
    let groups = groups(kind)?;
    let (date, rw) = filters.scoped(actor)?;
    let rows = distribution(app, date, rw).await?;
    Ok((
        date,
        rw,
        groups
            .into_iter()
            .map(|(min, max)| aggregate(&rows, min, max))
            .collect(),
    ))
}

async fn summary(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<Filters>,
    Path(kind): Path<String>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, false, false).await?;
    let (date, rw, groups) = report(&app, &actor, filters, &kind).await?;
    let total: i64 = groups.iter().map(|group| group.total).sum();
    Ok(data(
        json!({"reference_date":date,"rw":rw,"groups":groups,"total":total}),
    ))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MemberFilters {
    reference_date: Option<NaiveDate>,
    rw: Option<i32>,
    group: String,
    gender: Option<String>,
    page: Option<u32>,
    page_size: Option<u32>,
}

#[derive(sqlx::FromRow, Serialize)]
struct Member {
    #[sqlx(flatten)]
    #[serde(flatten)]
    child: Child,
    age_years: i32,
}

async fn members(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<MemberFilters>,
    Path(kind): Path<String>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, false, false).await?;
    let (date, rw) = Filters {
        reference_date: filters.reference_date,
        rw: filters.rw,
    }
    .scoped(&actor)?;
    let (min, max) = groups(&kind)?
        .into_iter()
        .find(|(min, max)| filters.group == format!("{min}-{max}"))
        .ok_or_else(|| Error::bad("Kelompok usia tidak valid."))?;
    let page = filters.page.unwrap_or(1);
    let size = filters.page_size.unwrap_or(10);
    if page == 0
        || !matches!(size, 10 | 20 | 50 | 100)
        || filters
            .gender
            .as_deref()
            .is_some_and(|g| !matches!(g, "L" | "P"))
    {
        return Err(Error::bad("Filter anggota tidak valid."));
    }
    let base = " FROM children WHERE date_of_birth <= $1 AND ($2::int IS NULL OR rw=$2)
         AND extract(year FROM age($1::date,date_of_birth)) BETWEEN $3 AND $4 AND ($5::text IS NULL OR gender=$5)";
    let mut tx = app.db.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *tx)
        .await?;
    let total: i64 = sqlx::query_scalar(&format!("SELECT count(*){base}"))
        .bind(date)
        .bind(rw)
        .bind(min)
        .bind(max)
        .bind(&filters.gender)
        .fetch_one(&mut *tx)
        .await?;
    let rows: Vec<Member> = sqlx::query_as(&format!("SELECT *,extract(year FROM age($1::date,date_of_birth))::int AS age_years{base} ORDER BY id LIMIT $6 OFFSET $7"))
        .bind(date).bind(rw).bind(min).bind(max).bind(filters.gender).bind(i64::from(size))
        .bind(i64::from(page-1)*i64::from(size)).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({"data":rows,"pagination":{"page":page,"page_size":size,"total":total,"total_pages":((total+i64::from(size)-1)/i64::from(size)).max(1)}}),
    ))
}

async fn dashboard(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<Filters>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, false, false).await?;
    let (date, rw) = filters.scoped(&actor)?;
    let metrics: Value = sqlx::query_scalar("SELECT jsonb_build_object('total',count(*),
        'count_l',count(*) FILTER (WHERE gender='L'), 'count_p',count(*) FILTER (WHERE gender='P'),
        'akte',count(*) FILTER (WHERE akte='YES'), 'kia',count(*) FILTER (WHERE kia='YES'), 'ktp',count(*) FILTER (WHERE ktp='YES'))
        FROM children WHERE date_of_birth <= $1 AND ($2::int IS NULL OR rw=$2)").bind(date).bind(rw).fetch_one(&app.db).await?;
    Ok(data(
        json!({"reference_date":date,"rw":rw,"metrics":metrics}),
    ))
}

async fn histogram(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<Filters>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, false, false).await?;
    let (date, rw) = filters.scoped(&actor)?;
    let rows = distribution(&app, date, rw).await?;
    let groups: Vec<_> = (0..=25).map(|age| {
        let group = aggregate(&rows,age,age);
        json!({"age":age,"label":if age == 25 {"25+".into()} else {age.to_string()},"total":group.total})
    }).collect();
    Ok(data(
        json!({"reference_date":date,"rw":rw,"groups":groups,"total":rows.iter().map(|row| row.2).sum::<i64>()}),
    ))
}

async fn by_rw(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<Filters>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, false, false).await?;
    if actor.scope()?.is_some() {
        return Err(Error::denied());
    }
    if filters.rw.is_some() {
        return Err(Error::bad("Grafik ini mencakup seluruh RW."));
    }
    let date = filters.reference_date.unwrap_or_else(today);
    let result: Vec<(i32,i64)> = sqlx::query_as("SELECT district,count(children.id) FROM generate_series(1,12) district
        LEFT JOIN children ON children.rw=district AND date_of_birth <= $1 GROUP BY district ORDER BY district")
        .bind(date).fetch_all(&app.db).await?;
    let groups: Vec<_> = result
        .into_iter()
        .map(|(rw, total)| json!({"rw":rw,"total":total}))
        .collect();
    Ok(data(json!({"reference_date":date,"groups":groups})))
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/dashboard", get(dashboard))
        .route("/reports/{kind}", get(summary))
        .route("/reports/{kind}/members", get(members))
        .route("/charts/age-distribution", get(histogram))
        .route("/charts/by-rw", get(by_rw))
}

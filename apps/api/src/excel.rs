use std::{
    collections::HashSet,
    io::{Cursor, Read, Write},
    os::unix::fs::OpenOptionsExt,
};

use axum::{
    Json, Router,
    extract::{Multipart, Path, Query, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use calamine::{Data, DataType, ExcelDateTime, ExcelDateTimeType, Reader, Xlsx};
use chrono::{DateTime, NaiveDate, Utc};
use rust_xlsxwriter::{Format, FormatAlign, FormatBorder, Workbook, XlsxError};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{
    App, Error, Result,
    auth::{self, Actor},
    children::{self, Child, Input},
    data, reports, today, users,
};

const TEMPLATE: [&str; 9] = [
    "No",
    "Nama Orang Tua",
    "Nama Anak",
    "NIK",
    "Jenis Kelamin",
    "Tanggal Lahir",
    "Alamat",
    "RT",
    "RW",
];
const CHILD_BACKUP: [&str; 12] = [
    "id",
    "name",
    "nik",
    "gender",
    "date_of_birth",
    "parrent",
    "address",
    "rt",
    "rw",
    "akte",
    "kia",
    "ktp",
];
const USER_BACKUP: [&str; 5] = ["uid", "username", "email", "password", "role"];
const MAX_ROWS: usize = 100_000;
const MAX_FILE: usize = 25 * 1024 * 1024;
const MAX_EXPANDED: usize = 256 * 1024 * 1024;

impl From<XlsxError> for Error {
    fn from(_: XlsxError) -> Self {
        Self::unavailable()
    }
}

fn bytes_response(bytes: Vec<u8>, filename: String) -> Result<Response> {
    if bytes.len() > MAX_FILE {
        return Err(Error::bad("Workbook melebihi batas 25 MiB."));
    }
    Ok((
        [
            (
                header::CONTENT_TYPE,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet".to_owned(),
            ),
            (
                header::CONTENT_DISPOSITION,
                format!("attachment; filename=\"{filename}\""),
            ),
        ],
        bytes,
    )
        .into_response())
}

fn head() -> Format {
    Format::new()
        .set_bold()
        .set_align(FormatAlign::Center)
        .set_border(FormatBorder::Thin)
}

fn write_children(rows: Vec<Child>, backup: bool) -> Result<Vec<u8>> {
    if rows.len() > MAX_ROWS {
        return Err(Error::bad("Workbook melebihi batas 100.000 baris."));
    }
    let mut workbook = Workbook::new();
    let sheet = workbook.add_worksheet();
    let date_format = Format::new().set_num_format("yyyy-mm-dd");
    let text_format = Format::new().set_num_format("@");
    if backup {
        sheet
            .set_name("Child")?
            .write_row_with_format(0, 0, CHILD_BACKUP, &head())?;
    } else {
        sheet
            .set_name("Sheet1")?
            .write_row_with_format(0, 0, TEMPLATE, &head())?;
    }
    sheet.set_column_format(3 - u16::from(backup), &text_format)?;
    for (index, child) in rows.into_iter().enumerate() {
        let row = index as u32 + 1;
        if backup {
            sheet
                .write_number(row, 0, child.id)?
                .write_string(row, 1, &child.name)?
                .write_string(row, 2, &child.nik)?
                .write_string(row, 3, &child.gender)?
                .write_date_with_format(row, 4, child.date_of_birth, &date_format)?
                .write_string(row, 5, &child.parent_name)?
                .write_string(row, 9, &child.akte)?
                .write_string(row, 10, &child.kia)?
                .write_string(row, 11, &child.ktp)?;
        } else {
            sheet
                .write_number(row, 0, row)?
                .write_string(row, 1, &child.parent_name)?
                .write_string(row, 2, &child.name)?
                .write_string(row, 3, &child.nik)?
                .write_string(row, 4, &child.gender)?
                .write_date_with_format(row, 5, child.date_of_birth, &date_format)?;
        }
        if let Some(address) = child.address {
            sheet.write_string(row, 6, address)?;
        }
        if let Some(rt) = child.rt {
            sheet.write_number(row, 7, rt)?;
        }
        sheet.write_number(row, 8, child.rw)?;
    }
    Ok(workbook.save_to_buffer()?)
}

#[derive(Serialize, Deserialize, sqlx::FromRow)]
struct BackupUser {
    uid: i32,
    username: String,
    email: Option<String>,
    password_hash: String,
    role: String,
}
fn write_users(rows: Vec<BackupUser>) -> Result<Vec<u8>> {
    if rows.len() > MAX_ROWS {
        return Err(Error::bad("Workbook melebihi batas 100.000 baris."));
    }
    let mut workbook = Workbook::new();
    let sheet = workbook.add_worksheet();
    sheet
        .set_name("Child")?
        .write_row_with_format(0, 0, USER_BACKUP, &head())?;
    for (index, user) in rows.into_iter().enumerate() {
        let row = index as u32 + 1;
        sheet
            .write_number(row, 0, user.uid)?
            .write_string(row, 1, user.username)?
            .write_string(row, 3, user.password_hash)?
            .write_string(
                row,
                4,
                if user.role == "ADMIN" {
                    "KELURAHAN"
                } else {
                    &user.role
                },
            )?;
        if let Some(email) = user.email {
            sheet.write_string(row, 2, email)?;
        }
    }
    Ok(workbook.save_to_buffer()?)
}
async fn worker<T: Send + 'static>(
    app: &App,
    work: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    let _permit = app.work.acquire().await.map_err(|_| Error::unavailable())?;
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|_| Error::unavailable())?
}

async fn template(State(app): State<App>, headers: HeaderMap) -> Result<Response> {
    auth::require(&app, &headers, false, false).await?.scope()?;
    bytes_response(
        worker(&app, || write_children(vec![], false)).await?,
        "Template Import Data Anak.xlsx".into(),
    )
}

async fn export(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<children::Filters>,
) -> Result<Response> {
    let actor = auth::require(&app, &headers, false, false).await?;
    let (rows, _) = children::search(&app, &actor, filters, true).await?;
    bytes_response(
        worker(&app, || write_children(rows, false)).await?,
        format!("Data Anak {}.xlsx", today()),
    )
}

async fn report(
    State(app): State<App>,
    headers: HeaderMap,
    Path(kind): Path<String>,
    Query(filters): Query<reports::Filters>,
) -> Result<Response> {
    let actor = auth::require(&app, &headers, false, false).await?;
    let (date, rw, groups) = reports::report(&app, &actor, filters, &kind).await?;
    let intervals = reports::groups(&kind)?;
    let bytes = worker(&app, move || {
        let mut workbook = Workbook::new();
        let sheet = workbook.add_worksheet();
        sheet
            .set_name("Sheet1")?
            .merge_range(0, 0, 0, 5, &date.to_string(), &head())?;
        sheet.write_string_with_format(1, 0, "Gender", &head())?;
        for (index, ((min, max), group)) in intervals.into_iter().zip(groups).enumerate() {
            let col = index as u16 + 1;
            sheet
                .write_string_with_format(1, col, format!("{min} sampai {max} tahun"), &head())?
                .write_number(2, col, group.count_p as f64)?
                .write_number(3, col, group.count_l as f64)?
                .write_number(4, col, group.total as f64)?;
        }
        sheet
            .write_string(2, 0, "P")?
            .write_string(3, 0, "L")?
            .write_string(4, 0, "Total")?
            .write_string(
                6,
                0,
                rw.map_or("RW: Semua".into(), |rw| format!("RW: {rw}")),
            )?;
        Ok(workbook.save_to_buffer()?)
    })
    .await?;
    bytes_response(
        bytes,
        if kind == "kb" {
            format!("Rekap KB {date}.xlsx")
        } else {
            format!("{date}.xlsx")
        },
    )
}

fn superadmin(actor: &Actor) -> Result<()> {
    if actor.role == "SUPERADMIN" {
        Ok(())
    } else {
        Err(Error::denied())
    }
}

fn restore_kind(kind: &str) -> Result<()> {
    if matches!(kind, "children" | "users") {
        Ok(())
    } else {
        Err(Error::missing())
    }
}

async fn backups(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    superadmin(&auth::require(&app, &headers, false, false).await?)?;
    let rows: Vec<(String, DateTime<Utc>)> =
        sqlx::query_as("SELECT kind,max(completed_at) FROM backup_runs GROUP BY kind")
            .fetch_all(&app.db)
            .await?;
    Ok(data(
        rows.into_iter()
            .collect::<std::collections::BTreeMap<_, _>>(),
    ))
}

async fn backup(
    State(app): State<App>,
    headers: HeaderMap,
    Path(kind): Path<String>,
) -> Result<Response> {
    let actor = auth::require(&app, &headers, true, false).await?;
    superadmin(&actor)?;
    restore_kind(&kind)?;
    let mut tx = auth::mutation(&app, &actor).await?;
    let (count, bytes) = if kind == "children" {
        let rows: Vec<Child> = sqlx::query_as("SELECT * FROM children ORDER BY id LIMIT 100001")
            .fetch_all(&mut *tx)
            .await?;
        (
            rows.len(),
            worker(&app, move || write_children(rows, true)).await?,
        )
    } else {
        let rows: Vec<BackupUser> = sqlx::query_as(
            "SELECT uid,username,email,password_hash,role FROM users ORDER BY uid LIMIT 100001",
        )
        .fetch_all(&mut *tx)
        .await?;
        (rows.len(), worker(&app, move || write_users(rows)).await?)
    };
    let checksum = hex::encode(Sha256::digest(&bytes));
    let timestamp = Utc::now()
        .with_timezone(&chrono_tz::Asia::Jakarta)
        .format("%Y-%m-%d %H:%M:%S");
    let noun = if kind == "children" { "Child" } else { "User" };
    let response = bytes_response(bytes, format!("Backup {noun} {timestamp}.xlsx"))?;
    sqlx::query("INSERT INTO backup_runs(kind,actor_uid,row_count,checksum) VALUES ($1,$2,$3,$4)")
        .bind(&kind)
        .bind(actor.uid)
        .bind(count as i32)
        .bind(checksum)
        .execute(&mut *tx)
        .await?;
    auth::audit(
        &mut tx,
        &actor,
        "backup",
        None,
        json!({"kind":kind,"count":count}),
    )
    .await?;
    tx.commit().await?;
    Ok(response)
}

fn invalid_workbook() -> Error {
    Error::bad(
        "Workbook .xlsx rusak atau tidak dapat dibaca. Buka dan simpan ulang sebagai file .xlsx standar tanpa proteksi, lalu unggah kembali.",
    )
}

fn check_archive(bytes: &[u8]) -> Result<bool> {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| invalid_workbook())?;
    if zip.len() > 256 {
        return Err(Error::bad(
            "Workbook melebihi batas entri arsip (maksimal 256 entri). Simpan ulang sebagai file .xlsx baru yang bersih lalu unggah kembali.",
        ));
    }
    let mut remaining = MAX_EXPANDED;
    let mut date1904 = false;
    let mut names = HashSet::new();
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index).map_err(|_| invalid_workbook())?;
        let name = entry.name().to_owned();
        if !names.insert(name.clone()) {
            return Err(invalid_workbook());
        }
        if name.to_lowercase().contains("vbaproject") {
            return Err(Error::bad(
                "Workbook mengandung makro VBA yang tidak diizinkan. Simpan ulang sebagai workbook .xlsx biasa tanpa makro lalu unggah kembali.",
            ));
        }
        if entry.size() > remaining as u64 {
            return Err(Error::bad(
                "Ukuran isi workbook melebihi batas 256 MiB saat dibuka. Kurangi jumlah data atau gambar lalu unggah kembali.",
            ));
        }
        let mut body = Vec::new();
        entry
            .by_ref()
            .take(remaining as u64 + 1)
            .read_to_end(&mut body)
            .map_err(|_| invalid_workbook())?;
        remaining = remaining
            .checked_sub(body.len())
            .ok_or_else(|| {
                Error::bad(
                    "Ukuran isi workbook melebihi batas 256 MiB saat dibuka. Kurangi jumlah data atau gambar lalu unggah kembali.",
                )
            })?;
        if name == "xl/workbook.xml"
            || (name.starts_with("xl/worksheets/") && name.ends_with(".xml"))
        {
            use quick_xml::{Reader, events::Event};
            let mut xml = Reader::from_reader(body.as_slice());
            loop {
                match xml.read_event().map_err(|_| invalid_workbook())? {
                    Event::Start(node) | Event::Empty(node) => match node.local_name().as_ref() {
                        b"f" => {
                            return Err(Error::bad(
                                "Workbook berisi formula Excel yang tidak diizinkan. Ubah semua sel formula menjadi nilai biasa (Paste Values), simpan .xlsx, lalu unggah kembali.",
                            ));
                        }
                        b"workbookPr" if name == "xl/workbook.xml" => {
                            let value = node
                                .try_get_attribute("date1904")
                                .map_err(|_| invalid_workbook())?;
                            date1904 = value.is_some_and(|value| {
                                matches!(value.value.as_ref(), b"1" | b"true")
                            });
                        }
                        b"c" | b"dimension" => {
                            if let Some(reference) = node
                                .try_get_attribute("r")
                                .map_err(|_| invalid_workbook())?
                            {
                                let reference = std::str::from_utf8(&reference.value)
                                    .map_err(|_| invalid_workbook())?;
                                let mut letters =
                                    reference.bytes().take_while(u8::is_ascii_uppercase);
                                let col = letters
                                    .try_fold(0_u32, |n, c| {
                                        n.checked_mul(26)?.checked_add(u32::from(c - b'A' + 1))
                                    })
                                    .ok_or_else(invalid_workbook)?;
                                let row = reference
                                    .trim_start_matches(|c: char| c.is_ascii_uppercase())
                                    .parse::<usize>()
                                    .map_err(|_| invalid_workbook())?;
                                if row > MAX_ROWS + 1 || col > 64 {
                                    return Err(Error::bad(
                                        "Workbook melebihi batas 100.000 baris atau 64 kolom. Hapus baris/kolom kosong berlebih lalu unggah kembali.",
                                    ));
                                }
                            }
                        }
                        _ => {}
                    },
                    Event::Eof => break,
                    _ => {}
                }
            }
        }
    }
    Ok(date1904)
}

fn text(cell: &Data) -> Option<String> {
    cell.get_string().map(|value| value.trim().to_owned())
}
fn raw_text(cell: &Data) -> Option<String> {
    cell.get_string().map(str::to_owned)
}
fn integer(cell: &Data) -> Option<i32> {
    match cell {
        Data::Int(value) => i32::try_from(*value).ok(),
        Data::Float(value)
            if value.fract() == 0. && *value >= i32::MIN as f64 && *value <= i32::MAX as f64 =>
        {
            Some(*value as i32)
        }
        Data::String(value) => value.trim().parse().ok(),
        _ => None,
    }
}
fn date(cell: &Data, epoch: bool) -> Option<NaiveDate> {
    let from_negative_serial = |serial: i64| {
        NaiveDate::from_ymd_opt(1899, 12, 30)
            .and_then(|base| base.checked_add_signed(chrono::Duration::days(serial)))
    };
    match cell {
        Data::Int(value) if !epoch && *value < 0 => from_negative_serial(*value),
        Data::Int(value) => ExcelDateTime::new(*value as f64, ExcelDateTimeType::DateTime, epoch)
            .as_datetime()
            .map(|v| v.date()),
        Data::Float(value) if !epoch && value.is_finite() && *value < 0. && value.fract() == 0. => {
            from_negative_serial(*value as i64)
        }
        Data::Float(value) if value.is_finite() => {
            ExcelDateTime::new(*value, ExcelDateTimeType::DateTime, epoch)
                .as_datetime()
                .map(|v| v.date())
        }
        Data::DateTime(dt) if !epoch && dt.as_f64() < 0. && dt.as_f64().fract() == 0. => {
            from_negative_serial(dt.as_f64() as i64)
        }
        Data::String(value) => value.trim().parse().ok(),
        _ => cell.as_date(),
    }
}

#[derive(Serialize, Deserialize)]
struct StagedChild {
    id: Option<i32>,
    name: String,
    nik: String,
    parent_name: String,
    gender: String,
    date_of_birth: NaiveDate,
    address: Option<String>,
    rt: Option<i32>,
    rw: Option<i32>,
    akte: String,
    kia: String,
    ktp: String,
}
impl StagedChild {
    fn input(self) -> Input {
        Input {
            name: self.name,
            nik: self.nik,
            parent_name: self.parent_name,
            gender: self.gender,
            date_of_birth: self.date_of_birth,
            address: self.address,
            rt: self.rt,
            rw: self.rw,
            akte: self.akte,
            kia: self.kia,
            ktp: self.ktp,
        }
    }
}

#[derive(Default)]
struct Preview {
    rows: Vec<Value>,
    nikk: Vec<(usize, String)>,
    warnings: Vec<Value>,
    errors: Vec<Value>,
    warning_count: usize,
    error_count: usize,
}
impl Preview {
    fn error(&mut self, row: usize, field: &str, message: &str) {
        self.error_count += 1;
        if self.errors.len() < 100 {
            self.errors
                .push(json!({"row":row,"field":field,"message":message}));
        }
    }
    fn warn(&mut self, row: usize, field: &str, message: &str) {
        self.warning_count += 1;
        if self.warnings.len() < 100 {
            self.warnings
                .push(json!({"row":row,"field":field,"message":message}));
        }
    }
}

fn parse(bytes: Vec<u8>, kind: String, actor: Actor) -> Result<Preview> {
    let epoch = check_archive(&bytes)?;
    let mut book: Xlsx<_> = Xlsx::new(Cursor::new(bytes)).map_err(|_| invalid_workbook())?;
    let sheet = book
        .worksheet_range_at(0)
        .ok_or_else(invalid_workbook)?
        .map_err(|_| invalid_workbook())?;
    let expected: &[&str] = match kind.as_str() {
        "import" => &TEMPLATE,
        "children" => &CHILD_BACKUP,
        _ => &USER_BACKUP,
    };
    let mut rows = sheet.rows();
    let headers = rows.next().ok_or_else(invalid_workbook)?;
    if sheet.start() != Some((0, 0))
        || !expected
            .iter()
            .enumerate()
            .all(|(index, name)| headers.get(index).and_then(Data::get_string) == Some(*name))
    {
        if kind == "import" {
            return Err(Error::bad(
                "Header workbook tidak sesuai. Pastikan baris 1 dimulai dari kolom A1 dengan urutan: No, Nama Orang Tua, Nama Anak, NIK, Jenis Kelamin, Tanggal Lahir, Alamat, RT, RW.",
            ));
        }
        return Err(Error::bad(
            "Header workbook tidak sesuai dengan jenis operasi.",
        ));
    }
    let mut preview = Preview::default();
    if headers.len() > expected.len() {
        preview.warn(1, "header", "Kolom tambahan diabaikan.");
    }
    let mut ids = HashSet::new();
    let mut names = HashSet::new();
    let mut emails = HashSet::new();
    let mut has_superadmin = false;
    for (index, row) in rows.enumerate() {
        let number = index + 2;
        if row
            .iter()
            .take(expected.len())
            .skip(usize::from(kind == "import"))
            .all(Data::is_empty)
        {
            continue;
        }
        let backup = kind == "children";
        let cell = |index: usize| row.get(index).unwrap_or(&Data::Empty);
        let string = |index| {
            if backup {
                raw_text(cell(index))
            } else {
                text(cell(index))
            }
            .unwrap_or_default()
        };
        let old_errors = preview.error_count;
        let id = (kind != "import")
            .then(|| integer(cell(0)).filter(|id| *id > 0 && *id < i32::MAX))
            .flatten();
        if kind != "import" && !id.is_some_and(|id| ids.insert(id)) {
            preview.error(number, expected[0], "ID harus positif dan unik.");
        }
        if kind == "users" {
            let (raw_name, raw_email) = (string(1), string(2));
            let identity = if raw_email.is_empty() {
                auth::identity(&raw_name, "placeholder@example.test")
                    .ok()
                    .map(|(name, _)| (name, None))
            } else {
                auth::identity(&raw_name, &raw_email)
                    .ok()
                    .map(|(name, email)| (name, Some(email)))
            };
            let Some((username, email)) = identity else {
                preview.error(number, "username/email", "Identitas akun tidak valid.");
                continue;
            };
            if !names.insert(username.clone())
                || email
                    .as_ref()
                    .is_some_and(|value| !emails.insert(value.clone()))
            {
                preview.error(number, "username/email", "Identitas akun duplikat.");
            }
            let hash = string(3);
            let supported = hash
                .parse::<bcrypt::HashParts>()
                .is_ok_and(|parts| (4..=16).contains(&parts.get_cost()))
                && hash.len() == 60
                && hash
                    .bytes()
                    .skip(7)
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'/'));
            if !supported {
                preview.error(number, "password", "Hash bcrypt tidak didukung.");
            }
            let mut role = string(4).to_uppercase();
            if role == "KELURAHAN" {
                role = "ADMIN".into();
            }
            if !users::role_valid(&role) {
                preview.error(number, "role", "Peran tidak valid.");
            }
            if preview.error_count == old_errors {
                has_superadmin |= role == "SUPERADMIN";
                preview.rows.push(json!(BackupUser {
                    uid: id.expect("validated id"),
                    username,
                    email,
                    password_hash: hash,
                    role
                }));
            }
            continue;
        }
        let nik_cell = cell(if backup { 2 } else { 3 });
        let nik = match nik_cell {
            Data::Int(value) if *value >= 0 => {
                preview.warn(number, "nik", "NIK numerik. Periksa digit dan nol awal.");
                value.to_string()
            }
            Data::Float(value) if value.is_finite() && *value >= 0. && value.fract() == 0. => {
                preview.warn(number, "nik", "NIK numerik. Periksa digit dan nol awal.");
                format!("{value:.0}")
            }
            Data::String(value) if !value.trim().is_empty() => {
                if backup {
                    value.to_owned()
                } else {
                    value.trim().to_owned()
                }
            }
            Data::Empty | Data::String(_) if !backup => {
                preview.warn(number, "nik", "NIK kosong diganti dengan tanda -.");
                "-".into()
            }
            _ => {
                preview.error(number, "nik", "NIK tidak valid.");
                String::new()
            }
        };
        let Some(birth) = date(cell(if backup { 4 } else { 5 }), epoch) else {
            preview.error(number, "date_of_birth", "Tanggal lahir tidak valid.");
            continue;
        };
        let (rt, rw) = (integer(cell(7)), integer(cell(8)));
        if (!cell(7).is_empty() && rt.is_none()) || (!cell(8).is_empty() && rw.is_none()) {
            preview.error(number, "rt/rw", "RT dan RW harus bilangan bulat.");
        }
        let staged = StagedChild {
            id,
            name: string(if backup { 1 } else { 2 }),
            nik: nik.clone(),
            parent_name: string(if backup { 5 } else { 1 }),
            gender: string(if backup { 3 } else { 4 }).to_uppercase(),
            date_of_birth: birth,
            address: if backup {
                raw_text(cell(6))
            } else {
                text(cell(6))
            },
            rt,
            rw,
            akte: if backup {
                string(9).to_uppercase()
            } else {
                "NO".into()
            },
            kia: if backup {
                string(10).to_uppercase()
            } else {
                "NO".into()
            },
            ktp: if backup {
                string(11).to_uppercase()
            } else {
                "NO".into()
            },
        };
        let value = json!(staged);
        let validated = if backup {
            staged.input().validate_snapshot(&actor)
        } else {
            staged.input().validate(&actor)
        };
        match validated {
            Ok(_) if preview.error_count == old_errors => {
                if !backup && nik != "-" {
                    preview.nikk.push((number, nik));
                }
                preview.rows.push(value);
            }
            Ok(_) => {}
            Err(error) => {
                if let Some(fields) = error.3.and_then(|value| value.as_object().cloned()) {
                    for (key, messages) in fields {
                        let detail = messages
                            .as_array()
                            .and_then(|list| list.first())
                            .and_then(|item| item.as_str())
                            .unwrap_or("Periksa nilai pada kolom ini.");
                        preview.error(number, &key, detail);
                    }
                } else if error.0 == StatusCode::FORBIDDEN {
                    let message = match actor.scope() {
                        Ok(Some(scope)) => format!(
                            "RW di luar cakupan operator Anda (hanya RW {scope}). Ubah kolom RW menjadi {scope} atau kosongkan."
                        ),
                        _ => error.2.to_owned(),
                    };
                    preview.error(number, "rw", &message);
                } else {
                    preview.error(number, "rw", error.2);
                }
            }
        }
    }
    if kind == "users" && !has_superadmin {
        preview.error(
            1,
            "role",
            "Workbook harus berisi satu SUPERADMIN atau lebih.",
        );
    }
    if kind == "import" && preview.rows.is_empty() && preview.error_count == 0 {
        preview.error(1, "workbook", "Workbook tidak berisi data anak.");
    }
    Ok(preview)
}

async fn upload(mut parts: Multipart) -> Result<Vec<u8>> {
    let part = parts
        .next_field()
        .await
        .map_err(|_| invalid_workbook())?
        .ok_or_else(|| {
            Error::bad("File workbook tidak ditemukan. Pilih file .xlsx lalu coba lagi.")
        })?;
    if part.name() != Some("file") {
        return Err(Error::bad(
            "File workbook tidak ditemukan. Pilih file .xlsx lalu coba lagi.",
        ));
    }
    if !part
        .file_name()
        .is_some_and(|name| name.to_ascii_lowercase().ends_with(".xlsx"))
    {
        return Err(Error::bad(
            "Format file tidak didukung. Pilih file Excel berformat .xlsx.",
        ));
    }
    let bytes = part.bytes().await.map_err(|_| invalid_workbook())?;
    if bytes.is_empty() {
        return Err(Error::bad(
            "File workbook kosong (0 byte). Pastikan file .xlsx berisi data lalu unggah kembali.",
        ));
    }
    if bytes.len() > MAX_FILE {
        return Err(Error::bad(
            "Ukuran file melebihi batas 25 MiB. Kurangi jumlah baris atau pisahkan menjadi beberapa file .xlsx.",
        ));
    }
    if parts
        .next_field()
        .await
        .map_err(|_| invalid_workbook())?
        .is_some()
    {
        return Err(invalid_workbook());
    }
    Ok(bytes.to_vec())
}
async fn import_preview(
    State(app): State<App>,
    headers: HeaderMap,
    parts: Multipart,
) -> Result<(StatusCode, Json<Value>)> {
    stage(&app, &headers, "import".into(), parts).await
}
async fn restore_preview(
    State(app): State<App>,
    headers: HeaderMap,
    Path(kind): Path<String>,
    parts: Multipart,
) -> Result<(StatusCode, Json<Value>)> {
    restore_kind(&kind)?;
    stage(&app, &headers, kind, parts).await
}
async fn stage(
    app: &App,
    headers: &HeaderMap,
    kind: String,
    parts: Multipart,
) -> Result<(StatusCode, Json<Value>)> {
    let actor = auth::require(app, headers, true, false).await?;
    if kind == "import" {
        actor.scope()?;
    } else {
        superadmin(&actor)?;
    }
    let bytes = upload(parts).await?;
    let checksum = hex::encode(Sha256::digest(&bytes));
    let input_actor = actor.clone();
    let input_kind = kind.clone();
    let mut preview = worker(app, move || parse(bytes, input_kind, input_actor)).await?;
    let mut tx = auth::mutation(app, &actor).await?;
    let (child_revision, user_revision): (i64, i64) =
        sqlx::query_as("SELECT child_revision,user_revision FROM system_state")
            .fetch_one(&mut *tx)
            .await?;
    let mut duplicate = false;
    if kind == "import" {
        let nikk = std::mem::take(&mut preview.nikk);
        let entries: Vec<&str> = nikk.iter().map(|(_, nik)| nik.as_str()).collect();
        let existing: HashSet<String> = sqlx::query_scalar(
            "SELECT DISTINCT nik FROM children WHERE nik=ANY($1) AND ($2::int IS NULL OR rw=$2)",
        )
        .bind(entries)
        .bind(actor.scope()?)
        .fetch_all(&mut *tx)
        .await?
        .into_iter()
        .collect();
        let mut seen = HashSet::new();
        for (row, nik) in nikk {
            let in_db = existing.contains(&nik);
            let in_file = !seen.insert(nik);
            if in_db || in_file {
                duplicate = true;
                let message = match (in_db, in_file) {
                    (true, true) => {
                        "NIK duplikat (sudah ada di database dan berulang di workbook ini). Data akan tetap ditambahkan jika disetujui."
                    }
                    (true, false) => {
                        "NIK sudah terdaftar di database. Data akan tetap ditambahkan jika disetujui."
                    }
                    (false, true) => {
                        "NIK duplikat dengan baris lain di workbook ini. Data akan tetap ditambahkan jika disetujui."
                    }
                    _ => unreachable!(),
                };
                preview.warn(row, "nik", message);
            }
        }
    }
    let current_count: Option<i64> = match kind.as_str() {
        "children" => Some(
            sqlx::query_scalar("SELECT count(*) FROM children")
                .fetch_one(&mut *tx)
                .await?,
        ),
        "users" => Some(
            sqlx::query_scalar("SELECT count(*) FROM users")
                .fetch_one(&mut *tx)
                .await?,
        ),
        _ => None,
    };
    sqlx::query("DELETE FROM file_operations WHERE expires_at <= now()")
        .execute(&mut *tx)
        .await?;
    let count = preview.rows.len();
    let (id,expires_at):(Uuid,DateTime<Utc>)=sqlx::query_as("INSERT INTO file_operations(kind,actor_uid,actor_version,target_revision,checksum,expires_at,rows,duplicate_ack)
        VALUES ($1,$2,$3,$4,$5,now()+interval '10 minutes',$6,$7) RETURNING id,expires_at")
        .bind(&kind).bind(actor.uid).bind(actor.auth_version).bind(if kind=="users"{user_revision}else{child_revision})
        .bind(checksum).bind((preview.error_count==0).then(|| json!(preview.rows))).bind(duplicate).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        data(
            json!({"preview_id":id,"kind":kind,"expires_at":expires_at,"row_count":count,"current_count":current_count,
        "error_count":preview.error_count,"warning_count":preview.warning_count,"errors":preview.errors,"warnings":preview.warnings,
        "can_commit":preview.error_count==0,"requires_duplicate_acknowledgement":duplicate}),
        ),
    ))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ImportCommit {
    acknowledge_duplicates: bool,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RestoreCommit {
    current_password: String,
    confirmation: String,
}

async fn import_commit(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(input): Json<ImportCommit>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, true, false).await?;
    actor.scope()?;
    apply(&app, &actor, id, "import", input.acknowledge_duplicates).await
}
async fn restore_commit(
    State(app): State<App>,
    headers: HeaderMap,
    Path((kind, id)): Path<(String, Uuid)>,
    Json(input): Json<RestoreCommit>,
) -> Result<Json<Value>> {
    let actor = auth::require(&app, &headers, true, false).await?;
    superadmin(&actor)?;
    restore_kind(&kind)?;
    if input.confirmation
        != if kind == "children" {
            "GANTI DATA ANAK"
        } else {
            "GANTI DATA AKUN"
        }
    {
        return Err(Error::bad("Teks konfirmasi tidak cocok."));
    }
    auth::throttle(&app, format!("restore:{}", actor.uid), 5, 900).await?;
    let hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE uid=$1")
        .bind(actor.uid)
        .fetch_one(&app.db)
        .await?;
    if input.current_password.len() > 72
        || !auth::verify(&app, input.current_password, hash).await?
    {
        return Err(Error::bad("Password saat ini salah."));
    }
    apply(&app, &actor, id, &kind, false).await
}

async fn apply(app: &App, actor: &Actor, id: Uuid, kind: &str, ack: bool) -> Result<Json<Value>> {
    let mut tx = auth::mutation(app, actor).await?;
    let (rows,required,expected,consumed):(Option<Value>,bool,i64,bool)=sqlx::query_as("SELECT rows,duplicate_ack,target_revision,consumed FROM file_operations
        WHERE id=$1 AND kind=$2 AND actor_uid=$3 AND actor_version=$4 AND expires_at > now() FOR UPDATE")
        .bind(id).bind(kind).bind(actor.uid).bind(actor.auth_version).fetch_optional(&mut *tx).await?
        .ok_or_else(|| Error::conflict("Preview tidak tersedia. Unggah ulang workbook."))?;
    let revision: i64 = sqlx::query_scalar(if kind == "users" {
        "SELECT user_revision FROM system_state"
    } else {
        "SELECT child_revision FROM system_state"
    })
    .fetch_one(&mut *tx)
    .await?;
    if consumed || revision != expected {
        return Err(Error::conflict(
            "Preview sudah digunakan atau data berubah. Buat preview baru.",
        ));
    }
    if required && !ack {
        return Err(Error::bad("Setujui penambahan NIK duplikat."));
    }
    let rows = rows.ok_or_else(|| Error::bad("Perbaiki error workbook sebelum melanjutkan."))?;
    let count = rows.as_array().ok_or_else(Error::unavailable)?.len();
    if kind != "import" {
        let query = if kind == "children" {
            "SELECT coalesce(jsonb_agg(to_jsonb(children)), '[]') FROM children"
        } else {
            "SELECT coalesce(jsonb_agg(to_jsonb(users)), '[]') FROM users"
        };
        let old: Value = sqlx::query_scalar(query).fetch_one(&mut *tx).await?;
        let name = format!("{kind}-{}.json", Uuid::new_v4());
        worker(app, move || {
            let directory = std::env::var("SNAPSHOT_DIR").map_err(|_| Error::unavailable())?;
            let path = std::path::Path::new(&directory).join(name);
            let mut file = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(path)
                .map_err(|_| Error::unavailable())?;
            serde_json::to_writer(&mut file, &old).map_err(|_| Error::unavailable())?;
            file.flush()
                .and_then(|_| file.sync_all())
                .map_err(|_| Error::unavailable())?;
            std::fs::File::open(directory)
                .and_then(|dir| dir.sync_all())
                .map_err(|_| Error::unavailable())?;
            Ok(())
        })
        .await?;
    }
    match kind {
        "users" => {
            sqlx::query("DELETE FROM users").execute(&mut *tx).await?;
            sqlx::query("INSERT INTO users(uid,username,email,password_hash,role) SELECT uid,username,email,password_hash,role
                FROM jsonb_to_recordset($1) AS x(uid integer,username text,email text,password_hash text,role text)").bind(rows).execute(&mut *tx).await?;
            let next: i64 = sqlx::query_scalar("SELECT coalesce(max(uid)::bigint,0)+1 FROM users")
                .fetch_one(&mut *tx)
                .await?;
            sqlx::query(&format!("ALTER SEQUENCE users_uid_seq RESTART WITH {next}"))
                .execute(&mut *tx)
                .await?;
            sqlx::query("UPDATE system_state SET user_revision=user_revision+1,auth_epoch=gen_random_uuid()").execute(&mut *tx).await?;
        }
        "children" => {
            sqlx::query("DELETE FROM children")
                .execute(&mut *tx)
                .await?;
            sqlx::query("INSERT INTO children(id,name,nik,parent_name,gender,date_of_birth,address,rt,rw,akte,kia,ktp)
                SELECT id,name,nik,parent_name,gender,date_of_birth,address,rt,rw,akte,kia,ktp
                FROM jsonb_to_recordset($1) AS x(id integer,name text,nik text,parent_name text,gender text,date_of_birth date,address text,rt integer,rw integer,akte text,kia text,ktp text)")
                .bind(rows).execute(&mut *tx).await?;
            let next: i64 =
                sqlx::query_scalar("SELECT coalesce(max(id)::bigint,0)+1 FROM children")
                    .fetch_one(&mut *tx)
                    .await?;
            sqlx::query(&format!(
                "ALTER SEQUENCE children_id_seq RESTART WITH {next}"
            ))
            .execute(&mut *tx)
            .await?;
            children::bump(&mut tx).await?;
        }
        _ => {
            let staged: Vec<StagedChild> =
                serde_json::from_value(rows).map_err(|_| Error::unavailable())?;
            for row in staged {
                children::insert(&mut tx, row.input().validate(actor)?).await?;
            }
            children::bump(&mut tx).await?;
        }
    }
    sqlx::query("UPDATE file_operations SET consumed=true,rows=NULL WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    auth::audit(
        &mut tx,
        actor,
        if kind == "import" {
            "child_import"
        } else {
            "restore"
        },
        None,
        json!({"kind":kind,"count":count}),
    )
    .await?;
    tx.commit().await?;
    Ok(data(json!({"count":count})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct AuditFilters {
    page: Option<u32>,
    page_size: Option<u32>,
    actor_uid: Option<i32>,
    operation: Option<String>,
    from: Option<DateTime<Utc>>,
    to: Option<DateTime<Utc>>,
}
async fn audit_list(
    State(app): State<App>,
    headers: HeaderMap,
    Query(filters): Query<AuditFilters>,
) -> Result<Json<Value>> {
    superadmin(&auth::require(&app, &headers, false, false).await?)?;
    let page = filters.page.unwrap_or(1);
    let size = filters.page_size.unwrap_or(10);
    if page == 0 || !matches!(size, 10 | 20 | 50 | 100) {
        return Err(Error::bad("Paginasi tidak valid."));
    }
    let base=" FROM audit_logs a WHERE ($1::int IS NULL OR actor_uid=$1) AND ($2::text IS NULL OR operation=$2)
        AND ($3::timestamptz IS NULL OR happened_at >= $3) AND ($4::timestamptz IS NULL OR happened_at <= $4)";
    let mut tx = app.db.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *tx)
        .await?;
    let total: i64 = sqlx::query_scalar(&format!("SELECT count(*){base}"))
        .bind(filters.actor_uid)
        .bind(&filters.operation)
        .bind(filters.from)
        .bind(filters.to)
        .fetch_one(&mut *tx)
        .await?;
    let rows: Vec<Value> = sqlx::query_scalar(&format!(
        "SELECT to_jsonb(a){base} ORDER BY happened_at DESC,id DESC LIMIT $5 OFFSET $6"
    ))
    .bind(filters.actor_uid)
    .bind(filters.operation)
    .bind(filters.from)
    .bind(filters.to)
    .bind(i64::from(size))
    .bind(i64::from(page - 1) * i64::from(size))
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(
        json!({"data":rows,"pagination":{"page":page,"page_size":size,"total":total,"total_pages":((total+i64::from(size)-1)/i64::from(size)).max(1)}}),
    ))
}

pub fn router() -> Router<App> {
    Router::new()
        .route("/excel/children/template", get(template))
        .route("/excel/children/export", get(export))
        .route("/excel/reports/{kind}", get(report))
        .route("/excel/imports/preview", post(import_preview))
        .route("/excel/imports/{id}/commit", post(import_commit))
        .route("/backups", get(backups))
        .route("/backups/{kind}", post(backup))
        .route("/restores/{kind}/preview", post(restore_preview))
        .route("/restores/{kind}/{id}/commit", post(restore_commit))
        .route("/audit-logs", get(audit_list))
}

#[cfg(test)]
mod tests {
    use super::*;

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

    fn sample(nik: Option<&str>, rw: Option<i32>, dob: &str, formula: bool) -> Vec<u8> {
        let mut book = Workbook::new();
        let sheet = book.add_worksheet();
        sheet.write_row(0, 0, TEMPLATE).unwrap();
        sheet.write_string(1, 1, "Orang tua sintetis").unwrap();
        if formula {
            sheet.write_formula(1, 2, "=1+1").unwrap();
        } else {
            sheet.write_string(1, 2, "Anak sintetis").unwrap();
        }
        if let Some(nik) = nik {
            sheet.write_string(1, 3, nik).unwrap();
        }
        sheet.write_string(1, 4, " l ").unwrap();
        sheet.write_string(1, 5, dob).unwrap();
        if let Some(rw) = rw {
            sheet.write_number(1, 8, rw).unwrap();
        }
        book.save_to_buffer().unwrap()
    }

    #[test]
    fn template_has_exact_schema_and_no_identity_rows() {
        let bytes = write_children(vec![], false).unwrap();
        let mut xlsx: Xlsx<_> = Xlsx::new(Cursor::new(bytes)).unwrap();
        assert_eq!(xlsx.sheet_names(), ["Sheet1"]);
        let sheet = xlsx.worksheet_range_at(0).unwrap().unwrap();
        assert_eq!(sheet.height(), 1);
        assert_eq!(
            sheet
                .rows()
                .next()
                .unwrap()
                .iter()
                .map(|cell| cell.get_string().unwrap())
                .collect::<Vec<_>>(),
            TEMPLATE
        );
    }

    #[test]
    fn imports_preserve_text_identifiers_and_use_actor_scope() {
        let result = parse(
            sample(Some("000123"), None, "2020-01-01", false),
            "import".into(),
            actor("RW3"),
        )
        .unwrap();
        let row: StagedChild = serde_json::from_value(result.rows[0].clone()).unwrap();
        let normalized = row.input().validate(&actor("RW3")).unwrap();
        assert_eq!(normalized.nik, "000123");
        assert_eq!(normalized.rw, Some(3));
        assert_eq!(normalized.akte, "NO");
        assert_eq!(result.error_count, 0);
    }

    #[test]
    fn missing_identifier_warns_and_wrong_scope_blocks_apply() {
        let bytes = sample(None, Some(4), "2020-01-01", false);
        let wrong = parse(bytes.clone(), "import".into(), actor("RW3")).unwrap();
        assert_eq!(wrong.error_count, 1);
        assert!(wrong.rows.is_empty());
        let right = parse(bytes, "import".into(), actor("RW4")).unwrap();
        assert_eq!(right.warning_count, 1);
        assert_eq!(right.rows[0]["nik"], "-");
    }

    #[test]
    fn formula_and_bad_dates_are_rejected() {
        assert!(
            parse(
                sample(None, Some(3), "2020-01-01", true),
                "import".into(),
                actor("RW3")
            )
            .is_err()
        );
        let rows = parse(
            sample(None, Some(3), "2020-02-30", false),
            "import".into(),
            actor("RW3"),
        )
        .unwrap();
        assert_eq!(rows.error_count, 1);
    }

    #[test]
    fn excel_date_serials_respect_the_workbook_epoch() {
        assert_eq!(
            date(&Data::Int(1), false),
            NaiveDate::from_ymd_opt(1900, 1, 1)
        );
        assert_eq!(
            date(&Data::Int(0), true),
            NaiveDate::from_ymd_opt(1904, 1, 1)
        );
        assert_eq!(
            date(&Data::Int(-690953), false),
            NaiveDate::from_ymd_opt(8, 3, 25)
        );
        assert_eq!(
            date(&Data::Int(-686407), false),
            NaiveDate::from_ymd_opt(20, 9, 4)
        );
    }
}

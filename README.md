<div align="center">
  <img src="apps/web/src/assets/paaredi-mark.svg" alt="Logo PAAREDI" width="84" />
  <h1>【 PAAREDI — Nextgen Cipamokolan 】</h1>
  <p>Platform pendataan anak dan remaja, kelengkapan dokumen kependudukan, serta rekapitulasi RW 01–12 Kelurahan Cipamokolan.</p>
</div>

<div align="center">

![Last Commit](https://img.shields.io/github/last-commit/amdqeis/nextgen?style=for-the-badge&color=303b2d&logo=git&logoColor=fafbf8&labelColor=242820)
[![CI Status](https://img.shields.io/github/actions/workflow/status/amdqeis/nextgen/rebuild-ci.yml?style=for-the-badge&color=445240&logo=githubactions&logoColor=fafbf8&label=CI&labelColor=242820)](https://github.com/amdqeis/nextgen/actions/workflows/rebuild-ci.yml)
![Repo Size](https://img.shields.io/github/repo-size/amdqeis/nextgen?style=for-the-badge&color=555d52&logo=files&logoColor=fafbf8&label=SIZE&labelColor=242820)

</div>

<div align="center">
  <h2>• overview •</h2>
</div>

<details>
  <summary>Features</summary>

  - **Ringkasan &amp; Kelengkapan Dokumen**: total anak menurut jenis kelamin, kepemilikan Akta Kelahiran, KIA, dan KTP, distribusi kelompok usia (`0–2`, `3–6`, `7–10`, `11–18`, `18–24`), serta filter tanggal acuan dan wilayah RW.
  - **Laporan &amp; Visualisasi**: rekap kelompok usia, data KB, distribusi usia kustom (histogram), perbandingan laki-laki/perempuan, dan grafik jumlah catatan per RW (`01`–`12`) dengan ekspor Excel.
  - **Manajemen Data Anak (CRUD)**: pencarian nama/orang tua/NIK, filter RW/RT, pengurutan kolom, serta panel samping rincian, tambah, ubah, dan hapus data.
  - **Workbook Excel, Backup &amp; Audit**: unduh templat, pratinjau dan komit impor `.xlsx`, ekspor hasil, pembuatan backup dataset anak/pengguna dengan checksum, pemulihan terkontrol, serta log audit aktivitas.
  - **Manajemen Akun &amp; RBAC**: peran `SUPERADMIN`, `ADMIN`, `USER`, dan petugas `RW1`–`RW12`, kewajiban ganti kata sandi awal, serta reset kata sandi melalui SMTP.

</details>

<details>
  <summary>Tech stack</summary>

  | Layer | Technology | Purpose |
  | --- | --- | --- |
  | Frontend | Vue 3.5, TypeScript, Vite 7, Vue Router 4, Lucide, Motion V | SPA landing, autentikasi, dashboard, laporan, data anak, backup, dan manajemen akun |
  | Backend | Rust (Edition 2024), Axum 0.8, Tokio, SQLx 0.8 | REST API `/api/v1`, validasi RBAC, migrasi PostgreSQL, dan orkestrasi backup |
  | Data &amp; Session | PostgreSQL 17, Redis 8 | Penyimpanan data anak/pengguna/audit dan manajemen sesi aktif |
  | Security &amp; Auth | Bcrypt, `HttpOnly` cookie, CSRF token, `auth_version`/`auth_epoch` | Hashing kata sandi, sesi server-side, proteksi mutasi, dan pencabutan sesi instan |
  | Excel &amp; Email | `calamine`, `rust_xlsxwriter`, `lettre` | Parsing/pembuatan workbook `.xlsx` dan pengiriman email reset kata sandi |
  | Testing &amp; CI/CD | Cargo Test, ESLint, OpenAPI TypeScript, Playwright, GitHub Actions | Verifikasi kontrak API, token desain, build web/API, dan container build |
  | Infrastructure | Docker, Docker Compose | Deployment layanan `postgres`, `redis`, `api`, dan `web` |

</details>

<details>
  <summary>Quick start (prerequisites &amp; installation)</summary>

  Prasyarat:
  - Node.js `>= 22.12` dan npm
  - Rust toolchain (`stable`, lihat `rust-toolchain.toml`)
  - PostgreSQL dan Redis

  Langkah menjalankan secara lokal:

  ```bash
  git clone https://github.com/amdqeis/nextgen.git
  cd nextgen

  cp .env.example .env
  npm ci
  ```

  Atur `DATABASE_URL`, `REDIS_URL`, dan `PUBLIC_APP_URL` di `.env`, lalu jalankan aplikasi pengembangan (backend Rust di `127.0.0.1:8080` dan frontend Vite di `127.0.0.1:5173`):

  ```bash
  ./start.sh
  ```

  Migrasi PostgreSQL dijalankan otomatis saat `paaredi-api` start. Build frontend produksi:

  ```bash
  npm run build --workspace apps/web
  ```

</details>

<details>
  <summary>Repository structure &amp; architecture overview</summary>

  ```text
  .
  ├── apps/
  │   ├── api/
  │   │   ├── Cargo.toml
  │   │   ├── migrations/              # Skema PostgreSQL (users, children, audit, backup)
  │   │   ├── openapi.json             # Kontrak API OpenAPI
  │   │   └── src/                     # auth, children, excel, reports, reset, users, main
  │   └── web/
  │       ├── package.json
  │       ├── tokens/                  # Token desain (silver-mist.tokens.json)
  │       └── src/                     # Halaman Vue, panel laporan, form, dan aset
  ├── docs/                            # Aset preview aplikasi
  ├── infra/                           # Dockerfile API/Web dan Compose dev/smoke/production
  ├── tests/                           # Pengujian end-to-end Playwright
  ├── tools/                           # Generator dan checker token desain
  ├── .github/workflows/rebuild-ci.yml # Pipeline verifikasi CI
  ├── docker-compose.yml               # Konfigurasi Compose lokal
  └── start.sh                         # Script peluncur development lokal
  ```

  Alur arsitektur sistem:

  ```text
  [Browser: Vue 3 SPA]
          |
          v  /api/v1/* (HttpOnly cookie + X-CSRF-Token)
  [Rust + Axum API (paaredi-api)]
     |-- Contract: apps/api/openapi.json -> apps/web/src/api-schema.ts
     |-- RBAC, session verification, Excel import/export, snapshots
          |                           |
          v                           v
    [PostgreSQL]                   [Redis]
  (records, audit,           (sessions & CSRF state)
   backup metadata)
  ```

</details>

<div align="center">
  <h2>• preview •</h2>
</div>

| Ringkasan, Kelompok Usia &amp; Laporan | Data Anak, Detail Drawer, Backup &amp; Akun |
| :---: | :---: |
| <img src="docs/demo-dashboard-laporan.gif" alt="Preview Ringkasan dan Laporan PAAREDI" /> | <img src="docs/demo-anak-workbook.gif" alt="Preview Data Anak, Backup, dan Akun PAAREDI" /> |

<div align="center">
  <h2>• api, authentication &amp; configuration •</h2>
</div>

<details>
  <summary>Authentication, CSRF &amp; role-based access</summary>

  - **Sesi Redis**: login menerbitkan cookie `HttpOnly` `paaredi_session` (idle timeout 30 menit, max age 12 jam; diperpanjang bila `remember_me` aktif lewat penanda `paaredi_remembered`).
  - **Proteksi CSRF**: setiap request mutasi wajib mengirim header `x-csrf-token` yang cocok dengan nilai `csrf_token` dari `/api/v1/auth/session`.
  - **Invalidasi sesi**: perubahan peran atau kata sandi memperbarui `auth_version` / `auth_epoch` sehingga sesi lama langsung tidak berlaku.
  - **RBAC**: `SUPERADMIN` dan `ADMIN` mengelola seluruh RW serta akun petugas; akun `RW1`–`RW12` hanya mengakses data anak pada RW yang ditugaskan.

</details>

<details>
  <summary>API endpoints &amp; examples</summary>

  Seluruh endpoint API berada di bawah prefix `/api/v1` (kontrak lengkap di `apps/api/openapi.json`).

  | Method | Endpoint | Description |
  | --- | --- | --- |
  | `GET` | `/api/v1/health/live`, `/api/v1/health/ready` | Status hidup dan kesiapan koneksi database/Redis |
  | `GET` | `/api/v1/auth/session` | Cek sesi aktif dan ambil `csrf_token` |
  | `POST` | `/api/v1/auth/login`, `/api/v1/auth/logout` | Masuk dan keluar sesi |
  | `POST` | `/api/v1/auth/change-password` | Ubah kata sandi akun aktif |
  | `POST` | `/api/v1/auth/password-reset/request`, `/confirm` | Permintaan dan konfirmasi reset kata sandi (SMTP) |
  | `GET` | `/api/v1/dashboard` | Ringkasan total anak, jenis kelamin, dokumen, dan kelompok usia |
  | `GET/POST` | `/api/v1/children` | Daftar dan tambah data anak |
  | `GET/PATCH/DELETE` | `/api/v1/children/{id}` | Detail, ubah, dan hapus data anak |
  | `GET` | `/api/v1/reports/{kind}`, `/members` | Rekap dan anggota laporan usia/KB |
  | `GET` | `/api/v1/charts/age-distribution`, `/by-rw` | Data histogram usia dan perbandingan RW `01`–`12` |
  | `GET/POST` | `/api/v1/excel/children/template`, `/export`, `/imports/preview`, `/imports/{id}/commit` | Templat, ekspor, pratinjau, dan komit impor `.xlsx` |
  | `GET/POST` | `/api/v1/backups`, `/backups/{kind}`, `/restores/{kind}/preview`, `/audit-logs` | Backup/pemulihan dataset dan riwayat audit |
  | `GET/POST/PATCH/DELETE` | `/api/v1/users`, `/users/{uid}`, `/role`, `/temporary-password` | Manajemen akun petugas dan reset sandi sementara |

  Contoh `POST /api/v1/auth/login`:

  ```json
  {
    "username": "admin",
    "password": "your-password",
    "remember_me": false
  }
  ```

  Contoh `GET /api/v1/auth/session` (`200 OK`):

  ```json
  {
    "data": {
      "user": {
        "uid": 1,
        "username": "admin",
        "email": "admin@example.com",
        "role": "SUPERADMIN",
        "must_change_password": false
      },
      "csrf_token": "<csrf-token>"
    }
  }
  ```

  Contoh `POST /api/v1/children` (wajib sesi aktif dan header `x-csrf-token`):

  ```json
  {
    "name": "Raka Pratama",
    "nik": "3273230101000001",
    "parent_name": "Budi Santoso",
    "gender": "L",
    "date_of_birth": "2018-04-12",
    "address": "Jl. Cipamokolan Raya No. 10",
    "rt": 2,
    "rw": 1,
    "akte": "YES",
    "kia": "YES",
    "ktp": "NO"
  }
  ```

</details>

<details>
  <summary>Environment variables</summary>

  Variabel berikut mengacu pada [.env.example](.env.example), `apps/api/src/`, dan `infra/compose.production.yml`.

  | Variable | Required | Description |
  | --- | --- | --- |
  | `DATABASE_URL` | Yes | DSN koneksi PostgreSQL |
  | `REDIS_URL` | Yes | URL koneksi Redis untuk sesi aplikasi |
  | `PUBLIC_APP_URL` | Yes | Origin publik aplikasi (misalnya `http://127.0.0.1:5173` saat lokal) |
  | `BIND_ADDR` | No | Alamat bind backend Rust (default `127.0.0.1:8080`) |
  | `API_PROXY_TARGET` | No | Target proxy `/api/v1` pada Vite dev server |
  | `BEHIND_WEB_PROXY` | No | Set `1` saat berjalan di belakang reverse proxy |
  | `SNAPSHOT_DIR` | No | Direktori penyimpanan snapshot backup lokal |
  | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TLS_MODE` | No | Konfigurasi SMTP untuk fitur reset kata sandi |

</details>

<div align="center">
  <h2>• testing, ci &amp; deployment •</h2>
</div>

<details>
  <summary>Testing &amp; CI</summary>

  Perintah pemeriksaan lokal:

  ```bash
  # Backend Rust
  cargo fmt --all --check
  cargo clippy --workspace --all-targets --locked -- -D warnings
  cargo test --workspace --locked

  # Frontend, kontrak API, token desain, lint, dan build
  npm run check:contract
  npm run check:tokens
  npm run lint
  npm run build --workspace apps/web

  # End-to-end Playwright
  npm run test:e2e
  ```

  Pipeline [.github/workflows/rebuild-ci.yml](.github/workflows/rebuild-ci.yml) menjalankan seluruh pemeriksaan Rust (`fmt`, `clippy`, `test`), validasi frontend (`check:contract`, `check:tokens`, `lint`, `build`), instalasi Chromium Playwright, dan build image Docker API (`infra/Dockerfile.api`) pada setiap Pull Request dan push ke branch `production`.

</details>

<details>
  <summary>Deployment</summary>

  Konfigurasi container produksi tersedia di `infra/compose.production.yml` (`postgres:17-alpine`, `redis:8-alpine`, `api`, dan `web`) bersama `infra/Dockerfile.api`, `infra/Dockerfile.web`, dan skrip `infra/release.sh` / `infra/check-candidate.sh`.

</details>

<div align="center">
  <h2>• versioning, contributing &amp; license •</h2>
</div>

<details>
  <summary>Versioning &amp; changelog</summary>

  Proyek ini mengikuti **Semantic Versioning** (`MAJOR.MINOR.PATCH`) dengan rilis resmi dicatat di GitHub Releases.

  | Version | Summary |
  | --- | --- |
  | `v2.0.0` | Rebuild penuh menggunakan backend Rust + Axum dan frontend Vue 3 + TypeScript dengan PostgreSQL, Redis, kontrak OpenAPI, alur workbook Excel, backup/audit, dan pipeline CI |

</details>

<details>
  <summary>Contributing &amp; code of conduct</summary>

  1. **Fork** repositori `amdqeis/nextgen` dan buat **feature branch** dari `master`.
  2. Salin `.env.example` menjadi `.env`, jalankan PostgreSQL dan Redis lokal, lalu pasang dependensi dengan `npm ci`.
  3. Jalankan pemeriksaan (`cargo fmt`, `cargo clippy`, `cargo test`, `check:contract`, `check:tokens`, `lint`, `build`).
  4. Gunakan gaya **Conventional Commits** (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`).
  5. Perbarui pengujian dan dokumentasi yang terdampak, lalu buka **Pull Request** lengkap dengan nomor isu terkait dan tangkapan layar bila mengubah antarmuka.

  **Code of Conduct**: jaga diskusi teknis tetap profesional dan saling menghargai. Jangan mengunggah data penduduk asli, kredensial, `.env`, atau token ke repositori publik.

</details>

<details>
  <summary>License</summary>

  Proyek ini dilisensikan di bawah [MIT License](LICENSE).

</details>

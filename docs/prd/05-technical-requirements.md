# 05. Arsitektur, API, Docker, dan delivery

[Kembali ke indeks](README.md)

Dokumen ini menetapkan target implementasi; struktur, endpoint, dan pipeline di bawah belum dibuat oleh pekerjaan PRD.

## Arsitektur target

```text
Browser
  -> Caddy / HTTPS
       /api/v1/* -> Rust API -> PostgreSQL
                            -> Redis (session, OTP, rate limit)
                            -> SMTP (password reset)
                            -> temporary upload / private snapshot volume
       /*        -> Next.js App Router
```

Frontend dan API berbagi origin. Tidak ada backend Python pada runtime baru. Logika akses, validasi, perhitungan laporan, Excel, serta transaksi berada di Rust; Next.js menangani render dan interaksi melalui kontrak API.

| ID | Kebutuhan | Keputusan target |
| --- | --- | --- |
| TECH-001 | Struktur aplikasi | apps/web untuk frontend; apps/api untuk backend; infra untuk konfigurasi Docker/deploy; docs/prd untuk kebutuhan |
| TECH-002 | Frontend | Next.js 16 App Router, React 19 yang memenuhi peer dependency, TypeScript; Node.js 22; CSS/token dan komponen terpilih dari Design System |
| TECH-003 | Backend | Rust stable yang dipin saat bootstrap; Axum/Tokio, Serde, SQLx PostgreSQL, redis, bcrypt, lettre, calamine, rust_xlsxwriter, serta utilitas cookie/crypto/tracing yang diperlukan |
| TECH-004 | Data | PostgreSQL 17 sebagai source of truth; Redis 8 untuk data sementara; volume PostgreSQL dan snapshot terpisah dari aplikasi lama |
| TECH-005 | Versi repeatable | Pilih rilis stable terpatch dalam major yang ditetapkan, simpan lockfile, pin toolchain dan image digest; jangan memakai canary atau floating latest pada produksi |
| TECH-006 | Batas tanggung jawab | Backend dipisah menjadi transport/handler, auth-policy, service, repository, dan Excel; aturan scope/usia dipakai ulang oleh semua representasi |

Next.js 16 dipilih berdasarkan status dukungan yang diperiksa pada tanggal PRD. Design System menggunakan Next.js 15 pada demo; adaptasi ke target harus dibuktikan melalui typecheck/build dan browser test, bukan diasumsikan kompatibel. Sumber: [Next.js Support Policy](https://nextjs.org/support-policy).

Reuse Lucide React, Motion, Recharts, dan GSAP yang sudah ada di Design System hanya bila dipakai. Tidak ada kebutuhan menambah framework UI lain atau platform deployment lain. Playwright menjadi alat browser testing; dependencies baru di luar kategori yang telah disepakati harus disertai alasan dan persetujuan sebelum ditambahkan.

## Penyimpanan minimum

| Entitas target | Isi penting | Invariant |
| --- | --- | --- |
| users | uid integer, username, email, password_hash, role, must_change_password, auth_version UUID, created_at, updated_at | Username/email unik secara case-insensitive; role valid; hash tidak keluar melalui DTO |
| children | id integer, name, nik, gender, date_of_birth, parent_name, address, rt, rw, akte, kia, ktp, version integer, created_at, updated_at | RW 1-12, enum valid, DOB valid, version naik pada update; NIK teks tanpa unique constraint |
| backup_runs | Jenis dataset, aktor, waktu, jumlah record, checksum, hasil | Metadata backup sukses hanya setelah workbook terbentuk; tidak berisi isi workbook/hash password |
| file_operations | ID opaque, jenis operasi, aktor/auth version, checksum, target revision, expiry, status, jumlah record, lokasi stage privat | Preview terikat aktor/jenis/file; hanya satu commit yang dapat menerapkan operasi |
| audit_logs | Aktor snapshot, role, operasi, objek, waktu UTC, request ID, hasil, metadata field/count/RW | Tidak terhapus bersama akun atau restore; tanpa isi field sensitif |
| system_state | Revisi dataset anak/akun dan auth_epoch UUID | Revisi berubah dalam transaksi mutasi; auth_epoch berganti saat restore akun |

nama field parent_name pada database/API dipetakan secara eksplisit ke parrent hanya pada kontrak workbook lama. Batas/nullable field mengikuti dokumen fungsional dan Excel. Kolom waktu metadata memakai TIMESTAMPTZ UTC; tanggal lahir memakai DATE. Tanggal acuan default dihitung berdasarkan Asia/Jakarta, bukan timezone host.

Index minimum: primary key, unique username/email ternormalisasi, children(rw, id), children(rw, date_of_birth), children(nik), serta indeks waktu/aktor/operasi pada audit. Pencarian teks diparameterisasi; optimasi lebih lanjut harus berdasarkan pengukuran, bukan menambah dependency pencarian pada v1.

## Kontrak HTTP bersama

Prefix: /api/v1. Request/response JSON memakai snake_case, tanggal YYYY-MM-DD, waktu RFC3339 UTC, role/nama enum sesuai dokumen RBAC. Unduhan mengembalikan binary XLSX dengan Content-Disposition attachment.

```typescript
type Role = "USER" | "ADMIN" | "SUPERADMIN"
  | "RW1" | "RW2" | "RW3" | "RW4" | "RW5" | "RW6"
  | "RW7" | "RW8" | "RW9" | "RW10" | "RW11" | "RW12";

type ApiSuccess<T> = { data: T };
type ApiList<T> = {
  data: T[];
  pagination: {
    page: number; page_size: number; total: number; total_pages: number;
  };
};
type ApiError = {
  error: { code: string; message: string; fields?: Record<string, string[]> };
  request_id: string;
};

type Actor = {
  uid: number; username: string; email: string; role: Role;
  rw_scope: number | null; must_change_password: boolean;
};
type ChildInput = {
  name: string; nik: string; parent_name: string; gender: "L" | "P";
  date_of_birth: string; address?: string | null; rt?: number | null;
  rw?: number; akte?: "YES" | "NO"; kia?: "YES" | "NO";
  ktp?: "YES" | "NO";
};
type Child = Omit<ChildInput, "rw" | "akte" | "kia" | "ktp"> & {
  id: number; rw: number; akte: "YES" | "NO"; kia: "YES" | "NO";
  ktp: "YES" | "NO"; version: number;
  created_at: string; updated_at: string;
};
```

Jenis ChildInput tidak menggantikan validasi runtime. rw boleh tidak dikirim hanya oleh operator; ADMIN/SUPERADMIN wajib memilih RW. Input unknown/field sensitif seperti role pada CRUD anak atau password_hash pada akun ditolak, bukan mass assignment.

Query daftar anak: page=1, page_size=10 (10/20/50/100), search, sort (id/name/parent_name/gender/date_of_birth/rt/rw), direction=asc atau desc, rw, rt. Search/filter dikombinasikan dengan AND setelah scope. Default sort id asc; urutan lain menambahkan id sebagai tie-breaker. Nilai tidak valid menghasilkan 422. Halaman melewati hasil mengembalikan daftar kosong dengan total sebenarnya; total_pages minimal 1.

Query laporan/dashboard/chart: reference_date default hari ini dan rw opsional; tidak mengirim rw berarti seluruh scope aktor. Operator hanya boleh mengirim RW sendiri; nilai all eksplisit atau RW berbeda ditolak. Tidak ada selected_rw/selected_date global pada session. Semua respons privat memakai Cache-Control: no-store; Next.js tidak membagikan respons pribadi lewat cache publik/static generation.

## Endpoint autentikasi

| Metode dan path | Input | Output/kebijakan |
| --- | --- | --- |
| GET /auth/session | Cookie bila ada | 200 data berisi user: Actor atau null dan csrf_token; membuat sesi anonim bila diperlukan, no-store |
| POST /auth/login | username, password, remember_me opsional | 200 Actor dan cookie sesi yang dirotasi. Opsi remember_me mengaktifkan sesi permanen. Kredensial salah menghasilkan 401. |
| POST /auth/logout | Body kosong | 204, hapus sesi/cookie |
| GET /me | Sesi | 200 Actor; tidak membawa password/hash/auth_version |
| POST /auth/change-password | current_password, new_password, confirm_password | 204, hapus pembatasan password sementara dan batalkan sesi; login ulang |
| POST /auth/password-reset/request | email | 202 dengan pesan umum dan challenge_id opaque untuk alur verifikasi; bentuk sama untuk email tidak terdaftar |
| POST /auth/password-reset/confirm | challenge_id, otp, new_password, confirm_password | 204, pakai OTP sekali, batalkan sesi/challenge terkait, login ulang |

Seluruh POST memakai X-CSRF-Token dari sesi dan Origin yang diizinkan. Browser memakai cookie same-origin; tidak menyimpan bearer token atau password ke localStorage. Reset challenge tetap tunduk rate limit akun/IP meskipun sesi anonim berubah. Gangguan SMTP yang diketahui harus menghasilkan kegagalan umum yang tidak mengungkap apakah email terdaftar; request diterima tidak dilabeli sebagai email pasti terkirim.

## Endpoint data dan laporan

| Metode dan path | Input | Output |
| --- | --- | --- |
| GET /children | Query daftar | ApiList Child; tidak menambah usia implisit yang berbeda dari tanggal acuan laporan |
| POST /children | ChildInput | 201 Child; version awal 1 |
| GET /children/{id} | ID | 200 Child dalam scope |
| PATCH /children/{id} | Field ChildInput yang diubah dan version terkini | 200 Child; cek scope lama/hasil; versi berbeda 409 |
| DELETE /children/{id} | version pada JSON body | 204; scope dan versi diverifikasi |
| GET /dashboard | reference_date, rw | Jumlah eligible, L/P, dokumen YES/NO, kelompok usia, dan konteks filter |
| GET /reports/age-groups | reference_date, rw | Daftar interval dengan count_l, count_p, total; total usia 0-24 |
| GET /reports/kb | reference_date, rw | Bentuk sama, interval KB |
| GET /reports/{kind}/members | kind=age-groups atau kb; group sesuai interval; gender opsional, tanggal/RW dan pagination | Daftar anak dengan age_years pada tanggal acuan yang sama |
| GET /charts/age-distribution | reference_date, rw | Bar usia 0-24, 25+, dan total eligible |
| GET /charts/by-rw | reference_date | Jumlah eligible RW 1-12, hanya ADMIN/SUPERADMIN |

Usia daftar umum dihitung frontend dari DATE menggunakan aturan tahun penuh yang sama dan tanggal hari ini yang ditampilkan; usia laporan/rincian dihitung backend. Gender dan dokumen dihitung dari record eligible yang sudah lahir pada tanggal acuan. Tidak ada tren waktu acak atau penambahan atribut kesehatan baru.

## Endpoint akun, Excel, dan audit

| Metode dan path | Kontrak inti | Hak |
| --- | --- | --- |
| GET /users | page, page_size, search, role opsional; hasil DTO akun tanpa secret | ADMIN/SUPERADMIN sesuai target |
| POST /users | username, email, role, temporary_password; 201 DTO akun | ADMIN/SUPERADMIN sesuai role hasil |
| GET /users/{uid} | DTO akun tanpa secret | ADMIN/SUPERADMIN sesuai target |
| PATCH /users/{uid}/role | role; 200 DTO akun; batalkan sesi target | ADMIN/SUPERADMIN sesuai target/hasil |
| POST /users/{uid}/temporary-password | temporary_password; 204; wajib ganti, sesi dibatalkan; untuk akun lain, bukan pengganti change-password diri sendiri | ADMIN/SUPERADMIN sesuai target |
| DELETE /users/{uid} | 204; larang hapus diri/terakhir | ADMIN/SUPERADMIN sesuai target |
| GET /excel/children/template | XLSX template sembilan kolom | Role data |
| GET /excel/children/export | Query daftar tanpa page/page_size; XLSX seluruh hasil | Role data sesuai scope |
| POST /excel/imports/preview | Multipart file; 201 preview | Role data sesuai scope |
| POST /excel/imports/{preview_id}/commit | acknowledge_duplicates boolean; 200 jumlah inserted | Pemilik preview dengan akses terkini |
| GET /excel/reports/age-groups | Query laporan; XLSX | Role data sesuai scope |
| GET /excel/reports/kb | Query laporan; XLSX | Role data sesuai scope |
| GET /backups | Waktu backup sukses terakhir per jenis | SUPERADMIN |
| POST /backups/{kind} | kind=children atau users; binary XLSX | SUPERADMIN |
| POST /restores/{kind}/preview | kind=children atau users; multipart file; 201 preview | SUPERADMIN |
| POST /restores/{kind}/{preview_id}/commit | current_password, confirmation sesuai jenis; 200 jumlah restored | SUPERADMIN dan pemilik preview |
| GET /audit-logs | page, page_size, actor_uid, operation, from, to; hasil berpaginasi | SUPERADMIN |

Preview berisi preview_id, kind, expires_at, row_count, current_count untuk restore, error_count, warning_count, errors/warnings dengan row dan field, can_commit, serta requires_duplicate_acknowledgement. Error detail dibatasi 100 entri dengan total aslinya agar respons terukur. Tidak mengembalikan sel password, isi workbook lengkap, atau nilai NIK sensitif. Preview bermasalah tetap 201 dengan can_commit=false jika file berhasil dibaca; file rusak/header salah menghasilkan 422.

Untuk ekspor biasa, pagination bukan filter dan dilarang memotong hasil. Query yang tidak dikenal ditolak 422. Path pada tabel relatif terhadap /api/v1; placeholder bukan endpoint bebas yang menerima jenis selain enum tercantum.

## Transaksi dan kegagalan

- Mutasi data dan audit sukses berada dalam transaksi PostgreSQL yang sama. Validasi versi/scope untuk write diulang pada transaksi; query parameterized dan whitelist sort wajib.
- Setiap mutasi menaikkan revisi dataset terkait. Impor/restore memeriksa revisi preview di dalam transaksi; bila berubah, 409 dan pengguna membuat preview baru.
- Commit file mengunci ledger file_operations agar dua request tidak menerapkan operasi yang sama. File/hash/aktor/jenis/version harus cocok dan preview belum kedaluwarsa/terpakai.
- Restore memakai lock dataset dan snapshot privat dari keadaan konsisten sebelum mengganti record. Audit dan metadata tidak ikut diganti. Snapshot gagal berarti tidak ada perubahan.
- Reset sequence memakai ALTER SEQUENCE RESTART dalam transaksi penggantian, bukan setval yang diasumsikan ikut rollback. Nilai berikutnya max ID + 1, atau 1 jika kosong. Dokumentasi PostgreSQL menjelaskan sifat transactional RESTART pada [ALTER SEQUENCE](https://www.postgresql.org/docs/17/sql-altersequence.html).
- Restore akun mengganti auth_epoch dan auth_version sebelum commit. Sesi/challenge Redis lama langsung tidak valid walaupun pembersihan Redis tertunda; pembatalan tidak bergantung hanya pada penghapusan key yang bisa gagal.
- Parsing/writing XLSX dan hashing bcrypt dijalankan di worker blocking dengan concurrency terbatas agar tidak memblokir runtime async. Tidak diperlukan sistem antrean terpisah untuk v1.
- Jika koneksi HTTP putus setelah commit, perubahan tidak diulang pada retry preview yang sama. UI memuat ulang status/daftar sebelum pengguna memulai impor baru.

## Docker dan konfigurasi

| ID | Kebutuhan | Perilaku |
| --- | --- | --- |
| OPS-001 | Container terpisah | Multi-stage image Next.js standalone dan binary Rust, user non-root, dependency terkunci; PostgreSQL/Redis memakai image resmi yang dipin |
| OPS-002 | Isolasi deployment | Compose project paaredi-v2; volume/database baru; PostgreSQL/Redis hanya network internal; tidak mengekspos port keduanya ke publik |
| OPS-003 | Caddy saat ini | /api/v1/* ke API, rute lain ke web; alias network unik paaredi-v2-api/paaredi-v2-web agar tidak berbenturan dengan service web lama pada caddy_net |
| OPS-004 | Secret/config | Environment server/GitHub Secrets; tidak masuk Git, image layer, build args, PRD, log, atau variabel NEXT_PUBLIC; contoh env hanya nama variabel |
| OPS-005 | Health | GET /api/v1/health/live mengecek proses; /health/ready memeriksa PostgreSQL, schema, Redis dan mengembalikan 503 jika belum siap; tidak mengungkap detail sensitif |
| OPS-006 | Bootstrap | Migration versioned untuk database baru; perintah CLI sekali pakai membuat SUPERADMIN pertama dari input operator/env sementara tanpa password bawaan/log; tidak otomatis reset atau membuat akun pada setiap deploy |
| OPS-007 | Persistensi dan recovery | Backup database operasional mencakup seluruh metadata; volume snapshot privat; aplikasi tidak menjalankan drop/reset atau down -v pada deploy/rollback |
| OPS-008 | Batas request | Samakan batas 25 MiB upload di Caddy/Rust/client; taruh .env, .git, cache/build, sample sensitif, dan nested .git DesignSystem di luar Docker context |

Variabel target minimum: DATABASE_URL, REDIS_URL, PUBLIC_APP_URL, SESSION_IDLE_SECONDS, SESSION_MAX_SECONDS, SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, SMTP_FROM, SMTP_TLS_MODE, UPLOAD_MAX_BYTES, UPLOAD_MAX_ROWS, UPLOAD_MAX_UNCOMPRESSED_BYTES, PREVIEW_TTL_SECONDS, SNAPSHOT_DIR, LOG_LEVEL. Nilai default nonsecret mengikuti PRD; konfigurasi SMTP/URL produksi yang belum tersedia tidak diisi nilai rekaan. Cookie Secure mengikuti HTTPS produksi, bukan asal header proxy yang tidak dipercaya.

GET /health/ready pada tabel OPS berarti /api/v1/health/ready. Kedua health endpoint hanya mengirim status umum; SMTP tidak menjadi syarat read-only dashboard, tetapi reset password harus menangani kegagalannya.

## CI/CD branch production

Pipeline deploy wajib hanya dipicu push pada production. Pull request boleh menjalankan CI terpisah tanpa secret produksi/deployment.

```yaml
on:
  push:
    branches:
      - production
```

Urutan yang wajib dituangkan ke workflow saat implementasi:

1. Checkout commit, gunakan lockfile, jalankan frontend typecheck/lint/build serta backend fmt/clippy/test dan pengujian integrasi kritis RBAC/Excel.
2. Build kedua image Docker dan smoke test stack terisolasi dengan PostgreSQL/Redis, termasuk migration pada database kosong.
3. Publish image web/API ke GHCR memakai tag commit SHA dan metadata sumber. Gunakan GITHUB_TOKEN dengan hak minimum; Actions dipin ke commit yang direview.
4. Deploy lewat SSH dengan host key terverifikasi, environment production, dan satu deployment aktif pada saat yang sama. Commit lama tidak boleh menggantikan commit baru karena job berjalan bersamaan.
5. Pull pasangan image dari SHA yang sama; jalankan migration satu kali; start service; tunggu readiness dengan timeout terukur.
6. Verifikasi HTTPS portal, session/API, dan smoke test berizin. Tandai sukses hanya setelah hasil ini; kegagalan tidak mengumumkan deployment berhasil.
7. Simpan SHA/digest sebelumnya dan hasil health untuk rollback. Secret tidak dicetak dan shell tracing tidak digunakan untuk perintah berkredensial.

Penerbitan image mengikuti [panduan resmi GitHub Actions](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images). SSH_HOST, SSH_PORT, SSH_USER, SSH_PRIVATE_KEY, SSH_KNOWN_HOSTS, DEPLOY_PATH, dan izin pull GHCR merupakan konfigurasi lingkungan yang harus disediakan operator; dokumen ini tidak menyimpan nilainya.

## Initial cutover dan rollback

1. Siapkan project/database baru tanpa menghentikan atau mereset database Flask.
2. Jalankan migration, bootstrap SUPERADMIN, dan verifikasi login/password sementara serta alur utama di jalur kandidat yang tidak ambigu.
3. Catat bahwa rilis dimulai kosong dan distribusikan akun baru melalui admin; tidak ada pemindahan akun lama otomatis.
4. Alihkan upstream Caddy sesudah pemeriksaan. Kegagalan sebelum cutover tetap menggunakan aplikasi lama.
5. Untuk rilis lanjutan, rollback pasangan image ke SHA sebelumnya hanya bila schema masih kompatibel; perubahan schema harus mendukung strategi expand/contract.
6. Jika kandidat gagal health sebelum menerima traffic, hentikan kandidat dan pulihkan pasangan image/upstream sebelumnya tanpa menghapus volume.
7. Setelah pengguna menulis data ke database baru, rollback ke aplikasi Flask tidak otomatis memindahkan data tersebut. Hentikan write, ambil snapshot, dan susun pemulihan data secara eksplisit sebelum kembali ke database lama.

Akses VPS, kemampuan pull GHCR, kapasitas disk, DNS/HTTPS, pengiriman SMTP, dan eksekusi hosted Actions memerlukan verifikasi langsung. Compose config yang valid atau build lokal tidak membuktikan deployment sehat.

# State

- `./start.sh` memakai PostgreSQL lokal dari `.env` dan Valkey `paaredi-valkey.service` di `127.0.0.1:6379`. Endpoint kesiapan melalui Vite memberi HTTP 200.
- Database lokal `nextgen` berisi 162 data anak (150 `SIM-PAAREDI-` + 12 dummy `DUMMY-ID-`) pada 12 RW, 13 akun lintas role (`SUPERADMIN`, `ADMIN`, `RW1`–`RW8`/`RW12`, `USER`, serta akun wajib ganti password), 14 riwayat audit, dan 2 catatan backup untuk pengujian seluruh halaman.
- Chromium mengukur transisi sidebar 232–72 px dan grafik saat data tiba atau filter berubah. Panel anak dan tabel rekap diperiksa pada 320, 390, 768, dan 1440 px, termasuk posisi aksi terhadap dock.
- Alur simpan Data Anak dan ekspor Excel lulus di PostgreSQL serta Valkey terisolasi. Enam tautan lama tetap membuka panel atau bagian rekap dengan filter yang dibawa dari URL.
- Empat belas skenario Playwright portal lulus di Chromium, termasuk rotasi cookie, deep link, aturan peran, logout, hover Masuk yang terputus, pembatalan sentuhan, dan parallax saat menggulir.
- Beranda di `/` dan `/home` memakai aset identitas khusus. Render login dan reset setelah navigasi dari beranda cocok dengan baseline pada 390 dan 1440 px.
- Audit portal mencakup 26 render akhir di 320–1440 px, zoom Chromium dan pembesaran teks 200%, reduced motion, serta login 401 dari API lokal. Lihat `docs/public-portal-audit.md`.
- Tes E2E `tests/input-excel.spec.ts` (5/5) memverifikasi input manual anak, template/impor Excel (valid, file korup/0-byte/ekstensi salah/formula, header salah, workbook kosong, validasi baris/kolom, RW scope `demo_rw1`, NIK duplikat intra-file & DB dengan/tanpa persetujuan, cleanup kembali ke 162 anak), ekspor Excel, serta backup/restore preview.
- `WorkbookFlow.vue`, `admin-ui.css`, dan `apps/api/src/excel.rs` diperbarui dengan panduan langkah berikutnya yang spesifik dalam bahasa Indonesia tanpa mengubah kontrak API.
- Dashboard (`DashboardPage.vue`, `dashboard.css`) memperbarui angka secara in-place via fetch tanpa unmount DOM atau memutar ulang animasi masuk; `tests/dashboard-update.spec.ts` (3/3) dan review visual mengonfirmasi stabilitas pada desktop 1440x900 dan mobile 390x844.
- Scroll-reveal GPU-composited (`opacity` + `translate3d`, once-reveal via `useScrollReveal.ts`) ditambahkan untuk bagian below-the-fold di `LandingPage.vue` dan panel grafik/rekap di `ReportsPage.vue` (`ReportGroupPanel`, `ReportChartPanel`, `ReportComparisonPanel`) tanpa memutar ulang saat filter berubah serta menghormati `prefers-reduced-motion: reduce`; `tests/scroll-motion.spec.ts`, `tests/public-portal.spec.ts`, dan `tests/admin-ux.spec.ts` lulus (20/20).
- Penerimaan aplikasi masih memerlukan workbook operasional dan verifikasi lingkungan VPS/GHCR/SMTP.

- Checkout saat ini berada di `rebuild/rust-vue`; perubahan lokal dari branch master tersimpan di `stash@{0}`.
- Snapshot backup mengisi data anak lokal dengan 6.565 baris yang cocok persis pada 12 kolom menurut perbandingan workbook dan PostgreSQL; migrasi lokal mengizinkan RT 0 untuk kompatibilitas sumber.
- Empat belas akun RW1–RW12, ADMIN, dan SUPERADMIN tersedia dengan password acak berbeda; kredensial ada di `/home/key/.local/state/nextgen/rebuild-accounts.txt` dengan mode 600.
- Verifikasi database: 14 hash cocok dengan kredensial, role benar, 27 akun total. `cargo test --locked -p paaredi-api` lulus 7/7. Belum ada commit atau push untuk perubahan ini.
- Password 14 akun lokal diputar ke nilai unik 8 karakter alfanumerik atas permintaan pengguna; hash bcrypt diverifikasi dan kredensial diperbarui di `/home/key/.local/state/nextgen/rebuild-accounts.txt` (mode 600).
- `verify_origin` di `apps/api/src/auth.rs` kini mengizinkan alias `localhost`/`127.0.0.1` pada skema `http` dengan port yang sama saat `PUBLIC_APP_URL` adalah origin loopback HTTP lokal, sambil menjaga origin HTTPS/produksi tetap eksak dan menolak origin asing/kosong. `LoginPage.vue` dan `landing.css` diperbarui: 401 menampilkan `'Username atau password salah.'` (tanpa membocorkan eksistensi akun), menggoyangkan kedua field kredensial secara konsisten (tetap menghormati `prefers-reduced-motion`), memfokuskan `#auth-password` setelah 401, meniadakan overlap transisi error saat submit, mencadangkan tinggi 2 baris pada `.auth-message-space`/`.auth-form-error`, serta memberi `:focus-visible` pada `.auth-notice`. `cargo test --locked -p paaredi-api` (10/10), typecheck/build/lint web, dan verifikasi Playwright pada `http://localhost:5173` & `http://127.0.0.1:5173` (1440x900, 390x844, 320x568, 200%, reduced-motion) lulus dengan server persisten (`./start.sh`) tetap aktif.
- `.env.example` mencantumkan `PUBLIC_APP_URL`: nilai lokal `http://127.0.0.1:5173`, sedangkan server harus memakai origin HTTPS publik yang benar-benar dibuka pengguna.
- Halaman Data Anak memakai komponen aksi workbook terpisah dengan tombol Impor, Ekspor, dan Template; toggle Tabel Ringkas dihapus tanpa menghapus tabel datanya.
- Rekap distribusi usia mempertahankan rentang bawaan 0–2, 3–6, 7–10 serta mendukung rentang khusus; validasi dan hitungan ulang lokal memakai data usia per tahun.
- Verifikasi mandiri perubahan UI: `npm --workspace apps/web run build`, `npm run lint`, `npm run check:contract`, `npm run check:tokens`, `git diff --check`, dan Playwright terarah (8/8) lulus. Lint masih menampilkan 3 peringatan yang sudah ada dari `apps/web/.vite/deps`.
- Perbaikan P2 hasil review visual sudah diterapkan. Review visual ulang belum selesai karena kuota Gemini reviewer; langkah berikutnya adalah mengulang review setelah kuota pulih lalu menyelesaikan verifikasi independen. Belum ada commit atau push.

- Audit desain dan motion V7 selesai di Orca Run `run_2db7e54345c9`. Review visual Gemini mencakup 320, 390, 768, dan 1440 px dengan fixture. Verifikasi Codex independen selesai.
- Prioritas perbaikan berikutnya: label dan pengelompokan usia 25+, konsistensi cakupan ekspor saat tabel menampilkan hasil lama, serta edit catatan hasil restore dengan RT 0. Audit belum mengubah implementasi.
- Regresi Playwright terarah 21/22 lulus. Satu assertion jarak 16 px gagal akibat selisih subpiksel dan lulus pada pengulangan terarah 3/3.

- Rekap kini memakai satu input rentang usia tambahan (0–24) dengan hasil terpisah. Cakupan lama tidak dipakai untuk hasil custom saat filter baru sedang dimuat.
- Rekap memakai baris 40/60 dan 60/40 saat ruang konten cukup. Pada lebar sempit tabel mempertahankan kata utuh dan fokus terlihat di dalam batas panel.
- Build, lint (0 error, 3 peringatan cache Vite), `git diff --check`, dan 8 tes Playwright dengan fixture lulus setelah perapian responsif. Review Gemini dan verifikasi Codex untuk Run `run_ff3b64a04f45` selesai.

- Beranda `/` dan `/home` memakai ilustrasi Posyandu 2D dengan satu aksi Masuk serta informasi cakupan RW dan rekap. Portal pengunjung tetap memakai jalur login dan pemulihan yang sama.
- Review visual pada delapan ukuran layar memverifikasi framing dan kontras. Perbaikan terakhir membatasi lebar CTA dan konten pada pembesaran teks 200% di 320 px.
- Build web, lint (0 error dan 3 peringatan cache Vite), `git diff --check`, dan 15 tes Playwright portal dan motion dengan fixture lulus.

- Beranda berlanjut ke bagian “Dari Posyandu ke rekap wilayah”. Ilustrasi yang sama bergerak di dalam bingkai saat bagian ini masuk layar.
- Review visual dan verifikasi independen pada Run `run_398bf17ccc6d` lulus. Cakupan meliputi desktop, tablet, mobile, teks 200%, reduced motion, dan simulasi CSS tanpa scroll timeline.
- Build, lint (0 error dan 3 peringatan cache Vite), `git diff --check`, dan 15 tes Playwright dengan fixture lulus.

- Halaman Masuk memakai ilustrasi dan palet beranda dengan panel form yang dapat dibaca di atas gambar. Gaya baru diisolasi di rute login.
- Build, lint (0 error dan 3 peringatan cache Vite), `git diff --check`, dan 15 tes Playwright dengan fixture lulus. Probe lanskap 844×390 dan 667×375 mengonfirmasi tombol Masuk terlihat pada ukuran teks normal dan form dapat digulir tanpa kliping pada 200%.
- Perbandingan hash terhadap awal pekerjaan mengonfirmasi sumber Dashboard, beranda, pemulihan password, serta CSS bersama tetap sama.
- Database server di `.env` (`148.230.99.88:5432/nextgen`, URL-encoded agar valid di bash/`sqlx`) di-reset dari skema lama ke skema baru (`0001_initial`, `0002_excel`, `0003_allow_zero_rt`).
- Empat belas akun server (`superadmin`, `admin`, `rw1`–`rw12`) dibuat dengan `email = NULL`, `must_change_password = false`, dan password alfanumerik 8 karakter acak (disimpan di `/home/key/.local/state/nextgen/server-accounts.txt` mode 600).
- Restore via `paaredi-api` (`/api/v1/restores/children/preview` & `commit`) memuat 6.565 baris dari `/home/key/Downloads/Backup Child 2026-12-01 10_55_59.xlsx`; verifikasi DB memastikan 6.565/6.565 baris cocok pada 12 kolom dan 14/14 hash bcrypt valid.
- Sisa runtime/artefak lokal (`flask_session/`, `__pycache__/`, `venv/`, `docs/backups/`, `test-results/`) dihapus, `.gitignore` menambahkan `/apps/web/.vite/` dan `/DesignSystem/`, sedangkan `apps/api/migrations/*.sql` dipertahankan karena di-embed oleh `sqlx::migrate!()`.
- Docker disusun mengikuti struktur `LearningArrafi` dengan 2 image terpisah: `apps/api/Dockerfile` (`context: ./apps/api`, port `8080`, `nextgen_backend`) dan `apps/web/Dockerfile` (`context: ./apps/web`, `serve` port `3000`, `nextgen_frontend`) pada `docker-compose.yml` root (`caddy_net` external, `PUBLIC_APP_URL` ber-fallback agar startup aman); build standalone dan uji smoke kedua container lulus.

- Nextgen aktif di `https://nextgen.cipamokolan.id` pada Server1Abdimas. Caddy memakai rute API dan frontend terpisah. Container lama `nextgen-app` dihentikan setelah pengalihan.
- PostgreSQL Nextgen tetap berisi 6.565 data anak. Kredensial yang sama berhasil dipakai setelah URL di-encode. Healthcheck backend dan Redis lulus setelah deploy.
- Pemeriksaan HTTPS publik mendapatkan 200 untuk beranda, deep link, aset JavaScript, dan readiness. Login dan sesi RW1 menghasilkan 200, logout 204.

- Password 14 akun produksi (`admin`, `superadmin`, `rw1`–`rw12`) dirotasi dalam satu transaksi PostgreSQL. Versi autentikasi tiap akun diperbarui untuk mencabut sesi lama.
- Login dan logout publik lulus untuk 14/14 akun. Sesi lama RW1 menjadi anonim dan password lamanya ditolak dengan HTTP 401.
- Daftar kredensial lokal diperbarui dengan mode 600. Akun dapat memakai password baru langsung pada halaman login produksi.

- Opsi Ingat saya membuat sesi terautentikasi permanen di Redis. Logout, perubahan password dan pencabutan akses membatalkan sesi. Cookie diperbarui saat aplikasi dibuka kembali.
- Rekaman Ingat saya dari versi 30 hari kehilangan TTL saat pertama kali diakses kembali dengan cookie yang masih valid. Sesi reguler mengikuti batas menganggur 30 menit dan batas total 12 jam.
- Tes Rust mencakup prioritas cookie login ketika pembaruan dari tab lain tiba terlambat. Cookie cadangan dapat memulihkan sesi yang diingat setelah cookie login utama habis.
- Redis persisten di Compose Server1Abdimas mempertahankan sesi ketika image backend dan frontend diperbarui.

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

# State

- `./start.sh` memakai PostgreSQL lokal dari `.env` dan Valkey `paaredi-valkey.service` di `127.0.0.1:6379`. Endpoint kesiapan melalui Vite memberi HTTP 200.
- Database lokal `nextgen` berisi 150 data simulasi `SIM-PAAREDI-` pada 12 RW dan akun admin demo. Uji API lokal mengonfirmasi login, logout, guard halaman privat, dan tautan langsung filter RW 12.
- Dashboard telah diuji dengan fixture pada 320/390/768/1440 px, termasuk konteks tanggal/RW, fokus di atas dock seluler, retry, kondisi kosong, dan rute sesuai role.
- Empat belas skenario Playwright portal lulus di Chromium, termasuk rotasi cookie, deep link, aturan peran, logout, hover Masuk yang terputus, pembatalan sentuhan, dan parallax saat menggulir.
- Beranda di `/` dan `/home` memakai aset identitas khusus. Render login dan reset setelah navigasi dari beranda cocok dengan baseline pada 390 dan 1440 px.
- Audit portal mencakup 26 render akhir di 320–1440 px, zoom Chromium dan pembesaran teks 200%, reduced motion, serta login 401 dari API lokal. Lihat `docs/public-portal-audit.md`.
- Penerimaan aplikasi masih memerlukan workbook operasional dan verifikasi lingkungan VPS/GHCR/SMTP.

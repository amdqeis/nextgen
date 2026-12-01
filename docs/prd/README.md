# PRD PAAREDI

- Versi: 1.0
- Tanggal: 2026-11-12
- Status: spesifikasi kebutuhan rebuild; implementasi belum dilakukan
- Nama project/repository: Nextgen
- Nama produk pada UI: PAAREDI

## Tujuan

PAAREDI membantu petugas RW dan kelurahan mencatat data anak, memantau kelengkapan dokumen kependudukan, dan menghasilkan rekap usia serta laporan KB. Rebuild harus mempertahankan fungsi dan pertukaran Excel yang sudah digunakan, menegakkan akses berdasarkan role pada backend, dan mengikuti Design System yang diberikan.

Dokumen ini menjadi acuan implementasi menggunakan Next.js, Rust, Redis, PostgreSQL, dan Docker. Pekerjaan penyusunan PRD tidak mencakup perubahan aplikasi, pemasangan dependensi, migrasi data, atau deployment.

## Cara membaca

| Dokumen | Isi | Pembaca utama |
| --- | --- | --- |
| [01-current-system.md](01-current-system.md) | Struktur dan flow aplikasi lama, bukti sumber, gap, serta pemetaan fitur | Product, engineering |
| [02-functional-requirements.md](02-functional-requirements.md) | Halaman, alur pengguna, field, validasi, laporan, dan arahan UI | Product, frontend, backend |
| [03-rbac-security.md](03-rbac-security.md) | Matriks seluruh role, kewenangan akun, sesi, dan audit | Backend, QA, reviewer |
| [04-excel-compatibility.md](04-excel-compatibility.md) | Kontrak workbook, impor, ekspor, backup, dan restore | Backend, QA, operator |
| [05-technical-requirements.md](05-technical-requirements.md) | Arsitektur, model data, kontrak API, Docker, dan CI/CD | Engineering, operations |
| [06-acceptance-criteria.md](06-acceptance-criteria.md) | Skenario pengujian, bukti penerimaan, dan checklist rilis | QA, product, operations |

Urutan pembacaan: konteks sistem lama, kebutuhan fungsional, RBAC, Excel, arsitektur, kemudian penerimaan. RBAC berlaku pada semua fitur dan mengalahkan permintaan filter atau nilai role/RW dari client.

## Dasar spesifikasi

- **Keputusan pengguna:** hasil klarifikasi pada sesi penyusunan PRD; dianggap tetap untuk v1.
- **Fakta kode lama:** ditemukan pada source repository, bukan klaim bahwa perilaku tersebut sudah diuji pada server produksi.
- **Default spesifikasi:** keputusan operasional kecil yang ditetapkan dokumen ini untuk membuat implementasi konsisten; dapat diubah melalui revisi PRD.
- **Verifikasi lingkungan:** hal yang memerlukan workbook operasional, akses server, SMTP, atau pengujian aplikasi yang berjalan.

Jika dokumen saling berbeda: RBAC mengikuti dokumen 03, format Excel mengikuti dokumen 04, dan kontrak HTTP mengikuti dokumen 05. Ketidaksesuaian harus diselesaikan sebelum implementasi terkait, bukan dipilih secara diam-diam.

## Keputusan pengguna yang telah ditetapkan

| Area | Keputusan |
| --- | --- |
| Produk | Branding PAAREDI dipertahankan; Nextgen adalah nama project |
| Landing | Beranda publik di / dan form masuk petugas di /login |
| Registrasi | Tidak ada registrasi publik |
| Akun awal pengguna | Dibuat admin dengan password sementara; wajib diganti saat login pertama |
| Data awal | Database baru kosong; tidak ada migrasi otomatis data/akun lama |
| Admin | Role lama KELURAHAN menjadi ADMIN pada aplikasi baru |
| USER | Akun tanpa penugasan wilayah; hanya profil, password, dan status akun |
| Operator | RW1 sampai RW12 dapat tambah, lihat, edit, hapus, impor, dan ekspor pada RW masing-masing |
| ADMIN | Akses data seluruh RW dan pengelolaan akun USER/operator |
| SUPERADMIN | Seluruh akses, termasuk pengelolaan admin dan backup/restore |
| Excel | Semua workbook lama didukung, termasuk backup/restore akun dengan hash password |
| Stack | Next.js, Rust, Redis, PostgreSQL, Docker |
| Desain | Silver Mist V3 sebagai acuan; impeccable dan antislop DURING |
| Deployment | GitHub Actions dari branch production; VPS dan Caddy saat ini |
| Dependensi | Pustaka API/database, Excel, password/SMTP, dan Playwright telah disetujui secara kategori |

## Pengguna dan pekerjaan utama

| Aktor | Kebutuhan |
| --- | --- |
| Pengunjung | Mengenali portal PAAREDI dan masuk dengan akun petugas |
| USER | Mengganti password, melihat profil, dan mengetahui bahwa akun menunggu penugasan |
| Petugas RW | Memelihara data wilayah sendiri dan menyerahkan laporan/Excel yang benar |
| ADMIN kelurahan | Memantau semua RW, memperbaiki data, dan mengatur akun petugas |
| SUPERADMIN | Mengelola kewenangan tingkat admin dan memulihkan data melalui backup |

## Cakupan v1

Seluruh kebutuhan ber-ID pada paket ini wajib dipenuhi sebelum rilis, kecuali secara eksplisit ditandai sebagai di luar cakupan atau verifikasi lingkungan. Urutan pembangunan bukan pengurangan cakupan.

| ID | Kebutuhan produk | Ukuran keberhasilan |
| --- | --- | --- |
| PRD-001 | Tersedia portal login, dashboard, form/CRUD, rekap, grafik, Excel, akun, dan backup/restore | Semua alur penerimaan terkait dapat diselesaikan dengan API dan database nyata |
| PRD-002 | Hak akses benar untuk setiap role, termasuk ADMIN dan SUPERADMIN | Seluruh pengujian akses positif/negatif lulus tanpa kebocoran lintas RW |
| PRD-003 | Workbook lama tetap dapat dipakai | Fixture format lama dan workbook operasional yang disepakati lolos pemeriksaan kompatibilitas |
| PRD-004 | UI mengikuti Silver Mist V3 dan kebutuhan operasional | Audit desain, keyboard, kontras, serta viewport wajib terpenuhi |
| PRD-005 | Deployment dapat diulang dari branch production | Image beridentitas commit, health check, bootstrap, dan rollback terverifikasi |

Di luar cakupan v1: registrasi publik, portal data penduduk publik, multi-kelurahan, aplikasi native, data kesehatan/stunting baru, notifikasi massal, kolaborasi realtime, dan analitik historis yang belum memiliki sumber data.

## Batas kompatibilitas

- Kompatibilitas Excel berarti sheet, kolom, urutan, enum, dan nilai data tetap dimengerti. File XLSX tidak harus identik secara biner.
- Kerentanan akses lama, mutasi melalui GET, dashboard acak, dan rekap kosong tidak dipertahankan.
- Database kosong adalah keputusan initial deployment. Fitur restore tetap tersedia untuk penggunaan yang sengaja dijalankan superadmin setelah aplikasi baru aktif.
- Backup Excel akun mempertahankan lima kolom lama; metadata baru aplikasi tidak ditambahkan ke workbook tersebut. Backup operasional database melindungi metadata lengkap.

## Hal yang belum diverifikasi

1. Belum ada contoh workbook operasional yang dilacak pada repository. Kontrak Excel saat ini bersumber dari kode pembuat/pembacanya.
2. Status server, domain, SSH, registry GHCR, dan SMTP belum diperiksa langsung.
3. Aplikasi baru belum dibuat atau diuji. Hasil validasi PRD tidak membuktikan kesiapan aplikasi.
4. Design System memiliki validasi preview HTML, tetapi dokumentasinya menyatakan build/runtime Next.js penuh belum diverifikasi pada lingkungan pembuatnya.

Tidak ada kredensial, data penduduk nyata, hash password nyata, atau OTP yang boleh dimasukkan ke PRD maupun fixture repository.

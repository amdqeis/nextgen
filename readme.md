# Brief Redesign Project: PAAREDI / Data Paaredi

Untuk menjalankan implementasi Rust dan Vue, lihat [panduan pengembangan dan rilis](docs/rebuild-development.md) dan [rencana rebuild](docs/rebuild-plan.md).

Dokumen ini merangkum desain, rancangan sistem, fitur, alur data, struktur kode, dan catatan redesign untuk aplikasi PAAREDI / Data Paaredi. Tujuannya agar dokumen ini bisa langsung dikirim ke GPT atau tim lain sebagai konteks awal untuk melakukan redesign project secara menyeluruh.

## 1. Ringkasan Sistem

PAAREDI / Data Paaredi adalah aplikasi web berbasis Flask untuk pengelolaan data anak dan rekap kependudukan tingkat wilayah. Aplikasi saat ini berfokus pada:

- Autentikasi pengguna.
- Manajemen data anak.
- Pembatasan akses berdasarkan role dan RW.
- Rekap data berdasarkan kelompok usia.
- Laporan data KB berdasarkan kelompok usia.
- Visualisasi grafik usia.
- Import data anak dari Excel.
- Export template Excel.
- Backup dan restore data anak serta user.
- User management oleh role tingkat admin.

Konteks domain aplikasi tampaknya berkaitan dengan pendataan anak/remaja, dokumen kependudukan, dan laporan wilayah untuk kelurahan/RW.

Nama/branding yang muncul di UI:

- `PAAREDI` pada navbar dan halaman home.
- `Data Paaredi` pada konfigurasi email sender.
- Domain deployment: `nextgen.cipamokolan.id`.

## 2. Stack Teknologi Saat Ini

Backend:

- Python.
- Flask.
- Flask-SQLAlchemy.
- SQLAlchemy.
- PostgreSQL.
- Flask-Login.
- Flask-Bcrypt.
- Flask-Session.
- Flask-Mail.
- Flask-WTF, meski penggunaan form class belum dominan.

Data processing dan export:

- pandas.
- openpyxl.
- xlsxwriter.
- matplotlib.
- python-dateutil.

Frontend:

- Jinja2 template.
- Bootstrap 5, tetapi beberapa modal masih memakai atribut Bootstrap 4 seperti `data-toggle` dan `data-target`.
- jQuery.
- DataTables, walaupun sebagian pagination/filtering sudah dikerjakan server-side manual.
- Chart.js.
- Font Awesome.
- Ionicons.
- CSS custom di `static/css/card.css`.

Deployment:

- Gunicorn.
- systemd service.
- Nginx reverse proxy.
- Certbot untuk SSL.
- Script deployment: `deploy-flask.sh`.

## 3. Struktur File Penting

```text
app.py                      Inisialisasi Flask app, SQLAlchemy, bcrypt, login manager, session, mail.
config.py                   Konfigurasi aplikasi, database, session, dan email.
model.py                    Model database, enum role, enum data kependudukan, decorator akses.
routes.py                   Semua route, handler fitur, import/export, rekap, backup, histogram.
create_all.py               Reset database, create schema, seed backup row dan user awal.
to_xl.py                    Helper format Excel.
wsgi.py                     Entry point WSGI.
deploy-flask.sh             Script deployment server.
requirements.txt            Dependensi Python.
template/                   Template Jinja2.
static/css/card.css         Styling halaman home/login.
static/js/script.js         Interaksi popup login/register dan mobile menu.
static/images/              Asset background/posyandu.
```

Template utama:

```text
template/home.html                  Landing/home + login/register popup.
template/base.html                  Layout dasar halaman internal.
template/data-anak.html             CRUD data anak, search, sort, pagination, import Excel.
template/kelompok-usia.html         Rekap usia anak/remaja.
template/data-kb.html               Laporan data KB berdasarkan kelompok usia.
template/user-management.html       Manajemen user dan role.
template/backup.html                Backup/restore data.
template/forgot-password.html       Form lupa password.
template/forgot-password-otp.html   Verifikasi OTP reset password.
template/verify-email.html          Verifikasi email saat registrasi.
template/dashboard.html             Dashboard eksperimen histogram random.
template/cek-histogram.html         Viewer histogram.
template/backup.html                UI backup/restore.
```

## 4. Arsitektur Saat Ini

Aplikasi masih berbentuk monolit Flask sederhana.

Alur inisialisasi:

1. `app.py` membuat objek `Flask`.
2. Konfigurasi diambil dari `Config`.
3. Extension diinisialisasi: `SQLAlchemy`, `Bcrypt`, `Mail`, `Flask-Session`, `LoginManager`.
4. `routes.py` di-import langsung ke `app.py`.
5. Semua route berada dalam satu file besar `routes.py`.

Lapisan sistem saat ini:

- Presentation layer: Jinja2 template + Bootstrap + CSS custom.
- Application layer: fungsi route di `routes.py`.
- Domain/data layer: model SQLAlchemy di `model.py`.
- Database: PostgreSQL.
- File exchange layer: Excel import/export in-memory.
- Auth/session layer: Flask-Login + Flask-Session filesystem.
- Email layer: Flask-Mail untuk OTP.

Catatan desain:

- Belum ada blueprint Flask.
- Belum ada service layer terpisah.
- Belum ada repository/data access abstraction.
- Belum ada API JSON formal.
- Validasi input sebagian besar langsung di route.
- Beberapa operasi destruktif seperti restore langsung menghapus semua row sebelum memasukkan data baru.

## 5. Model Data Saat Ini

### 5.1 User

Tabel: `user`

Field:

- `uid`: integer primary key.
- `username`: varchar(20), unique.
- `email`: string(50), unique.
- `password`: string, hash bcrypt.
- `role`: enum `Role`, default `USER`.

Fungsi:

- Autentikasi login.
- Penentuan akses halaman.
- Penentuan cakupan data berdasarkan role/RW.

### 5.2 Child

Tabel: `child`

Field:

- `id`: integer primary key.
- `name`: nama anak.
- `nik`: NIK anak.
- `gender`: enum `Gender`.
- `date_of_birth`: tanggal lahir.
- `parrent`: nama orang tua. Catatan: typo dari `parent`.
- `address`: alamat.
- `rt`: nomor RT.
- `rw`: nomor RW.
- `akte`: enum status dokumen akta kelahiran.
- `kia`: enum status dokumen KIA.
- `ktp`: enum status dokumen KTP.

Fungsi:

- Entitas utama pendataan anak.
- Dipakai untuk tabel data anak, rekap usia, data KB, histogram, backup/restore, dan import Excel.

### 5.3 Backup

Tabel: `backup`

Field:

- `id`: integer primary key.
- `child_date`: tanggal backup terakhir data anak.
- `user_date`: tanggal backup terakhir data user.

Fungsi:

- Menyimpan metadata kapan backup terakhir dibuat.

### 5.4 AuditLog

Tabel: `audit_log` secara default SQLAlchemy.

Field:

- `id`.
- `table_name`.
- `operation`.
- `old_data`.
- `new_data`.
- `changed_at`.

Fungsi:

- Disiapkan untuk audit perubahan data, tetapi event listener masih dikomentari sehingga belum aktif.

## 6. Enum dan Role

### 6.1 Role

Role tersedia:

- `USER`
- `KELURAHAN`
- `SUPERADMIN`
- `RW1` sampai `RW12`

Makna akses:

- `SUPERADMIN`: akses tertinggi, termasuk backup/restore dan user management.
- `KELURAHAN`: akses admin wilayah, dapat melihat semua RW dan mengelola sebagian user.
- `RW1` sampai `RW12`: akses lokal per RW, data difilter berdasarkan nomor RW.
- `USER`: akses umum, pada fungsi `local_access()` dikembalikan sebagai `-1`, sehingga perlu ditinjau ulang karena dapat menyebabkan filter RW `-1`.

### 6.2 Gender

- `L`: Laki-laki.
- `P`: Perempuan.

### 6.3 DataKependudukan

- `YES`: ditampilkan sebagai `YA`.
- `NO`: ditampilkan sebagai `TIDAK`.

Digunakan untuk status dokumen:

- Akta kelahiran.
- KIA.
- KTP.

## 7. Fitur dan Alur Pengguna

### 7.1 Home, Login, Register

Route:

- `GET /`
- `GET /home`
- `POST /login`
- `POST /register`
- `GET /logout`

Desain saat ini:

- Halaman home menggunakan background gambar posyandu.
- Navbar fixed dengan brand `PAAREDI`.
- Login/register muncul sebagai popup card dengan efek blur.
- Menu responsif memakai dropdown custom.

Catatan:

- Route `/register` saat ini langsung `return 'None'`, sehingga logic registrasi di bawahnya tidak berjalan.
- OTP email untuk registrasi sebenarnya sudah disiapkan, tetapi tidak aktif karena return awal tersebut.

### 7.2 Verifikasi Email

Route:

- `GET/POST /verify-email`

Alur yang dirancang:

1. User register.
2. Data sementara disimpan di session.
3. OTP dikirim via email.
4. User memasukkan OTP.
5. Akun dibuat jika OTP benar.
6. User otomatis login.

Status:

- Logic tersedia, tetapi terhalang oleh `return 'None'` di `/register`.

### 7.3 Forgot Password

Route:

- `GET/POST /forgot-password/`
- `POST /forgot-password/otp`
- `POST /forgot-password/verification`

Alur:

1. User memasukkan email.
2. Sistem mencari akun berdasarkan email.
3. OTP dikirim ke email.
4. User memasukkan OTP dan password baru.
5. Password di-hash dengan bcrypt.
6. User otomatis login.

### 7.4 Session Timeout

Fungsi:

- `before_request()`

Perilaku:

- Session dibuat permanent.
- `last_activity` disimpan di session.
- Jika idle lebih dari `PERMANENT_SESSION_LIFETIME` atau 30 menit, session dihapus dan user logout.

Catatan:

- Redirect timeout menuju `/login`, tetapi route GET `/login` tidak tersedia; login hanya `POST /login`.

### 7.5 Data Anak

Route:

- `GET /data-anak`
- `POST /data-anak/add`
- `GET /template-data-anak`
- `POST /export-data-anak`
- `GET /delete/anak/<id>`
- `POST /edit/anak/<id>`
- `GET /detail/anak/<id>`

Fitur:

- Menampilkan daftar anak.
- Search global pada semua kolom `Child`.
- Sorting berdasarkan orang tua, anak, gender, tanggal lahir, RT, RW.
- Pagination manual menggunakan query parameter `page` dan `limit`.
- Tambah data anak melalui modal.
- Edit data anak melalui modal.
- Hapus data anak.
- Detail data anak melalui modal.
- Import data anak dari Excel.
- Download template Excel.
- Hitung umur per row untuk modal detail.

Field input data anak:

- Nama.
- NIK.
- Nama orang tua.
- Jenis kelamin.
- Tanggal lahir.
- Alamat.
- RT.
- RW.
- Akta.
- KIA.
- KTP.

Kontrol akses:

- Semua route data anak memakai `login_required`.
- Data difilter berdasarkan `local_access()`.
- Admin/kelurahan/superadmin bisa melihat lebih luas.
- Role RW hanya melihat data RW masing-masing.

Catatan:

- Hapus data memakai GET, sebaiknya diganti POST/DELETE dengan CSRF protection.
- Import Excel rawan error karena validasi format minim.
- Duplikasi data tidak dicegah saat import.
- Ada inkonsistensi role di template: beberapa bagian mengecek `ADMIN`, sedangkan enum tidak punya `ADMIN`.

### 7.6 Rekap Kelompok Usia

Route:

- `GET/POST /kelompok-usia`

Kelompok usia:

- 0-2 tahun.
- 3-6 tahun.
- 7-10 tahun.
- 11-18 tahun.
- 19-24 tahun.

Fitur:

- Memilih tanggal pembanding untuk menghitung usia.
- Admin dapat memfilter per RW.
- Menampilkan tabel jumlah laki-laki/perempuan per kelompok usia.
- Menampilkan daftar anak per kelompok usia melalui modal.
- Menampilkan chart bar dengan Chart.js.

Catatan:

- Ada query usia yang menggunakan `func.age(date, Child.date_of_birth)` tetapi filter interval memakai bentuk berbeda pada beberapa bagian.
- Perlu verifikasi akurasi perhitungan usia di PostgreSQL.

### 7.7 Data KB

Route:

- `GET/POST /data-kb`

Kelompok usia:

- 0-4 tahun.
- 5-9 tahun.
- 10-14 tahun.
- 15-19 tahun.
- 20-24 tahun.

Fitur mirip `kelompok-usia`:

- Filter tanggal.
- Filter RW untuk admin.
- Tabel jumlah laki-laki/perempuan.
- Modal daftar anak.
- Chart.js bar chart.

Catatan:

- Template hampir duplikat dengan `kelompok-usia.html`.
- Bisa disatukan menjadi komponen/template reusable dengan konfigurasi interval.

### 7.8 Recap Excel

Route:

- `POST /recap-excel`

Fungsi:

- Membuat file Excel rekap berdasarkan tanggal terpilih.

Status:

- Implementasi saat ini baru membuat header dan belum mengisi data rekap.

### 7.9 User Management

Route:

- `GET/POST /user-management`
- `POST /user-management/delete/<uid>`
- `POST /user-management/edit/<uid>`

Fitur:

- Menampilkan daftar user.
- Search user.
- Mengubah role user.
- Menghapus user.

Kontrol akses:

- Halaman utama memakai `@admin_required`, yaitu `KELURAHAN` dan `SUPERADMIN`.
- Jika bukan `SUPERADMIN`, pilihan role `SUPERADMIN` disembunyikan dan user superadmin tidak ditampilkan.

Catatan:

- Route edit/delete user tidak memakai decorator akses langsung, sehingga perlu diperkuat.
- Perubahan role langsung disimpan dari string form ke enum.
- Perlu mencegah admin menghapus dirinya sendiri atau menghapus superadmin terakhir.

### 7.10 Backup dan Restore

Route:

- `GET/POST /backup`
- `POST /backup/child`
- `POST /backup/user`
- `POST /restore/child`
- `POST /restore/user`

Fitur:

- Backup data anak ke Excel.
- Backup data user ke Excel.
- Restore data anak dari Excel backup.
- Restore data user dari Excel backup.
- Menampilkan tanggal backup terakhir.

Kontrol akses:

- Halaman `/backup` memakai `@super_admin_requred`.

Catatan penting:

- Route backup/restore detail belum diberi decorator superadmin langsung.
- Restore menghapus semua data lalu insert ulang.
- Restore perlu transaksi database atomik: jika gagal di tengah, data lama tidak boleh hilang.
- Backup user saat ini menyertakan password hash. Untuk keamanan, perlu evaluasi apakah user restore memang harus menyertakan hash.
- Nama sheet backup user memakai `Child`, kemungkinan copy-paste bug.

### 7.11 Histogram

Route:

- `GET /histogram.png`
- `GET /histogram`

Fitur:

- Membuat histogram distribusi umur anak menggunakan matplotlib.
- Gambar dikirim sebagai PNG response.

Catatan:

- Route `/histogram.png` memakai `login_required`.
- Route `/histogram` tidak memakai `login_required`.

### 7.12 Dashboard Eksperimen

Route:

- `GET /dashboard`

Fitur:

- Menghasilkan data random.
- Membuat histogram data random untuk template dashboard.

Status:

- Tampak sebagai halaman eksperimen/demo, belum terintegrasi ke data domain utama.

## 8. Desain UI Saat Ini

### 8.1 Halaman Home

Ciri visual:

- Background image posyandu.
- Header fixed warna darkslateblue.
- Brand `PAAREDI`.
- Link navbar putih dengan hover orange.
- Login/register popup card transparan dengan blur.
- Icon Ionicons.
- Dropdown menu mobile custom.

Kesan:

- Lebih seperti landing page sederhana dengan fokus login.
- Visual hero kuat karena memakai background gambar.

Masalah:

- Register terlihat tersedia, tetapi backend register dimatikan.
- Beberapa teks masih bahasa Inggris.
- Font family tertulis `Robotop`, kemungkinan typo dari `Roboto`.
- Responsiveness menu custom perlu diuji.

### 8.2 Halaman Internal

Ciri visual:

- Layout memakai `base.html`.
- Navbar Bootstrap fixed dark.
- Tabel Bootstrap striped/hover.
- Banyak aksi menggunakan modal Bootstrap.
- Warna tiap halaman belum konsisten:
  - `data-anak`: jumbotron biru muda.
  - `kelompok-usia` dan `data-kb`: background peach.
  - `user-management` dan `backup`: background aliceblue.

Masalah:

- Campuran Bootstrap 4 dan Bootstrap 5 dapat menyebabkan modal/navbar tidak stabil.
- Ada nested script jQuery/Bootstrap dari versi berbeda.
- Desain belum punya sistem komponen, token warna, spacing, dan hierarchy yang konsisten.
- Banyak inline style di template.
- Card radius dan shadow tidak konsisten.
- Footer social media muncul di beberapa halaman tetapi belum jelas fungsinya.

## 9. Alur Data Penting

### 9.1 Login

```text
User submit username/password
-> /login
-> cari User by username
-> bcrypt.check_password_hash
-> login_user(user)
-> simpan role dan username di session
-> redirect /home
```

### 9.2 Tambah Data Anak Manual

```text
User login
-> buka /data-anak
-> klik Tambah Data Anak
-> submit form modal
-> /data-anak/add
-> buat Child
-> db.session.add
-> db.session.commit
-> redirect /data-anak
```

### 9.3 Import Data Anak dari Excel

```text
User upload file Excel
-> pandas.read_excel
-> ambil kolom B sampai I
-> rename kolom menjadi parrent, name, nik, gender, dob, address, rt, rw
-> format dob ke YYYY-MM-DD
-> NIK dikonversi agar tidak berbentuk scientific notation
-> insert setiap row ke Child
-> commit
```

### 9.4 Rekap Usia

```text
User memilih tanggal dan optional RW
-> sistem menentukan access berdasarkan role
-> query Child dengan date_of_birth <= selected_date
-> hitung umur dengan fungsi PostgreSQL age()
-> kelompokkan berdasarkan interval
-> hitung jumlah gender P dan L
-> kirim group_count, total_sum, dan daftar nama ke template
-> render tabel dan chart
```

### 9.5 Backup Data

```text
Superadmin buka /backup
-> klik Backup Child/User
-> query semua data
-> convert ke pandas DataFrame
-> tulis ke Excel in-memory
-> update timestamp backup
-> return file download
```

### 9.6 Restore Data

```text
Superadmin upload file backup
-> pandas.read_excel
-> delete semua row tabel target
-> insert ulang setiap row dari Excel
-> reset sequence PostgreSQL
-> commit
-> redirect /backup
```

## 10. Keamanan dan Risiko Teknis

Catatan sangat penting sebelum redesign atau deployment ulang:

- `config.py` saat ini menyimpan credential database, SMTP password, dan secret key secara hardcoded. Jangan bagikan nilai rahasia asli ke pihak lain. Rotasi semua secret jika pernah masuk Git.
- Gunakan environment variable atau secret manager untuk semua konfigurasi sensitif.
- `SECRET_KEY` masih placeholder.
- Route hapus data anak memakai GET.
- Route backup/restore detail belum diberi decorator akses langsung.
- User management edit/delete belum diberi decorator akses langsung.
- CSRF protection belum terlihat diterapkan pada semua form mutasi.
- Validasi input masih minim.
- Upload Excel belum membatasi tipe file, ukuran file, dan struktur kolom secara kuat.
- Restore belum memakai transaksi atomik yang aman.
- Error SQLAlchemy dikembalikan langsung ke user, berpotensi membuka detail internal database.
- Session timeout redirect ke `/login`, padahal route GET `/login` tidak ada.
- Registrasi tidak aktif karena route `/register` langsung return `None`.
- Reset password OTP disimpan di session dan tidak terlihat punya expiry khusus selain session lifetime.
- Tidak ada rate limit untuk login, forgot password, dan OTP.
- Tidak ada audit log aktif meski model sudah disiapkan.
- Belum ada test suite formal.

## 11. Masalah Kode dan Maintainability

Masalah utama:

- `routes.py` terlalu besar dan memuat semua fitur.
- Business logic, query, validasi, dan rendering bercampur.
- Template `kelompok-usia.html` dan `data-kb.html` sangat mirip.
- Banyak inline style dan script langsung di template.
- Penamaan belum konsisten:
  - `parrent` sebaiknya `parent_name`.
  - `super_admin_requred` typo.
  - `fotgot_password` typo.
  - `forgot_password_veification_otp` typo.
- Ada fungsi/route eksperimen seperti `/test`, `/gethash`, dan `/dashboard`.
- Penggunaan global SQLAlchemy `SESSION` manual selain `db.session` berpotensi membuat lifecycle session membingungkan.
- `requirements.txt` tampak tersimpan dalam encoding yang tidak standar/berisi karakter null, perlu dinormalisasi ke UTF-8.
- `create_all.py` melakukan `db.drop_all()`, sangat berbahaya jika dijalankan di production.

## 12. Target Redesign yang Disarankan

### 12.1 Tujuan Redesign

Redesign sebaiknya tidak hanya mempercantik tampilan, tetapi juga merapikan arsitektur, keamanan, validasi data, dan alur kerja pengguna.

Target utama:

- UI lebih konsisten, modern, dan mudah dipakai operator kelurahan/RW.
- Struktur backend modular dan mudah dirawat.
- Akses role aman dan eksplisit.
- Import/export Excel lebih robust.
- Backup/restore aman secara transaksi.
- Konfigurasi tidak menyimpan secret di source code.
- Siap dikembangkan menjadi API/backend modern bila diperlukan.

### 12.2 Rekomendasi Arsitektur Backend

Pilihan konservatif jika tetap Flask:

```text
app/
  __init__.py
  config.py
  extensions.py
  models/
    user.py
    child.py
    backup.py
    audit_log.py
  blueprints/
    auth/
      routes.py
      forms.py
      services.py
    children/
      routes.py
      forms.py
      services.py
      excel.py
    reports/
      routes.py
      services.py
    admin/
      routes.py
      services.py
    backup/
      routes.py
      services.py
  templates/
  static/
  utils/
    security.py
    dates.py
    pagination.py
migrations/
tests/
```

Prinsip:

- Pecah fitur ke blueprint.
- Simpan extension Flask di `extensions.py`.
- Gunakan Flask-Migrate/Alembic untuk migrasi database.
- Gunakan form validation, misalnya Flask-WTF atau WTForms.
- Pindahkan logic Excel ke service khusus.
- Pindahkan logic rekap usia ke service khusus.
- Gunakan decorator permission yang konsisten.
- Gunakan `db.session` tunggal, hindari global SQLAlchemy session manual.

### 12.3 Alternatif Arsitektur Modern

Jika ingin redesign besar:

- Backend: FastAPI atau Flask API modular.
- Frontend: React/Next.js atau Vue.
- Database: PostgreSQL tetap.
- Auth: session server-side atau JWT dengan refresh token, tergantung kebutuhan.
- UI: dashboard admin responsive.
- Export/import tetap via endpoint backend.

Namun untuk aplikasi operasional kelurahan/RW, pendekatan Flask modular + Bootstrap/Tailwind yang rapi sudah cukup baik dan lebih murah risikonya.

## 13. Rekomendasi Desain UI/UX Baru

### 13.1 Prinsip UI

- Fokus pada workflow operator, bukan landing page marketing.
- Tabel harus mudah discan dan digunakan berulang.
- Gunakan bahasa Indonesia konsisten.
- Gunakan status dan feedback jelas untuk aksi berisiko.
- Pisahkan aksi aman dan destruktif secara visual.
- Kurangi modal besar jika form terlalu panjang; gunakan halaman form khusus atau drawer.
- Buat desain responsive untuk laptop kecil dan mobile.

### 13.2 Struktur Navigasi Baru

Navigasi yang disarankan:

- Dashboard.
- Data Anak.
- Rekap Usia.
- Laporan KB.
- Import/Export.
- User Management.
- Backup & Restore.
- Pengaturan.

Tampilkan menu berdasarkan role:

- RW: Dashboard terbatas, Data Anak RW sendiri, Rekap RW sendiri.
- Kelurahan: Semua Data Anak, Rekap semua/per RW, User RW, Import/Export.
- Superadmin: Semua fitur, Backup/Restore, pengaturan sistem.

### 13.3 Dashboard Baru

Dashboard sebaiknya menampilkan:

- Total anak terdata.
- Total anak per gender.
- Total per RW.
- Distribusi usia.
- Kelengkapan dokumen: Akta, KIA, KTP.
- Data baru terakhir.
- Shortcut: tambah data, import Excel, lihat rekap.

### 13.4 Data Anak Baru

Rekomendasi UI:

- Tabel server-side dengan search, filter, sort, dan pagination jelas.
- Filter cepat:
  - RW.
  - RT.
  - Gender.
  - Kelompok usia.
  - Status Akta/KIA/KTP.
- Bulk import dengan preview sebelum commit.
- Deteksi kemungkinan duplikasi berdasarkan NIK/nama/tanggal lahir.
- Form tambah/edit dengan validasi langsung.
- Detail anak sebagai halaman/drawer, bukan modal terlalu panjang.

### 13.5 Rekap dan Laporan

Rekomendasi:

- Satu engine laporan reusable dengan parameter interval usia.
- Tab:
  - Rekap Anak & Remaja.
  - Laporan KB.
  - Kelengkapan Dokumen.
  - Per RW/RT.
- Chart bar dan tabel harus sinkron.
- Sediakan export Excel/PDF untuk laporan yang benar-benar terisi data.

### 13.6 Backup dan Restore

Rekomendasi:

- Pisahkan backup dan restore menjadi flow wizard.
- Restore harus punya preview:
  - jumlah row yang akan dihapus.
  - jumlah row yang akan diinsert.
  - validasi kolom.
  - daftar error.
- Restore harus transactional.
- Tambahkan konfirmasi eksplisit untuk aksi destruktif.
- Simpan log backup/restore.

## 14. Rekomendasi Skema Database Baru

Minimal redesign:

```text
users
  id
  username
  email
  password_hash
  role
  rw_number nullable
  is_active
  created_at
  updated_at

children
  id
  nik unique nullable/optional sesuai kebijakan
  name
  gender
  birth_date
  parent_name
  address
  rt
  rw
  has_birth_certificate
  has_kia
  has_ktp
  created_by
  updated_by
  created_at
  updated_at

backup_logs
  id
  backup_type
  file_name
  row_count
  created_by
  created_at

restore_logs
  id
  restore_type
  file_name
  row_count
  status
  error_message
  created_by
  created_at

audit_logs
  id
  actor_id
  table_name
  record_id
  operation
  old_data
  new_data
  created_at
```

Perubahan penting:

- Ganti `parrent` menjadi `parent_name`.
- Pisahkan role RW dari enum role: gunakan `role = RW` dan `rw_number = 1..12`, atau gunakan role `OPERATOR_RW`.
- Simpan boolean dokumen sebagai boolean, bukan enum string, kecuali memang butuh status lebih dari ya/tidak.
- Tambahkan timestamp dan actor tracking.
- Tambahkan soft delete jika data historis penting.

## 15. Rekomendasi Permission Matrix

```text
Fitur                         RW Operator   Kelurahan   Superadmin
Dashboard                     Own RW        All/RW      All/RW
Lihat Data Anak               Own RW        All/RW      All/RW
Tambah Data Anak              Own RW        All/RW      All/RW
Edit Data Anak                Own RW        All/RW      All/RW
Hapus Data Anak               Optional      Yes         Yes
Import Excel                  Own RW        Yes         Yes
Export Excel                  Own RW        Yes         Yes
Rekap Usia                    Own RW        All/RW      All/RW
Data KB                       Own RW        All/RW      All/RW
User Management               No            Limited     Full
Backup                        No            No          Yes
Restore                       No            No          Yes
System Config                 No            No          Yes
```

## 16. Non-Functional Requirements

Redesign harus memperhatikan:

- Security:
  - environment variable untuk secret.
  - CSRF protection.
  - rate limit login/OTP.
  - permission check per route mutasi.
  - validasi upload file.
- Reliability:
  - transaction untuk import/restore.
  - rollback jika error.
  - error page user-friendly.
- Performance:
  - server-side pagination dan filtering.
  - index database untuk `rw`, `rt`, `name`, `nik`, `date_of_birth`.
- Maintainability:
  - blueprint/service modular.
  - test unit untuk service rekap usia.
  - test integration untuk role access.
- Usability:
  - bahasa Indonesia konsisten.
  - validasi form jelas.
  - loading/empty/error state.
- Auditability:
  - catat siapa mengubah data penting.
  - backup/restore log.

## 17. Endpoint yang Perlu Dirapikan

Endpoint saat ini dan rekomendasi:

```text
GET  /home                     tetap, atau jadikan / dashboard jika logged in
POST /login                    tetap
POST /register                 aktifkan atau hapus dari UI
GET  /logout                   boleh, tapi POST lebih aman

GET  /data-anak                rename opsional ke /children
POST /data-anak/add            POST /children
POST /edit/anak/<id>           POST/PATCH /children/<id>
GET  /delete/anak/<id>         wajib ubah ke POST/DELETE
POST /export-data-anak         rename ke /children/import
GET  /template-data-anak       rename ke /children/import-template

GET/POST /kelompok-usia        /reports/age-groups
GET/POST /data-kb              /reports/kb
POST /recap-excel              /reports/age-groups/export

GET/POST /user-management      /admin/users
POST /user-management/edit/id  /admin/users/<id>/role
POST /user-management/delete   /admin/users/<id>/delete

GET/POST /backup               /admin/backups
POST /backup/child             /admin/backups/children
POST /restore/child            /admin/restores/children
```

## 18. Prioritas Redesign Bertahap

### Tahap 1: Keamanan dan Stabilitas

- Pindahkan secret ke `.env`.
- Rotasi credential yang pernah hardcoded.
- Perbaiki route register atau hapus UI register.
- Tambahkan decorator akses di semua route mutasi admin/backup.
- Ubah delete GET menjadi POST.
- Tambahkan CSRF protection.
- Perbaiki timeout redirect.
- Normalisasi `requirements.txt`.

### Tahap 2: Refactor Struktur

- Pecah `routes.py` menjadi blueprint.
- Buat service untuk child, report, excel, user, backup.
- Gunakan Flask-Migrate.
- Hapus route debug/eksperimen dari production.
- Rapikan penamaan model dan field.

### Tahap 3: Redesign UI

- Buat layout internal yang konsisten.
- Buat dashboard operasional.
- Rapikan Data Anak dengan filter dan pagination yang jelas.
- Satukan desain laporan usia dan KB.
- Buat import Excel dengan preview.

### Tahap 4: Audit, Test, dan Deployment

- Tambahkan audit log aktif.
- Tambahkan test permission.
- Tambahkan test import/export.
- Tambahkan test report age group.
- Rapikan deployment dan dokumentasi runbook.

## 19. Prompt untuk GPT Redesign

Gunakan prompt berikut jika ingin meminta GPT merancang ulang project ini:

```text
Saya memiliki aplikasi Flask bernama PAAREDI / Data Paaredi untuk pengelolaan data anak, rekap usia, laporan KB, user management, import/export Excel, serta backup/restore data untuk konteks kelurahan/RW.

Tolong redesign aplikasi ini secara menyeluruh berdasarkan dokumen README berikut. Fokus pada:

1. Arsitektur backend Flask yang modular, aman, dan mudah dirawat.
2. Desain database PostgreSQL yang lebih bersih.
3. Permission matrix untuk SUPERADMIN, KELURAHAN, dan operator RW.
4. UI/UX dashboard operasional yang konsisten dan mudah dipakai.
5. Flow Data Anak, Rekap Usia, Data KB, Import Excel, Backup/Restore, dan User Management.
6. Validasi form, keamanan upload Excel, CSRF, rate limit, dan audit log.
7. Rencana migrasi bertahap dari kode lama ke struktur baru.

Berikan:

- Arsitektur folder baru.
- Skema database usulan.
- Daftar route/API.
- Desain halaman dan komponen UI.
- Prioritas implementasi.
- Risiko yang harus diperhatikan.
- Contoh potongan kode inti jika relevan.
```

## 20. Definisi Hasil Redesign yang Diharapkan

Hasil akhir redesign sebaiknya berupa:

- Aplikasi web operasional, bukan sekadar landing page.
- Dashboard pertama setelah login.
- Tabel Data Anak yang kuat dengan filter dan validasi.
- Laporan usia dan KB yang bisa diekspor.
- Role access yang jelas dan sulit ditembus.
- Import Excel yang aman dan memberi preview.
- Backup/restore yang transactional.
- Kode backend modular.
- Konfigurasi aman via environment variable.
- Dokumentasi setup, deployment, dan recovery.


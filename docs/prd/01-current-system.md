# 01. Sistem PAAREDI saat ini

[Kembali ke indeks](README.md)

## Dasar pemeriksaan

Pemeriksaan dilakukan terhadap source repository pada 2026-11-12. Uraian berikut merupakan analisis statis. Tidak ada login ke produksi, eksekusi reset/restore, akses database, atau pengujian runtime aplikasi lama.

| Sumber | Peran |
| --- | --- |
| [app.py](../../app.py) | Inisialisasi Flask, SQLAlchemy, bcrypt, session, mail, dan login manager |
| [model.py](../../model.py) | Model, enum, serta decorator admin/superadmin |
| [routes.py](../../routes.py) | Handler autentikasi, CRUD, laporan, Excel, akun, dan backup/restore |
| [to_xl.py](../../to_xl.py) | Format header/border workbook; helper header tambahan tidak dipanggil route yang diperiksa |
| [template](../../template) | Halaman Jinja2 dan form yang digunakan aplikasi |
| [readme.md](../../readme.md) | Ringkasan sistem dan rekomendasi redesign lama; rekomendasi bukan implementasi |
| [docker-compose.yml](../../docker-compose.yml), [Dockerfile](../../Dockerfile), [Caddyfile](../../Caddyfile) | Definisi container Flask dan reverse proxy yang tersedia |

## Struktur dan alur data

```text
Browser
  -> Caddy (konfigurasi repository)
  -> Gunicorn / Flask
  -> routes.py
      -> model.py / SQLAlchemy -> PostgreSQL
      -> filesystem session
      -> Flask-Mail / SMTP
      -> pandas / openpyxl / xlsxwriter -> XLSX
      -> matplotlib -> histogram PNG
  -> Jinja2 / Bootstrap / JavaScript -> Browser
```

app.py mengimpor routes.py setelah extension diinisialisasi. Handler, query, validasi, dan penyusunan respons sebagian besar berada dalam satu file. Belum ada kontrak API JSON terpisah untuk frontend.

readme.md juga menyebut deployment systemd/Nginx. Repository sekarang menyediakan Docker Compose dan Caddy; keadaan runtime VPS tidak dapat disimpulkan hanya dari kedua sumber itu.

## Model data lama

| Entitas | Field utama | Catatan |
| --- | --- | --- |
| User | uid, username, email, password, role | Password berupa hash bcrypt; username/email unik |
| Child | id, name, nik, gender, date_of_birth, parrent, address, rt, rw, akte, kia, ktp | NIK bukan angka pada model; nama field parrent salah eja tetapi menjadi kontrak backup |
| Backup | id, child_date, user_date | Menyimpan tanggal backup terakhir, bukan isi backup |
| AuditLog | id, table_name, operation, old_data, new_data, changed_at | Listener perubahan pada routes.py masih dikomentari |

Role pada model: USER, KELURAHAN, SUPERADMIN, RW1, RW2, RW3, RW4, RW5, RW6, RW7, RW8, RW9, RW10, RW11, RW12.

Gender menggunakan nama enum L/P. Status dokumen menggunakan nama enum YES/NO dengan nilai tampilan YA/TIDAK.

## Inventaris route dan tujuan pengganti

| Route lama | Perilaku yang terlihat | Tujuan rebuild |
| --- | --- | --- |
| /, /home | Redirect dan landing dengan popup login/register | Portal login ringkas pada /; alias /home tetap menuju portal |
| /login | Login POST dengan username/password | API autentikasi dan form login terintegrasi |
| /register, /verify-email | Register langsung mengembalikan string None; kode registrasi setelahnya tidak tercapai | Tidak menyediakan registrasi publik atau verifikasi registrasi |
| /logout | Logout GET | Logout POST berproteksi CSRF |
| /forgot-password/, /forgot-password/otp, /forgot-password/verification | Kirim OTP melalui email dan ganti password | Alur reset password dengan OTP sekali pakai dan pembatasan percobaan |
| /data-anak | Daftar, search, sort, pagination, filter RW dari role | Daftar server-side dengan scope backend yang konsisten |
| /data-anak/add, /edit/anak/&lt;id&gt; | Tambah dan edit data | Form dan API CRUD tervalidasi |
| /delete/anak/&lt;id&gt; | Menghapus melalui GET | DELETE API setelah konfirmasi pengguna |
| /detail/anak/&lt;id&gt; | Memanggil detail-anak.html | Halaman detail yang benar-benar tersedia dan terproteksi scope |
| /template-data-anak | Mengunduh template sembilan kolom | Template XLSX dengan kontrak yang sama |
| /export-data-anak | Membaca upload dan menambah data anak, meskipun namanya export | Impor dipisahkan dari ekspor pada UI/API |
| /kelompok-usia, /data-kb | Rekap usia, gender, daftar nama, filter tanggal/RW | Laporan dengan perhitungan tanggal acuan yang konsisten |
| /recap-excel | Menghasilkan tanggal dan header kelompok usia | Ekspor dengan header kompatibel serta nilai rekap nyata |
| /user-management | Daftar akun dan pilihan role | Manajemen akun berdasarkan hierarki baru |
| /user-management/delete/&lt;uid&gt;, /user-management/edit/&lt;uid&gt; | Mutasi akun | API dengan pemeriksaan aktor, target, dan role hasil |
| /backup | Halaman backup/restore | Halaman khusus SUPERADMIN |
| /backup/child, /backup/user | Menghasilkan workbook dan memperbarui tanggal backup | Backup format lama dengan otorisasi pada endpoint |
| /restore/child, /restore/user | Menghapus isi tabel lalu memasukkan workbook dan mengatur sequence | Preview, konfirmasi, snapshot, transaksi atomik, dan audit |
| /histogram.png, /histogram | Grafik PNG dari tanggal lahir dan halaman viewer | Grafik interaktif dengan tabel alternatif |
| /dashboard | Histogram dari angka acak | Dashboard dari PostgreSQL sesuai role |
| /test, /gethash | Endpoint eksperimen | Tidak menjadi endpoint produksi baru |

## Flow pengguna lama

### Autentikasi

1. Pengguna membuka /home dan mengisi popup login.
2. Server mencari username dan memverifikasi bcrypt.
3. Flask-Login menandai akun login; session menyimpan role dan username.
4. Pengguna kembali ke /home dan memilih menu sesuai kondisi template.
5. Konfigurasi session memakai filesystem dengan lifetime tidak aktif 30 menit.

Reset password menyimpan email/OTP dalam session, mengirim email, memeriksa OTP dan konfirmasi password, lalu mengganti hash. Tidak terlihat kebijakan TTL OTP, jumlah percobaan, atau rate limit eksplisit pada handler yang diperiksa.

### Pendataan dan impor

1. Pengguna membuka daftar anak; local_access menentukan cakupan query daftar.
2. Tambah/edit menerima field dari request dan langsung menyimpan melalui SQLAlchemy.
3. Impor membaca worksheet pertama, membuang kolom No, memetakan delapan kolom sisanya, lalu menambah semua baris.
4. Pada impor operator, nilai RW diganti dengan RW dari role. Impor berulang menambah duplikasi; template UI lama memperingatkan hal ini.
5. Akta/KIA/KTP tidak ada pada template sembilan kolom dan menggunakan default NO ketika impor.

### Laporan dan grafik

1. Pengguna memilih tanggal acuan dan, untuk role global, RW.
2. Query menyusun lima interval usia dan jumlah perempuan/laki-laki.
3. Daftar nama tiap interval tersedia pada template.
4. Histogram menghitung usia berdasarkan tanggal lahir dan tanggal acuan.
5. Ekspor rekap saat ini menulis header tanpa baris angka.

### Akun dan pemulihan

Halaman akun mengizinkan KELURAHAN/SUPERADMIN. KELURAHAN tidak melihat SUPERADMIN pada daftar/pilihan role, tetapi masih dapat melihat KELURAHAN lain. Backup halaman dibatasi SUPERADMIN. Endpoint pembuat workbook dan restore belum menunjukkan decorator akses yang sama dengan halaman.

## Kondisi yang perlu diperbaiki

| ID | Bukti statis | Kebutuhan rebuild |
| --- | --- | --- |
| OBS-001 | local_access memfilter daftar, tetapi tambah/edit/hapus/detail belum memeriksa kepemilikan RW pada handler | Scope berlaku pada setiap pembacaan dan mutasi, termasuk ID langsung |
| OBS-002 | USER menghasilkan scope RW -1, bukan kebijakan akses eksplisit | USER mendapat halaman status dan ditolak dari data penduduk |
| OBS-003 | selected_rw pada laporan dapat menggantikan scope dari role | Backend memvalidasi filter terhadap kewenangan aktor |
| OBS-004 | Enam endpoint mutasi akun/backup/restore tidak memiliki decorator autentikasi/role eksplisit | Setiap endpoint memiliki kebijakan akses sendiri |
| OBS-005 | Hapus anak menggunakan GET; proteksi CSRF tidak terlihat konsisten pada form/handler | Semua mutasi memakai metode dan CSRF yang sesuai |
| OBS-006 | Sebagian query interval memakai age(date_of_birth), sementara query utama memakai tanggal pilihan | Satu definisi usia dan tanggal acuan untuk tabel, rincian, grafik, dan Excel |
| OBS-007 | /recap-excel hanya menulis tanggal dan header | Lengkapi data rekap tanpa mengubah susunan header yang dipakai |
| OBS-008 | /dashboard memakai randint | Tidak ada statistik atau tren acak dalam aplikasi baru |
| OBS-009 | Restore menghapus tabel sebelum validasi lengkap; sequence diperbarui melalui commit terpisah | Validasi penuh, transaksi data/sequence, dan pemulihan jika gagal |
| OBS-010 | Listener audit masih dikomentari | Audit mutasi dan operasi sensitif benar-benar tersimpan |
| OBS-011 | Detail route merujuk detail-anak.html yang tidak ada dalam daftar file terlacak yang diperiksa | Detail tersedia dan dapat diuji |
| OBS-012 | Penamaan endpoint impor sebagai export, serta dokumen redesign lama berisi saran yang belum terimplementasi | Nama tindakan jelas dan status implementasi tidak disamakan dengan rencana |

Temuan ini tidak menyatakan bahwa kerentanan telah dieksploitasi di produksi. Rebuild harus mencegah pola yang ditemukan tanpa mengandalkan penyembunyian menu.

## Batas pemeriksaan

Tidak ada workbook operasional terlacak, data produksi tidak dibaca, SMTP tidak diuji, dan kesehatan container tidak diperiksa. Script reset, hash, dan inisialisasi database tidak dijalankan. Seluruh verifikasi runtime baru ditentukan dalam [kriteria penerimaan](06-acceptance-criteria.md).

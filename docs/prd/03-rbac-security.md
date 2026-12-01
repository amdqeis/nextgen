# 03. RBAC dan keamanan

[Kembali ke indeks](README.md)

## Model kewenangan

Role menentukan tindakan; scope RW menentukan record yang dapat disentuh. Backend adalah sumber kewenangan. Client tidak dapat mengubah role/scope dengan cookie buatan, localStorage, form tersembunyi, query, atau body request.

Role aplikasi baru: USER, ADMIN, SUPERADMIN, RW1 sampai RW12. KELURAHAN hanya alias kompatibilitas workbook lama untuk ADMIN, bukan role tambahan pada API baru. Satu akun memiliki satu role; RW diturunkan dari nama role operator, bukan field penugasan kedua yang dapat berbeda.

Kode matriks: **S** berarti seluruh RW; **R** berarti hanya RW pada baris tersebut; **P** berarti profil/password sendiri; **U/RW** berarti hanya target USER/operator; **Semua** berarti semua role dengan perlindungan superadmin terakhir; **Tidak** berarti ditolak.

## Matriks setiap role

| Role | Scope data | Profil | Dashboard/chart/rekap | CRUD anak | Template/impor/ekspor anak | Kelola akun | Backup/restore anak dan akun | Audit sistem |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Publik | Tidak | Tidak | Tidak | Tidak | Tidak | Tidak | Tidak | Tidak |
| USER | Tidak | P | Tidak | Tidak | Tidak | Tidak | Tidak | Tidak |
| RW1 | RW 1 | P | R | R | R | Tidak | Tidak | Tidak |
| RW2 | RW 2 | P | R | R | R | Tidak | Tidak | Tidak |
| RW3 | RW 3 | P | R | R | R | Tidak | Tidak | Tidak |
| RW4 | RW 4 | P | R | R | R | Tidak | Tidak | Tidak |
| RW5 | RW 5 | P | R | R | R | Tidak | Tidak | Tidak |
| RW6 | RW 6 | P | R | R | R | Tidak | Tidak | Tidak |
| RW7 | RW 7 | P | R | R | R | Tidak | Tidak | Tidak |
| RW8 | RW 8 | P | R | R | R | Tidak | Tidak | Tidak |
| RW9 | RW 9 | P | R | R | R | Tidak | Tidak | Tidak |
| RW10 | RW 10 | P | R | R | R | Tidak | Tidak | Tidak |
| RW11 | RW 11 | P | R | R | R | Tidak | Tidak | Tidak |
| RW12 | RW 12 | P | R | R | R | Tidak | Tidak | Tidak |
| ADMIN | RW 1-12 | P | S | S | S | U/RW | Tidak | Tidak |
| SUPERADMIN | RW 1-12 | P | S | S | S | Semua | Semua | Semua |

Publik hanya dapat membuka portal dan alur reset password. Akun must_change_password dibatasi lebih jauh: sesi, profil, ganti password, dan logout; role tinggi tidak melewati pembatasan tersebut.

## Aturan resource dan scope

| ID | Kebutuhan | Aturan wajib |
| --- | --- | --- |
| RBAC-001 | Default deny | Endpoint baru tidak otomatis mewarisi izin global; setiap handler harus memiliki kebijakan tindakan/aktor yang eksplisit |
| RBAC-002 | Scope pada query | Terapkan scope sebelum filter, count, pagination, agregasi, export, atau lookup ID; data tidak diambil global lalu disaring hanya pada UI |
| RBAC-003 | Detail dan mutasi | GET/PATCH/DELETE anak memeriksa record dalam scope aktor; ID di luar scope menghasilkan 404 tanpa metadata objek |
| RBAC-004 | Filter wilayah | Operator yang meminta RW berbeda atau semua RW menerima 403; tidak boleh mengubah scope melalui selected_rw atau parameter lain |
| RBAC-005 | Penetapan RW | Operator boleh mengirim RW miliknya atau mengosongkannya agar diisi server; RW berbeda pada create/update/impor ditolak; tidak ditulis ulang diam-diam |
| RBAC-006 | Perpindahan wilayah | Hanya ADMIN/SUPERADMIN boleh mengubah RW record; setelah pindah, operator asal kehilangan akses dan operator tujuan mendapat akses |
| RBAC-007 | Seluruh representasi | Scope berlaku pada tabel, rincian, gender/count, chart, tooltip, cache, download, dan laporan anggota; total tidak membocorkan RW lain |
| RBAC-008 | Hierarki akun | Pemeriksaan meliputi aktor, role target sebelum perubahan, dan role hasil; mengirim role tinggi melalui API tidak memperluas hak ADMIN |
| RBAC-009 | Perlindungan superadmin | Tidak boleh menghapus/menurunkan superadmin terakhir; seluruh mutasi role, delete, dan restore memakai penguncian transaksi yang juga aman terhadap request bersamaan |
| RBAC-010 | Pembatalan akses | Role/password diubah atau akun dihapus segera membatalkan sesi lama; izin dibaca dari keadaan server terbaru, bukan role yang tersimpan lama di browser |

API baru hanya menerima parameter filter yang didokumentasikan. Parameter lama seperti selected_rw tidak menjadi jalur alternatif melewati aturan. Menyembunyikan tombol/menu merupakan UX, bukan pemeriksaan keamanan.

## Matriks operasi akun

| Operasi | USER/operator | ADMIN | SUPERADMIN |
| --- | --- | --- | --- |
| Lihat profil/password sendiri | Ya | Ya | Ya |
| Lihat daftar akun | Tidak | Hanya USER/operator | Semua |
| Lihat detail akun lain | Tidak | Hanya USER/operator | Semua |
| Buat USER/operator | Tidak | Ya | Ya |
| Buat ADMIN/SUPERADMIN | Tidak | Tidak | Ya |
| Ubah role target USER/operator ke USER/operator | Tidak | Ya | Ya |
| Ubah role target ADMIN/SUPERADMIN | Tidak | Tidak | Ya, tunduk perlindungan superadmin terakhir |
| Naikkan target menjadi ADMIN/SUPERADMIN | Tidak | Tidak | Ya |
| Reset password akun lain | Tidak | Hanya USER/operator | Semua |
| Hapus akun lain | Tidak | Hanya USER/operator | Semua, tunduk perlindungan superadmin terakhir |
| Hapus akun sendiri | Tidak | Tidak | Tidak |
| Backup/restore akun | Tidak | Tidak | Ya, verifikasi password saat restore |

ADMIN tidak mendapat metadata akun ADMIN/SUPERADMIN melalui pencarian, pagination, count, lookup ID, ekspor, maupun riwayat. Lookup akun yang tidak dapat dilihat menghasilkan 404. Penugasan role hasil yang terlarang pada target yang dapat dilihat menghasilkan 403.

Pengubahan role sendiri oleh SUPERADMIN boleh dilakukan jika masih ada superadmin lain; sesi pelaku dibatalkan setelah transaksi. Penjagaan superadmin terakhir memeriksa keadaan tabel terkini di dalam transaksi, bukan jumlah yang dibaca sebelum transaksi.

## Autentikasi, sesi, dan OTP

| ID | Kebutuhan | Default v1 |
| --- | --- | --- |
| SEC-001 | Password kompatibel | Bcrypt untuk akun baru dan verifikasi hash backup lama; cost 12 untuk hash baru; tidak pernah mengirim hash dalam DTO akun/profil |
| SEC-002 | Sesi opaque | Cookie berisi token acak kriptografis minimal 256 bit; metadata sesi berada di Redis; cookie HttpOnly, Secure pada produksi, SameSite=Lax, Path=/ tanpa Domain lintas subdomain |
| SEC-003 | Masa sesi | Sesi reguler berakhir setelah 30 menit tidak aktif atau 12 jam sejak login. Dengan Ingat saya, sesi server berlaku sampai logout atau pencabutan akses. Token dirotasi saat login dan perubahan password membatalkan sesi. |
| SEC-004 | CSRF dan origin | Semua mutasi, termasuk login/logout/reset/impor/restore, membutuhkan token CSRF terikat sesi dan pemeriksaan Origin; CORS tidak dibuka ke origin sembarang |
| SEC-005 | Pembatasan percobaan | Login: 5 gagal per kombinasi username ternormalisasi dan IP per 15 menit, ditambah 30 per IP; reset: 3 permintaan per email dan 20 per IP per jam; OTP maksimal 5 tebakan per challenge |
| SEC-006 | OTP sekali pakai | Enam digit dengan nol awal dipertahankan, acak kriptografis, TTL 10 menit, challenge opaque terikat email/purpose, nilai tersimpan sebagai hash; pengiriman ulang membatalkan OTP sebelumnya |
| SEC-007 | Gagal secara tertutup | Redis/otorisasi gagal menghasilkan 503 untuk operasi yang memerlukannya; tidak memakai fallback role client, sesi filesystem, atau bypass autentikasi |

Kunci rate limit memakai representasi hash untuk username/email/IP bila sesuai, tidak menjadi log kredensial. Batas dapat dikonfigurasi tanpa perubahan kode; TTL dan pembatasan tetap aktif ketika pengguna menghapus cookie atau membuka sesi baru. Pembatasan bukan penonaktifan akun permanen.

Sesi hanya menyimpan identitas dan metadata yang diperlukan. Setiap request berizin memverifikasi akun masih ada dan versi autentikasinya cocok dengan database. Perubahan role, reset password, atau restore menaikkan versi/membatalkan sesi terkait. Restore akun membatalkan seluruh sesi dan challenge reset lama, termasuk jika uid dipakai ulang.

## Respons keamanan

| Kondisi | Respons |
| --- | --- |
| Belum login/sesi tidak valid | 401; halaman menuju portal masuk |
| Role tidak mengizinkan tindakan | 403 dengan pesan umum |
| Objek tidak ada atau tidak dapat dilihat | 404 dengan bentuk respons sama |
| Field/file tidak valid | 422 dengan kesalahan per field/baris tanpa memantulkan secret |
| Versi data berubah, preview sudah dipakai/kedaluwarsa | 409; pengguna memuat ulang atau mengunggah ulang |
| Batas ukuran request | 413 |
| Rate limit tercapai | 429 dan Retry-After |
| Database/Redis/SMTP yang diperlukan tidak tersedia | 503 tanpa detail koneksi internal |

Login salah tidak membedakan username tidak ada dan password salah. Permintaan reset tidak membedakan email terdaftar/tidak. Error database tidak mengirim SQL, traceback, credential, atau URI koneksi kepada client.

## Audit, backup sensitif, dan data pribadi

| ID | Kebutuhan | Perilaku |
| --- | --- | --- |
| SEC-008 | Audit transaksi | Catat mutasi anak/akun, perpindahan RW, reset password, pembuatan backup, dan restore dengan actor uid/username saat kejadian, role, objek, operasi, waktu UTC, request ID, hasil, dan metadata jumlah/field berubah |
| SEC-009 | Minimalisasi isi | Tidak menyimpan password, hash, OTP, cookie, CSRF, isi workbook, NIK, alamat, atau tanggal lahir penuh pada log/audit; role/RW sebelum-sesudah dan nama field yang berubah boleh dicatat |
| SEC-010 | Konsistensi audit | Audit sukses ditulis dalam transaksi perubahan; kegagalan tidak menghasilkan audit sukses; actor snapshot tetap dapat dibaca setelah akun dihapus atau direstore |
| SEC-011 | Unduhan sensitif | Backup akun hanya melalui endpoint SUPERADMIN, Cache-Control: no-store, tanpa URL publik atau penyimpanan repository; UI tidak merender nilai kolom password |
| SEC-012 | Privasi respons | Halaman/API data penduduk tidak memakai cache publik; kredensial, token reset, dan isi workbook tidak dimasukkan ke URL; query pencarian dianggap sensitif dan diredaksi dari log/analytics; daftar/audit memakai DTO allowlist |

Riwayat aplikasi tidak dapat diedit/dihapus dari UI v1 dan tidak ikut dihapus oleh restore anak/akun. Tidak ada purge otomatis pada v1; kebijakan retensi jangka panjang memerlukan keputusan operasional terpisah. Backup database operasional mencakup audit dan metadata baru; Excel akun hanya kontrak pertukaran lama.

## Verifikasi wajib

Uji setiap role pada matriks, bukan hanya satu operator. Uji permintaan langsung tanpa UI, ID milik RW lain, filter buatan, session setelah perubahan role, akses ADMIN terhadap SUPERADMIN, serta dua request bersamaan yang berusaha menghilangkan superadmin terakhir. Daftar skenario rinci terdapat pada [kriteria penerimaan](06-acceptance-criteria.md).

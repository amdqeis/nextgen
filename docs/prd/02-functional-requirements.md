# 02. Kebutuhan fungsional dan UI

[Kembali ke indeks](README.md)

Semua kebutuhan pada dokumen ini wajib untuk v1. Cakupan akses mengikuti [matriks RBAC](03-rbac-security.md), bukan kondisi tampilan tombol. Nilai awal di bawah adalah default spesifikasi, kecuali keputusan pengguna yang tercantum pada indeks.

## Peta halaman

| Halaman | URL target | Akses |
| --- | --- | --- |
| Beranda PAAREDI | /, /home | Publik; pengguna dengan sesi aktif diarahkan sesuai status akun |
| Masuk | /login | Form masuk khusus petugas |
| Lupa password | /forgot-password | Publik |
| Konfirmasi OTP dan password baru | /forgot-password/verify | Publik dengan challenge reset |
| Ganti password | /change-password | Seluruh akun login |
| Profil/status akun | /account | Seluruh akun login |
| Dashboard | /dashboard | RW1 sampai RW12, ADMIN, SUPERADMIN |
| Daftar anak | /data-anak | RW1 sampai RW12, ADMIN, SUPERADMIN |
| Tambah anak | /data-anak/baru | RW1 sampai RW12, ADMIN, SUPERADMIN |
| Detail anak | /data-anak/[id] | Sesuai scope objek |
| Edit anak | /data-anak/[id]/edit | Sesuai scope objek |
| Rekap usia | /kelompok-usia | RW1 sampai RW12, ADMIN, SUPERADMIN |
| Rekap KB | /data-kb | RW1 sampai RW12, ADMIN, SUPERADMIN |
| Grafik | /grafik | RW1 sampai RW12, ADMIN, SUPERADMIN |
| Manajemen akun | /user-management | ADMIN dan SUPERADMIN dengan batas target berbeda |
| Backup/restore | /backup | SUPERADMIN |
| Riwayat audit | /audit-log | SUPERADMIN |

URL mutasi lama berbasis GET tidak diaktifkan kembali. Halaman detail/form harus dapat dibuka melalui URL langsung, tidak hanya melalui modal.

## Portal, login, dan password

Alur utama: portal -> login -> penggantian password wajib jika berlaku -> dashboard atau halaman status USER. Tujuan kembali hanya boleh berupa path internal yang diizinkan role; tujuan tidak valid kembali ke halaman default aktor.

| ID | Kebutuhan | Perilaku yang diterima |
| --- | --- | --- |
| FR-AUTH-001 | Beranda dan halaman masuk | Beranda menjelaskan fungsi PAAREDI dan menyediakan tautan masuk. Halaman /login menampilkan username, password, tombol Masuk, dan tautan lupa password. Akun dibuat oleh admin. |
| FR-AUTH-002 | Login nyata | Verifikasi akun/hash melalui Rust; kondisi memuat mencegah kirim ganda; kesalahan kredensial bersifat umum |
| FR-AUTH-003 | Password sementara | Semua akun baru diberi must_change_password; sebelum diganti hanya sesi, profil, ganti password, dan logout dapat diakses |
| FR-AUTH-004 | Permintaan reset | Menerima email dan memberikan pesan umum tanpa mengonfirmasi keberadaan akun; pengiriman menggunakan SMTP nyata |
| FR-AUTH-005 | Konfirmasi reset | OTP enam digit sebagai string, password baru, dan konfirmasi; OTP terikat challenge, kedaluwarsa, dibatasi percobaannya, dan hanya sekali pakai |
| FR-AUTH-006 | Penggantian password | Password lama diperlukan untuk perubahan dari akun login; setelah berhasil sesi lama dibatalkan dan pengguna diminta login ulang |
| FR-AUTH-007 | Logout dan sesi habis | Logout melalui POST; setelah logout/timeout data lama tidak dapat diakses kembali lewat API atau cache halaman privat |
| FR-AUTH-008 | Profil/status USER | Tampilkan username, email, role, RW bila ada, penggantian password, dan logout; USER melihat penjelasan menunggu penugasan tanpa data penduduk |

Password baru dan sementara memiliki panjang 12 sampai 72 byte UTF-8 sebagai default v1 agar tidak terpotong oleh bcrypt. Password tidak dipangkas otomatis. Login untuk hash lama tidak menerapkan ulang batas minimum password baru, sehingga akun hasil restore tetap dapat membuktikan password lamanya dan kemudian menggantinya.

Gangguan jaringan/layanan menampilkan kegagalan yang dapat dicoba kembali. UI tidak mengumumkan email telah terkirim sebelum layanan menerima pengiriman; respons permintaan reset tetap menjaga kerahasiaan keberadaan akun.

## Pendataan anak

| ID | Kebutuhan | Perilaku yang diterima |
| --- | --- | --- |
| FR-DATA-001 | Daftar server-side | Pagination awal 10; pilihan 10/20/50/100; query dan pagination dijalankan setelah scope diterapkan |
| FR-DATA-002 | Pencarian dan filter | Cari nama anak, orang tua, NIK, alamat; filter RT dan RW; operator hanya melihat RW sendiri dan tidak dapat mengubahnya |
| FR-DATA-003 | Pengurutan | Nama anak, orang tua, gender, tanggal lahir, RT, RW, atau ID; default ID naik dengan ID sebagai pemutus urutan |
| FR-DATA-004 | Detail | Seluruh field anak dan usia dengan tanggal acuannya tersedia; ID di luar scope tidak mengungkap keberadaan objek |
| FR-DATA-005 | Tambah | Validasi client dan server, simpan sekali, tampilkan hasil, lalu kembali ke daftar dengan filter yang relevan |
| FR-DATA-006 | Edit | Memuat nilai terkini, mempertahankan input jika validasi gagal, dan menolak penimpaan versi data yang telah berubah |
| FR-DATA-007 | Hapus | Memerlukan dialog konfirmasi yang menyebut objek; hanya menghapus satu record sesuai scope; batal tidak mengubah data |
| FR-DATA-008 | Impor dan ekspor | Tersedia dari daftar dengan alur sesuai dokumen Excel; ekspor mengikuti scope dan seluruh hasil filter |
| FR-DATA-009 | Kesegaran data | Setelah mutasi berhasil, daftar, detail, dashboard, laporan, dan grafik berikutnya memakai data baru; tidak ada keberhasilan semu ketika transaksi gagal |

Kolom utama tabel: nomor urut hasil, nama anak, nama orang tua, gender, tanggal lahir/usia, RT, RW, dan tindakan. NIK dan alamat lengkap tersedia pada detail dan pencarian; tidak perlu memenuhi seluruh lebar tabel utama.

### Field form dan data

| Field API | Label | Aturan v1 |
| --- | --- | --- |
| name | Nama anak | Wajib, setelah trim tidak kosong, maksimal 100 karakter |
| nik | NIK | Teks wajib, maksimal 50 karakter; tidak dikonversi menjadi angka; tanda - diperbolehkan untuk NIK belum tersedia |
| parent_name | Nama orang tua | Wajib, setelah trim tidak kosong, maksimal 100 karakter; dipetakan ke parrent pada backup lama |
| gender | Jenis kelamin | L atau P; label Laki-laki/Perempuan |
| date_of_birth | Tanggal lahir | Tanggal kalender valid, wajib, tidak melewati hari ini dalam Asia/Jakarta |
| address | Alamat | Opsional; kosong disimpan null, bukan tulisan null |
| rt | RT | Opsional; bila diisi berupa bilangan bulat positif |
| rw | RW | Bilangan bulat 1 sampai 12; scope operator ditentukan server |
| akte | Akta kelahiran | YES/NO; label Ya/Tidak; default NO |
| kia | KIA | YES/NO; label Ya/Tidak; default NO |
| ktp | KTP | YES/NO; label Ya/Tidak; default NO |

NIK tidak diberi constraint unik pada v1 agar perilaku penambahan dan workbook lama tetap didukung. UI boleh memberi informasi format NIK yang lazim tanpa menolak nilai non-16-digit yang valid menurut kontrak lama. Aplikasi tidak memvalidasi NIK ke layanan kependudukan eksternal.

RW operator ditampilkan hanya-baca. Nilai RW kosong pada request operator diisi scope aktor; nilai RW berbeda ditolak. ADMIN/SUPERADMIN boleh memindahkan record antar-RW melalui edit yang disengaja dan tercatat pada audit. Hapus data anak merupakan penghapusan record, bukan soft delete; konfirmasi dan backup menjadi mekanisme perlindungannya.

## Dashboard

| ID | Kebutuhan | Perilaku yang diterima |
| --- | --- | --- |
| FR-DASH-001 | Ringkasan data | Jumlah record, laki-laki/perempuan, serta jumlah memiliki/belum memiliki akta, KIA, KTP; semuanya dihitung dari scope dan tanggal acuan yang sama |
| FR-DASH-002 | Kontrol konteks | Tanggal acuan default hari ini Asia/Jakarta; ADMIN/SUPERADMIN dapat memilih semua RW atau satu RW; operator terkunci pada RW sendiri |
| FR-DASH-003 | Navigasi tugas | Tindakan menuju tambah data, daftar, rekap, dan Excel sesuai hak; kondisi database kosong menjelaskan cara mulai mendata |

Jumlah record dan gender mencakup semua usia yang sudah lahir pada tanggal acuan, termasuk di atas 24 tahun. Ringkasan kelompok usia 0 sampai 24 diberi label tersendiri. Tidak menampilkan pertumbuhan bulanan, persentase perbandingan periode, atau data historis tanpa sumber yang benar-benar tersedia.

## Rekap usia dan KB

| Jenis | Interval usia dalam tahun penuh |
| --- | --- |
| Kelompok usia | 0-2, 3-6, 7-10, 11-18, 19-24 |
| Data KB | 0-4, 5-9, 10-14, 15-19, 20-24 |

Istilah Data KB dipertahankan sebagai nama laporan lama. V1 tidak menambah data kontrasepsi, diagnosis, atau indikator kesehatan baru.

| ID | Kebutuhan | Perilaku yang diterima |
| --- | --- | --- |
| FR-RPT-001 | Tanggal acuan konsisten | Usia adalah tahun penuh hasil PostgreSQL AGE(tanggal_acuan, tanggal_lahir); tanggal pilihan dipakai oleh seluruh tabel, detail, grafik, dan Excel |
| FR-RPT-002 | Interval dan gender | Setiap record masuk tepat satu interval jika usia 0-24; jumlah L, P, dan total disajikan pada masing-masing interval |
| FR-RPT-003 | Rincian anggota | Memilih kelompok/gender menampilkan nama, tanggal lahir, usia, RT/RW secara berpaginasi dalam scope yang sama |
| FR-RPT-004 | Filter eksplisit | Tanggal/RW ada pada URL dan request, tidak bergantung pada pilihan session laporan lain; refresh/link langsung mempertahankan konteks |
| FR-RPT-005 | Ekspor rekap | Ekspor berisi nilai yang sama dengan laporan, memakai header kompatibel, dan menunjukkan tanggal acuan |

Record dengan tanggal lahir setelah tanggal acuan tidak dihitung. Record berusia di atas 24 tidak masuk kedua rekap; UI menyebut cakupan usia agar total tidak dikira sama dengan semua record. Tanggal acuan historis maupun masa depan diperbolehkan sebagai simulasi usia dari data yang tersimpan sekarang. Ini bukan rekonstruksi isi database pada masa lampau.

## Grafik

| ID | Kebutuhan | Perilaku yang diterima |
| --- | --- | --- |
| FR-CHART-001 | Distribusi usia | Bar usia 0 sampai 24 per tahun dan satu kelompok 25+; bar bernilai nol tetap dapat dikenali; total sama dengan record yang sudah lahir pada tanggal acuan |
| FR-CHART-002 | Perbandingan kelompok | Grouped bar jumlah L/P menurut interval kelompok usia atau KB; untuk ADMIN/SUPERADMIN tersedia ringkasan jumlah record per RW |
| FR-CHART-003 | Representasi aksesibel | Judul menyebut pertanyaan/cakupan, sumbu dan legenda jelas, tooltip tidak menjadi satu-satunya sumber nilai, tersedia tabel alternatif dan kondisi nol data |

Operator tidak memperoleh angka RW lain melalui tooltip, legend, total, data chart tersembunyi, atau respons API. Gunakan jenis chart yang menjawab kebutuhan di atas; line/area/sparkline demo tidak wajib direplikasi.

## Manajemen akun

| ID | Kebutuhan | Perilaku yang diterima |
| --- | --- | --- |
| FR-USR-001 | Daftar akun | Pencarian username/email/role, pagination, label role/RW, dan tindakan sesuai kewenangan target |
| FR-USR-002 | Pembuatan akun | Username, email, role, password sementara; username 1-20 karakter, email valid maksimal 50 karakter untuk kompatibilitas lama; keduanya unik tanpa membedakan huruf besar/kecil |
| FR-USR-003 | Penugasan akses | ADMIN hanya menetapkan USER atau RW1-RW12 pada target USER/operator; SUPERADMIN dapat menetapkan semua role |
| FR-USR-004 | Reset dan penghapusan | Admin berwenang dapat mengganti password target menjadi password sementara atau menghapus target; konfirmasi wajib dan sesi target dibatalkan |
| FR-USR-005 | Perlindungan hierarki | Dilarang menghapus akun sendiri; superadmin terakhir tidak boleh diturunkan atau hilang; hasil pemeriksaan berlaku juga saat ada request bersamaan |

Username tidak menerima whitespace internal. Email di-trim dan disimpan dengan normalisasi huruf kecil; username juga dinormalisasi huruf kecil. Perubahan username/email setelah pembuatan tidak termasuk alur edit v1. Profil pengguna hanya membaca identitas dan mengganti password. Tidak ada fitur undangan email pada onboarding.

## Backup, restore, dan audit

| ID | Kebutuhan | Perilaku yang diterima |
| --- | --- | --- |
| FR-BKP-001 | Backup terpisah | SUPERADMIN dapat mengunduh backup anak atau akun lengkap, mengetahui waktu backup sukses terakhir, serta membedakan keduanya dari ekspor biasa |
| FR-BKP-002 | Preview restore | Unggah workbook, validasi seluruh isinya, tampilkan jenis dataset dan jumlah record yang akan diganti; tidak mengubah tabel pada tahap preview |
| FR-BKP-003 | Konfirmasi restore | Konfirmasi eksplisit dan verifikasi password superadmin; snapshot sebelum perubahan, transaksi atomik, sequence aman, dan audit keberhasilan/kegagalan |
| FR-BKP-004 | Riwayat | SUPERADMIN dapat mencari riwayat berdasarkan waktu, aktor, dan operasi; lihat metadata backup/restore tanpa melihat hash/password atau isi file |

Setelah restore akun, semua sesi pengguna dibatalkan dan login ulang diperlukan. Metadata autentikasi yang tidak tersedia dalam workbook lama memakai default aman yang dirinci pada dokumen Excel.

## Design System dan perilaku UI

Otoritas visual adalah [README V3](../../DesignSystem/README.md), [master V3](../../DesignSystem/docs/MASTER_DESIGN_SYSTEM_V3.md), [token CSS](../../DesignSystem/tokens/silver-mist.css), dan [ikonografi](../../DesignSystem/docs/00-foundations/07-iconography.md). Dokumen V2 yang masih menyebut top header tidak mengalahkan revisi V3 tanpa header.

Design Read: portal petugas PAAREDI untuk login dan pekerjaan pendataan wilayah, dalam bahasa visual Silver Mist; ENERGY 1 / RHYTHM 1 / MOTION 1. Portal dan halaman internal menggunakan mode Operate pada impeccable karena keberhasilannya adalah menyelesaikan tugas.

| ID | Kebutuhan | Perilaku yang diterima |
| --- | --- | --- |
| UI-001 | Identitas visual | Canvas silver-gray, dotted layer 40px yang tidak interaktif, teks charcoal, surface netral, dan aksen selected cream #EEEEC9; tidak mengganti tema dengan template lain |
| UI-002 | Tipografi dan spacing | Gunakan Inter/Helvetica Neue/Arial/system-ui sesuai sumber; skala spacing 4px; angka tabular; teks operasional tetap terbaca dan tidak diperkecil agar tabel muat |
| UI-003 | Navigasi | Tanpa header navigasi atas; internal memakai matte floating dock dengan label aksesibel, item sesuai role, area akun/logout, serta tab untuk subhalaman pengelolaan/rekap |
| UI-004 | Form dan feedback | Dua kolom pada desktop jika sesuai, satu pada mobile; label nyata, pesan error per field, nilai input dipertahankan, status async berdasarkan API nyata |
| UI-005 | Kondisi layar | Bedakan database kosong, filter tanpa hasil, memuat, kegagalan jaringan, akses ditolak, dan sesi berakhir; masing-masing memiliki pesan dan tindakan yang relevan |
| UI-006 | Responsif | Lebar wajib 320/390/768/1440px; halaman tidak overflow horizontal; tabel lebar boleh scroll pada containernya; dock tidak menutup field atau tombol terakhir |
| UI-007 | Aksesibilitas | Target sentuh minimal 44px, fokus terlihat, navigasi keyboard, label icon-only, modal/drawer trap fokus dan Escape; kontras teks normal minimal 4.5:1, elemen grafis penting 3:1 |
| UI-008 | Motion dan mutu | Pakai timing Design System untuk hover/press/feedback; reduced-motion menghilangkan gerakan nonesensial; jalankan audit impeccable dan delivery gate antislop sebelum menyatakan UI selesai |

Portal menempatkan panel login sebagai fokus utama, tanpa dock navigasi internal untuk pengunjung. Form panjang dan tabel tidak dipaksa mengikuti rasio whitespace demo yang mengurangi kegunaannya. Blur kuat dibatasi pada overlay; cream menandai pilihan, bukan latar seluruh halaman. Lucide React dipakai karena ditetapkan Design System, dengan ikon yang relevan pada tindakan.

Tidak ada emoji, logo baru, avatar orang rekaan, data demo, tautan kosong, statistik karangan, atau animasi tanpa fungsi pada produk. Pembuatan aset visual baru di luar referensi memerlukan arahan pengguna. Tombol status sukses hanya berubah setelah API menyatakan berhasil.

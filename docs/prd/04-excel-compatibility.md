# 04. Kompatibilitas Excel

[Kembali ke indeks](README.md)

## Tujuan dan sumber

Seluruh format XLSX yang dibentuk aplikasi lama harus dapat digunakan pada aplikasi baru. Kontrak berasal dari fungsi template_data_anak, export_data_anak, recap_excel, backup_child, backup_user, restore_child, dan restore_user dalam [routes.py](../../routes.py), serta format pada [to_xl.py](../../to_xl.py).

Belum ada workbook operasional terlacak untuk diuji. Spesifikasi berikut adalah kontrak dari kode; uji satu workbook nyata tiap jenis yang tersedia menjadi syarat penerimaan, menggunakan salinan anonim atau lingkungan berizin.

## Inventaris workbook

| Jenis | Nama file keluaran | Sheet keluaran | Tujuan | Hak |
| --- | --- | --- | --- | --- |
| Template anak | Template Import Data Anak.xlsx | Sheet1 | Input data baru | Operator, ADMIN, SUPERADMIN |
| Ekspor anak biasa | Data Anak YYYY-MM-DD.xlsx | Sheet1 | Hasil filter dalam format template | Sesuai scope aktor |
| Rekap usia | YYYY-MM-DD.xlsx | Sheet1 | Rekap lima interval usia | Sesuai scope aktor |
| Rekap KB | Rekap KB YYYY-MM-DD.xlsx | Sheet1 | Rekap lima interval KB; tambahan terhadap ekspor lama | Sesuai scope aktor |
| Backup anak | Backup Child YYYY-MM-DD HH:mm:ss.xlsx | Child | Pemulihan dataset anak lengkap | SUPERADMIN |
| Backup akun | Backup User YYYY-MM-DD HH:mm:ss.xlsx | Child | Pemulihan akun termasuk hash | SUPERADMIN |

Nama sheet Child pada backup akun memang berasal dari kode lama dan tetap dipertahankan. Timestamp nama backup memakai Asia/Jakarta. Nama file bukan sumber penentuan jenis dataset atau otorisasi.

## Template dan ekspor anak biasa

Baris 1 berisi header tepat berikut, dari A sampai I:

| Posisi | Header | Pemetaan | Aturan |
| --- | --- | --- | --- |
| A | No | Tidak disimpan | Boleh kosong; ekspor mengisi nomor urut mulai 1 |
| B | Nama Orang Tua | parent_name | Teks wajib |
| C | Nama Anak | name | Teks wajib |
| D | NIK | nik | Teks; kosong saat impor menjadi - dengan peringatan |
| E | Jenis Kelamin | gender | L atau P |
| F | Tanggal Lahir | date_of_birth | Tanggal Excel atau string ISO YYYY-MM-DD |
| G | Alamat | address | Teks opsional |
| H | RT | rt | Bilangan bulat positif atau kosong |
| I | RW | rw | 1-12; operator boleh kosong agar server mengisi RW miliknya |

Template tidak berisi contoh identitas atau data rekaan. Header tebal, rata tengah, dan berbatas sesuai helper lama. Penambahan lebar kolom dan format sel NIK sebagai teks diperbolehkan. Template tetap sembilan kolom; akte/KIA/KTP tidak disisipkan.

Pembaca menggunakan worksheet pertama sebagaimana perilaku lama. Nama worksheet input boleh berbeda selama header benar. Sembilan kolom pertama wajib sesuai urutan; kolom tambahan di kanan diabaikan dengan peringatan. Baris yang seluruh field datanya kosong dilewati; No saja tidak menjadikan baris sebagai record.

Ekspor biasa memakai sembilan kolom ini dan seluruh hasil pencarian/filter, dengan urutan sesuai daftar. Status dokumen dan ID tidak dibawa; UI menjelaskan bahwa ekspor ini bukan backup lengkap. Impor dari format ini memberi status akte/kia/ktp NO.

## Backup anak

Sheet Child, baris 1, kolom A sampai L:

| Posisi | Header | Representasi |
| --- | --- | --- |
| A | id | Integer positif, dipertahankan saat restore |
| B | name | Nama anak |
| C | nik | Teks, termasuk nol awal |
| D | gender | Nama enum L/P |
| E | date_of_birth | Tanggal Excel tanpa waktu |
| F | parrent | Nama orang tua; ejaan lama wajib dipertahankan |
| G | address | Teks atau sel kosong |
| H | rt | Integer positif atau sel kosong |
| I | rw | Integer 1-12 |
| J | akte | Nama enum YES/NO |
| K | kia | Nama enum YES/NO |
| L | ktp | Nama enum YES/NO |

Restore anak mengganti dataset anak, bukan menggabungkannya dengan record lama. ID harus unik dalam file. NIK tidak harus unik. Header wajib sesuai; kolom tambahan di kanan diabaikan dengan peringatan, tanpa mengubah kontrak keluaran.

Backup ini mempertahankan seluruh field domain lama. created_at, updated_at, dan version aplikasi baru tidak ditambahkan. Setelah restore, timestamp baru memakai waktu restore dan version dimulai 1; audit mencatat bahwa sumbernya restore.

## Backup akun

Sheet Child, baris 1, kolom A sampai E:

| Posisi | Header | Representasi |
| --- | --- | --- |
| A | uid | Integer positif dan unik |
| B | username | Username akun; unik setelah normalisasi |
| C | email | Email akun; unik setelah normalisasi |
| D | password | Hash bcrypt yang sudah ada; tidak di-hash ulang saat restore |
| E | role | USER, KELURAHAN, SUPERADMIN, RW1 sampai RW12 |

Pemetaan role:

| Aplikasi baru | Ditulis ke backup | Diterima saat restore |
| --- | --- | --- |
| ADMIN | KELURAHAN | KELURAHAN atau ADMIN |
| USER | USER | USER |
| SUPERADMIN | SUPERADMIN | SUPERADMIN |
| RW1 sampai RW12 | Nama role yang sama | Nama role yang sama |

Hash harus merupakan bcrypt yang didukung dan memiliki cost dalam rentang 4-16 agar kompatibel tanpa membuka beban verifikasi tak terbatas. File dengan hash tidak didukung ditolak; UI tidak menampilkan nilai hash pada error. Password plaintext pada kolom password tidak diterima.

Restore menormalisasi username/email seperti pembuatan akun dan menolak konflik setelah normalisasi, bukan memilih salah satu. Seluruh akun hasil restore diberi must_change_password=true dan versi autentikasi baru. Akun dapat membuktikan password yang cocok dengan hash lama, lalu wajib menggantinya. File harus berisi minimal satu SUPERADMIN. Sesi, OTP, metadata reset, dan status password sementara tidak diekspor ke workbook lima kolom.

## Rekap usia dan KB

| Lokasi | Rekap usia | Rekap KB |
| --- | --- | --- |
| A1:F1 | Merge, tanggal acuan YYYY-MM-DD | Merge, tanggal acuan YYYY-MM-DD |
| A2 | Gender | Gender |
| B2:F2 | 0 sampai 2 tahun; 3 sampai 6 tahun; 7 sampai 10 tahun; 11 sampai 18 tahun; 19 sampai 24 tahun | 0 sampai 4 tahun; 5 sampai 9 tahun; 10 sampai 14 tahun; 15 sampai 19 tahun; 20 sampai 24 tahun |
| A3 | P | P |
| A4 | L | L |
| A5 | Total | Total |
| B3:F4 | Jumlah integer sesuai gender/kelompok | Jumlah integer sesuai gender/kelompok |
| B5:F5 | Jumlah L + P per kelompok | Jumlah L + P per kelompok |

Pada kode lama hanya tanggal dan baris header rekap usia yang diisi. Baris 3-5 adalah pelengkapan yang diwajibkan rebuild, bukan klaim bahwa angka sudah ada pada ekspor lama. Tidak menambahkan kolom yang menggeser header. Filter RW dituliskan pada A7 sebagai keterangan; nilai angka mengikuti filter walaupun nama file tanggal sama.

## Aturan nilai dan validasi

| ID | Kebutuhan | Aturan |
| --- | --- | --- |
| XLS-001 | Format file | Menerima .xlsx valid, bukan sekadar ekstensi; MIME keluaran application/vnd.openxmlformats-officedocument.spreadsheetml.sheet; .xls/.xlsm/CSV tidak dijanjikan v1 karena bukan keluaran lama yang dibuktikan |
| XLS-002 | Header dan worksheet | Pertahankan kontrak keluaran; input membaca worksheet pertama dengan header/urutan sesuai jenis; salah jenis file dilaporkan sebelum perubahan data |
| XLS-003 | Tanggal | Pahami tanggal serial Excel 1900/1904, date/datetime tanpa menggeser kalender karena timezone, serta ISO YYYY-MM-DD; tanggal tidak valid atau DOB setelah hari ini ditolak |
| XLS-004 | NIK | Tulis sebagai tipe sel teks; input teks dipertahankan setelah trim; angka bulat dibaca dari nilai tersimpan tanpa konversi float tambahan; nilai pecahan ditolak |
| XLS-005 | Enum dan angka | Trim teks; gender L/P dan status YES/NO tidak peka kapital input, keluaran selalu kapital; RT/RW desimal hanya diterima jika bernilai integer; enum lain ditolak |
| XLS-006 | Scope impor | RW operator yang kosong diisi server; RW berbeda menjadi error baris dan membatalkan seluruh commit; admin dapat mengimpor beberapa RW 1-12 |
| XLS-007 | Duplikasi | Impor menambah semua record seperti versi lama; NIK terisi selain - yang sama di file/record dalam scope diberi warning dan memerlukan acknowledgement; tidak ada upsert/dedup otomatis |
| XLS-008 | Atomicity | Seluruh baris divalidasi sebelum commit; satu error membatalkan seluruh impor/restore; endpoint tidak melaporkan sukses parsial |
| XLS-009 | Keamanan isi | Tidak mengeksekusi formula/macro; sel formula pada field data ditolak; ekspor menulis string sebagai sel teks, termasuk awalan =, +, -, @; batas arsip dan upload diperiksa sebelum parsing penuh |
| XLS-010 | Download dan metadata | Scope diperiksa pada saat download; backup akun hanya superadmin; waktu backup sukses diperbarui setelah workbook lengkap terbentuk, bukan saat tombol ditekan |

Excel dapat kehilangan presisi NIK numerik sebelum file diunggah. Aplikasi tidak menjanjikan pemulihan digit/nol yang sudah hilang. Sel NIK numerik selalu diberi peringatan untuk diperiksa; template dan ekspor baru memakai tipe teks. Deteksi duplikasi tidak mencari ke RW yang dilarang agar tidak membocorkan keberadaan record wilayah lain.

Default resource: upload maksimal 25 MiB, maksimal 100.000 baris data, total isi arsip terurai maksimal 256 MiB, preview kedaluwarsa 10 menit. Limit harus eksplisit pada client, Rust, dan Caddy; backup yang melebihi batas harus gagal dengan penjelasan sebelum diunduh, sehingga aplikasi tidak menghasilkan backup yang tidak dapat direstore dengan konfigurasinya sendiri. Nilai adalah batas operasional, bukan klaim kapasitas teruji.

## Alur impor

1. Aktor mengunduh template atau memilih XLSX sesuai format input anak.
2. Server memeriksa akses, file, header, field, scope, dan duplikasi; tidak menambah record pada preview.
3. UI menampilkan jumlah baris valid, jumlah warning/error, nomor baris Excel, dan field terkait. Error NIK/hash tidak memantulkan isi sensitif.
4. Jika ada error, tombol commit tidak tersedia; pengguna memperbaiki dan mengunggah ulang file.
5. Jika ada duplikasi, pengguna harus mengakui penambahan duplikat secara eksplisit; konfirmasi umum saja tidak mencukupi.
6. Server memeriksa ulang kewenangan aktor dan validitas preview, lalu menulis seluruh record dalam satu transaksi dengan audit.
7. Preview hanya dapat diterapkan satu kali. Retry/double click tidak menambah ulang data; request berikutnya untuk preview terpakai menghasilkan 409.
8. UI menampilkan jumlah record yang ditambahkan dan memperbarui data terkait.

## Alur restore

1. SUPERADMIN memilih anak atau akun dan mengunggah workbook sesuai jenis.
2. Server memvalidasi seluruh file serta constraint, termasuk ID, role, hash, dan keberadaan SUPERADMIN pada restore akun.
3. Preview menunjukkan jumlah record saat ini dan jumlah pengganti, tanpa mengirim isi password ke browser.
4. Aktor memasukkan password saat ini dan konfirmasi GANTI DATA ANAK atau GANTI DATA AKUN sesuai jenis.
5. Server mengunci operasi terkait, memeriksa ulang kewenangan dan dataset, lalu membuat snapshot internal sebelum perubahan pada volume privat. Jika snapshot gagal, restore tidak dimulai.
6. Dataset target diganti dalam transaksi, audit ditulis, dan sequence disetel secara transactional menjadi MAX(id)+1 atau 1 untuk tabel kosong. Audit/metadata operasi tidak ikut dihapus.
7. Kegagalan mengembalikan dataset ke keadaan sebelumnya; preview tidak dapat dipakai bersamaan untuk menerapkan restore dua kali.
8. Restore akun membatalkan seluruh sesi dan challenge lama melalui identitas autentikasi yang baru. Pengguna harus login ulang dan mengganti password.

Preview terikat aktor, versi autentikasi, jenis operasi, checksum file, waktu kedaluwarsa, dan versi dataset target. Perubahan dataset setelah preview membuat commit impor/restore ditolak 409 agar warning duplikasi dan jumlah dampak yang disetujui tetap sesuai. Stage file privat dibersihkan setelah sukses/kedaluwarsa; tidak ada tautan publiknya.

Snapshot internal menyimpan metadata baru yang tidak termuat dalam Excel lama. Snapshot disimpan pada volume privat dan tidak menjadi download publik. Pengelolaan retensi dilakukan operator sesuai runbook; tidak ada pembersihan otomatis snapshot/audit pada v1.

## Bukti kompatibilitas yang diperlukan

- Fixture anonim untuk template, rekap usia, backup anak, dan backup akun menurut source lama.
- Pemeriksaan header, urutan, sheet, tipe sel, merge A1:F1, enum, tanggal, NIK, dan hash tanpa membandingkan file secara biner.
- Roundtrip backup anak/akun pada database pengujian, termasuk login menggunakan password yang cocok dengan hash fixture.
- Uji ordinary export -> template import dan penjelasan bahwa status dokumen tidak ikut format sembilan kolom.
- Uji file rusak, salah jenis, formula, limit, duplikasi, baris salah, RW terlarang, preview kedaluwarsa/terpakai, serta kegagalan di tengah transaksi.
- UAT terhadap workbook operasional; sampel sensitif tidak ditambahkan ke Git atau output test.

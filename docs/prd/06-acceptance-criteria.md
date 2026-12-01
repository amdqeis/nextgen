# 06. Kriteria penerimaan dan QA

[Kembali ke indeks](README.md)

Dokumen ini mendefinisikan pengujian yang harus dijalankan saat implementasi. Seluruh skenario aplikasi berstatus **belum dijalankan** pada tahap penulisan PRD. Penerimaan dokumen tidak sama dengan penerimaan aplikasi atau hosted deployment.

## Lingkungan dan fixture

- PostgreSQL dan Redis pengujian terisolasi dari produksi, dengan migration yang sama seperti deployment.
- Akun sintetis untuk USER, setiap RW1-RW12, ADMIN, dan minimal dua SUPERADMIN; akun tambahan untuk pengujian password sementara.
- Data sintetis di setiap RW dengan gender, umur, dan kelengkapan dokumen yang jumlah harapannya diketahui; gunakan label pengujian, bukan identitas penduduk nyata.
- Fixture XLSX untuk semua kontrak pada dokumen Excel; tanpa hash/identitas/kredensial nyata dari aplikasi lama.
- Transport email uji untuk memeriksa OTP, kemudian uji pengiriman berizin menggunakan SMTP target tanpa mencetak OTP ke log/repository.
- Browser desktop/mobile dan mode reduced-motion. Jalur browser mengakses API Rust nyata, bukan mock delay atau data showcase Design System.

Untuk fixture format lama, ekstrak kontrak dari source atau gunakan helper terisolasi. Jangan mengimpor app.py/routes.py ke script fixture yang dapat membuka koneksi atau menjalankan side effect lingkungan produksi.

## Autentikasi dan akun

| ID | Kebutuhan terkait | Skenario | Hasil wajib |
| --- | --- | --- | --- |
| AC-AUTH-001 | FR-AUTH-001, UI-001 | Buka / dan /login pada desktop/mobile | Beranda menjelaskan fungsi PAAREDI dan menyediakan tautan ke form login terpisah. Login memakai akun petugas. |
| AC-AUTH-002 | FR-AUTH-002, SEC-001 | Login valid/tidak valid dan akun hasil restore bcrypt | Login valid berhasil; error tidak membedakan username/password; hash tidak ada pada JSON |
| AC-AUTH-003 | FR-AUTH-003, FR-USR-002 | Akun baru login memakai password sementara | Akses hanya profil/password/logout; request langsung ke data ditolak sebelum password diganti |
| AC-AUTH-004 | FR-AUTH-004, SEC-005 | Reset untuk email ada/tidak ada | Bentuk/pesan umum sama; rate limit tidak bisa dihindari dengan cookie baru |
| AC-AUTH-005 | FR-AUTH-005, SEC-006 | OTP benar, salah lima kali, kedaluwarsa, leading zero, sudah dipakai, dan diganti oleh resend | Hanya OTP terkini yang belum dipakai dan belum kedaluwarsa diterima; OTP diperlakukan sebagai string |
| AC-AUTH-006 | FR-AUTH-006, FR-AUTH-007 | Ganti/reset password dan akses dengan cookie lama | Password berubah, sesi lama invalid, login ulang diperlukan; Back browser tidak membuka data privat dari cache |
| AC-AUTH-007 | SEC-002, SEC-003 | Periksa cookie, logout, serta kedua pilihan Ingat saya | Sesi reguler mengikuti batas 30 menit idle dan 12 jam absolut. Sesi yang diingat memiliki TTL Redis -1 dan pengguna tetap masuk setelah browser dibuka ulang. Logout membatalkan kedua jenis sesi. |
| AC-AUTH-008 | FR-AUTH-008 | Login sebagai USER | Hanya profil/status penugasan; dashboard/laporan/API data tidak dapat diakses |
| AC-AUTH-009 | FR-AUTH-002, SEC-004 | next menunjuk origin luar dan POST tanpa CSRF/Origin valid | Tidak terjadi open redirect; mutasi ditolak tanpa perubahan data |
| AC-AUTH-010 | SEC-007, TECH-004 | Redis/SMTP/database dimatikan pada alur yang membutuhkan layanan tersebut | Error dapat dipahami, tidak ada bypass akses/sukses semu; secret koneksi tidak keluar |

## RBAC dan hierarki

Jalankan pengujian scope secara parameterized untuk semua dua belas operator. Tidak cukup memakai RW1 sebagai satu-satunya bukti.

| ID | Kebutuhan terkait | Skenario | Hasil wajib |
| --- | --- | --- | --- |
| AC-RBAC-001 | RBAC-001, RBAC-002 | Semua role memanggil semua kelompok endpoint | Izin sesuai matriks, termasuk endpoint download/mutasi yang tidak punya halaman tersendiri |
| AC-RBAC-002 | RBAC-003 | RWn membaca/mengubah/menghapus ID dari RWm, n berbeda dari m | 404, tidak ada perubahan dan tidak bocor field/keberadaan objek |
| AC-RBAC-003 | RBAC-004, RBAC-007 | Operator mengubah rw, selected_rw, all, filter chart/rekap/export | Scope tidak meluas; parameter tidak sah ditolak; total/legend/file hanya RW sendiri |
| AC-RBAC-004 | RBAC-005, XLS-006 | Create/edit/impor dengan RW operator kosong, sama, atau berbeda | Kosong diisi scope, sama diterima, berbeda ditolak; file dengan satu baris terlarang tidak diimpor sebagian |
| AC-RBAC-005 | RBAC-006 | ADMIN memindahkan record antar-RW | Operator asal kehilangan akses, tujuan memperoleh akses, audit memuat RW sebelum/sesudah |
| AC-RBAC-006 | RBAC-008, FR-USR-003 | ADMIN memakai UI/API langsung untuk menaikkan role menjadi ADMIN/SUPERADMIN | Ditolak; target USER/operator tidak berubah |
| AC-RBAC-007 | RBAC-008, FR-USR-001 | ADMIN mencari/detail/reset/hapus akun ADMIN/SUPERADMIN | Tidak ada akses, hasil, atau count target tinggi; lookup tersembunyi 404 |
| AC-RBAC-008 | RBAC-009, FR-USR-005 | Hapus diri, turunkan/hapus superadmin terakhir, atau restore akun tanpa SUPERADMIN | Ditolak; minimal satu superadmin tetap dapat login |
| AC-RBAC-009 | RBAC-009 | Dua request bersamaan berusaha menghilangkan dua superadmin yang tersisa | Tidak ada keadaan committed tanpa superadmin |
| AC-RBAC-010 | RBAC-010 | Perubahan role/reset password/delete ketika cookie target masih aktif | Request berikutnya dengan sesi lama ditolak; client tidak bisa mempertahankan role lama |
| AC-RBAC-011 | SEC-011, FR-BKP-001 | ADMIN/operator/publik memanggil endpoint backup/restore langsung | Ditolak; file akun/hash tidak pernah diterima |
| AC-RBAC-012 | SEC-012 | Manipulasi role localStorage/cookie/header dan cache antar akun | Backend tetap memakai aktor server; respons privat tidak dipakai silang |

## CRUD, laporan, dan grafik

| ID | Kebutuhan terkait | Skenario | Hasil wajib |
| --- | --- | --- | --- |
| AC-DATA-001 | FR-DATA-001, FR-DATA-002, FR-DATA-003 | Cari/filter/sort/pagination dengan lebih dari satu halaman per RW | Count dan halaman benar, urutan stabil, scope diterapkan sebelum hitungan |
| AC-DATA-002 | FR-DATA-004, FR-DATA-005 | Buka detail URL langsung dan tambah data valid | Detail benar, ID baru tersimpan sekali, error/permission ditangani tanpa template hilang |
| AC-DATA-003 | FR-DATA-005, FR-DATA-006 | Field kosong, tanggal tidak valid/masa depan, enum salah, RT pecahan, RW tidak sah | 422 per field, input pengguna tetap ada, tidak ada record parsial |
| AC-DATA-004 | FR-DATA-006 | Dua sesi mengedit versi record yang sama | Penulis kedua menerima 409 dan dapat memuat data terkini tanpa menimpa diam-diam |
| AC-DATA-005 | FR-DATA-007 | Batal/hapus konfirmasi dan percobaan mutasi GET | Batal tidak mengubah data; DELETE berizin hanya menghapus target; GET tidak pernah menghapus |
| AC-DATA-006 | FR-DATA-008, FR-DATA-009 | Impor/mutasi lalu buka daftar/detail/dashboard/rekap/chart | Semua tampilan berikutnya memakai hasil terbaru, tidak ada data demo/cache usang |
| AC-DATA-007 | FR-DATA-001, FR-USR-001 | Filter tidak menemukan data dan halaman melewati hasil | Empty state relevan, total benar, navigasi tidak rusak |
| AC-RPT-001 | FR-RPT-001 | Hari sebelum/tepat/setelah ulang tahun dan 29 Februari | Usia cocok dengan EXTRACT(YEAR FROM AGE(reference_date, date_of_birth)) pada PostgreSQL |
| AC-RPT-002 | FR-RPT-002 | Batas usia 0, 2/3, 6/7, 10/11, 18/19, 24/25 serta interval KB | Tidak ada overlap/gap; angka L/P/total benar dan 25+ tidak masuk rekap 0-24 |
| AC-RPT-003 | FR-RPT-001, FR-RPT-004 | Referensi historis/masa depan dan dua tab laporan dengan tanggal berbeda | Setiap request memakai tanggal eksplisit sendiri; record yang belum lahir dikecualikan |
| AC-RPT-004 | FR-RPT-003, FR-RPT-005 | Buka anggota kelompok/gender lalu ekspor | Rincian, jumlah tabel, dan Excel cocok dengan filter, bukan session laporan lain |
| AC-CHART-001 | FR-CHART-001, FR-DASH-001 | Distribusi 0-24 dan 25+ dibandingkan jumlah eligible | Total bar sama dengan dashboard; tidak menganggap total rekap 0-24 sebagai seluruh data |
| AC-CHART-002 | FR-CHART-002, FR-DASH-002 | Filter RW untuk admin/operator dan perbandingan RW | ADMIN/SUPERADMIN dapat ringkasan semua RW; operator tidak menerima data RW lain |
| AC-CHART-003 | FR-CHART-003, FR-DASH-003 | Nol data, hanya satu kategori, tabel alternatif, dan reduced motion | Chart tidak crash/menyesatkan; navigasi tugas berfungsi; nilai dapat dibaca tanpa hover/warna |

Contoh pengujian batas, seluruhnya data sintetis: pada reference_date 2026-11-12, DOB 2023-11-13 masih usia 2 dan DOB 2023-11-12 usia 3. Untuk pengujian tanggal historis, gunakan DOB yang sah pada hari pengisian tetapi setelah reference_date; jangan melemahkan validasi DOB hanya untuk fixture.

## Excel dan restore

| ID | Kebutuhan terkait | Skenario | Hasil wajib |
| --- | --- | --- | --- |
| AC-XLS-001 | XLS-001, XLS-002 | Unduh template dan periksa workbook dengan pembaca XLSX | Sheet1, sembilan header tepat, urutan sama, tidak ada kolom tambahan/data pribadi |
| AC-XLS-002 | XLS-003, XLS-004, XLS-005 | Impor tanggal serial 1900/1904, ISO, NIK teks nol awal, numerik, sel kosong opsional, dan enum | Tanggal tidak bergeser; NIK tidak dikonversi float; warning numerik muncul; status dokumen template default NO |
| AC-XLS-003 | XLS-007, XLS-008 | Impor duplikat dan satu error di baris terakhir | Duplikat tidak di-upsert; acknowledgement wajib; satu error membatalkan seluruh transaksi |
| AC-XLS-004 | XLS-001, XLS-009 | Salah ekstensi/struktur ZIP, formula, ukuran/baris/expanded limit | Ditolak aman tanpa memproses isi sebagai kode; tidak memenuhi memori/runtime tanpa batas |
| AC-XLS-005 | FR-DATA-008, XLS-010 | Ekspor daftar berfilter yang memiliki banyak halaman | Seluruh hasil filter diekspor dalam sembilan kolom, bukan hanya page aktif atau RW lain |
| AC-XLS-006 | FR-RPT-005, XLS-002 | Periksa rekap usia dan KB | A1:F1 merge tanggal, header tepat, P/L/Total di baris 3-5, angka sama dengan API |
| AC-XLS-007 | FR-BKP-001, XLS-002, XLS-005 | Backup/restore anak roundtrip | Sheet Child, dua belas kolom/ejaan parrent/urutan status benar; ID dan nilai domain dipertahankan |
| AC-XLS-008 | SEC-001, SEC-011, XLS-010 | Backup/restore akun roundtrip | Lima kolom, sheet Child, ADMIN ditulis KELURAHAN; bcrypt tetap valid; hash tidak pernah masuk DTO/UI/log |
| AC-XLS-009 | FR-BKP-002, FR-BKP-003 | Preview restore, perubahan dataset setelah preview, password/konfirmasi salah, expiry, preview beda aktor | Tidak ada perubahan sebelum persetujuan valid; dataset berubah memerlukan preview baru |
| AC-XLS-010 | XLS-008, FR-BKP-003 | Gagalkan snapshot atau write di tengah restore; setelah sukses tambah record baru | Kegagalan tidak mengganti sebagian dataset; snapshot gagal membatalkan operasi; sequence tidak bentrok setelah sukses |
| AC-XLS-011 | RBAC-009, FR-BKP-004 | Restore akun tanpa superadmin, uid/hash/role tidak sah atau username/email konflik setelah normalisasi | Ditolak utuh; akun dan hak sebelumnya tetap ada |
| AC-XLS-012 | RBAC-010, SEC-006 | Restore akun dengan uid sama seperti akun sebelum restore | Seluruh sesi/OTP lama invalid; login baru memerlukan ganti password; Redis cleanup gagal tidak mempertahankan sesi lama |
| AC-XLS-013 | XLS-008 | Kirim commit preview bersamaan/double click/retry setelah koneksi putus | Paling banyak satu perubahan; preview terpakai memberi 409 dan tidak mengulang insert/restore |
| AC-XLS-014 | PRD-003 | Workbook operasional setiap jenis dibandingkan source/kontrak | Pengguna operasional menyetujui hasil; pengecualian terdokumentasi dan diselesaikan sebelum rilis |

## Audit dan UI

| ID | Kebutuhan terkait | Skenario | Hasil wajib |
| --- | --- | --- | --- |
| AC-AUDIT-001 | SEC-008, SEC-010 | Mutasi sukses/gagal, perpindahan RW, reset, backup, restore | Aktor/operasi/waktu/hasil akurat; tidak ada audit sukses untuk transaksi gagal |
| AC-AUDIT-002 | SEC-009, FR-BKP-004 | Cari audit/log/error dan periksa akses aktor dihapus/direstore | Riwayat bertahan; password/hash/OTP/NIK/alamat/DOB penuh tidak tercetak |
| AC-UI-001 | UI-001, UI-002, UI-003 | Bandingkan halaman hasil render dengan token/screenshot V3 | Silver Mist, tipografi/spacing dan dock konsisten; top header versi lama tidak kembali |
| AC-UI-002 | UI-004, UI-005 | Loading/error/empty/success/forbidden pada semua form dan daftar | Pesan serta tindakan relevan; input tidak hilang; sukses mengikuti API nyata |
| AC-UI-003 | UI-006 | Capture 320, 390, 768, 1440px dengan konten panjang | Tidak ada overflow body/clipping; tabel scroll lokal; dock tidak menutupi tindakan terakhir |
| AC-UI-004 | UI-007 | Seluruh alur tanpa mouse, zoom, modal/drawer, icon-only dan chart | Fokus, label, trap/Escape/restore focus, kontras, dan tabel alternatif memenuhi spesifikasi |
| AC-UI-005 | UI-008 | Reduced motion dan audit akhir impeccable/antislop | Motion nonesensial dimatikan; bukti audit berupa screenshot dan temuan yang benar-benar diperiksa |

Review UI dilakukan pada hasil render aplikasi, bukan hanya membaca CSS. Arahan skill sudah dipakai untuk spesifikasi; audit aplikasi belum dapat dinyatakan lulus sebelum implementasi tersedia. Loader/demo showcase dan angka contoh bukan bukti integrasi backend.

## Docker, CI/CD, dan pemulihan

| ID | Kebutuhan terkait | Skenario | Hasil wajib |
| --- | --- | --- | --- |
| AC-OPS-001 | TECH-001, TECH-005, OPS-001 | Build bersih dari lockfile dan jalankan image | Web/API dapat start sebagai non-root; tidak memerlukan Python runtime; SHA/digest dapat ditelusuri |
| AC-OPS-002 | OPS-002, OPS-007 | Start stack kandidat pada host dengan aplikasi lama | Database/volume/network aman terpisah, tidak ada reset lama/port PostgreSQL/Redis publik |
| AC-OPS-003 | OPS-003, OPS-005 | Routing Caddy, alias service, health sukses dan dependensi mati | Route menuju versi yang benar; live/ready berbeda; 503 readiness ketika DB/Redis/schema belum siap |
| AC-OPS-004 | OPS-004, OPS-008 | Periksa Docker context, image, workflow log, contoh env, dan batas upload | Tidak ada secret/sampel sensitif/nested .git; semua lapisan memakai batas yang sama |
| AC-OPS-005 | OPS-006 | Migration pada database kosong dan bootstrap sekali, lalu deploy ulang | SUPERADMIN pertama dibuat tanpa kredensial bawaan; deploy ulang tidak mereset/membuat akun ulang |
| AC-OPS-006 | PRD-005 | Push production, push branch lain, pull request, dan dua push production berdekatan | Hanya production deploy; PR tidak mendapat secret deploy; job lama tidak menimpa versi baru |
| AC-OPS-007 | PRD-005 | Pengujian/build/pull/migration/readiness gagal | Tidak diberi status sukses; versi sebelumnya tetap atau dipulihkan sesuai tahap, tanpa menghapus volume |
| AC-OPS-008 | OPS-007 | Rollback pasangan image setelah simulasi kegagalan | Web/API kembali ke pasangan SHA yang sesuai; schema/data tetap dapat digunakan |
| AC-OPS-009 | FR-AUTH-004 | Uji SMTP target dan konfigurasi tidak tersedia | Reset sungguh diterima melalui email uji; kegagalan tidak disamarkan sebagai pengiriman sukses |
| AC-OPS-010 | PRD-005 | Catat hosted Actions, container health, HTTPS dan smoke test setelah deploy | Bukti lingkungan tersimpan tanpa secret; compose config saja tidak dianggap deploy berhasil |

Rollback ke Flask setelah database baru menerima write memerlukan penghentian write dan snapshot/rencana data khusus; tidak diterima sebagai rollback otomatis tanpa dampak.

## Perintah verifikasi target

Perintah ini disiapkan saat scaffold implementasi tersedia; saat PRD ditulis, workspace dan script target belum ada.

```bash
npm ci
npm run typecheck --workspace apps/web
npm run lint --workspace apps/web
npm run build --workspace apps/web
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
npx playwright test
docker compose -f infra/compose.production.yml config --quiet
```

Integration/browser tests harus menggunakan stack pengujian terisolasi dan fixture anonim. Perintah config tidak menguji registry, SSH, migration nyata, atau kesehatan hosted container.

## Definisi selesai

Rilis dapat diterima jika seluruh skenario wajib memiliki bukti lulus, semua role telah diuji, workbook lama diterima, UI diperiksa pada ukuran wajib, dan deployment/rollback diverifikasi pada lingkungan target. Pengujian yang belum dapat dijalankan dicatat sebagai belum diverifikasi beserta alasannya; tidak diganti dengan klaim lulus dari analisis statis.

Paket bukti minimum: commit dan digest image, perintah/hasil checks, laporan uji, screenshot viewport, hasil audit impeccable/antislop, hasil UAT Excel, serta status hosted Actions/health/smoke test tanpa credential atau data pribadi.

## Penerimaan dokumen PRD

Pekerjaan dokumentasi selesai setelah semua file tercantum pada indeks, tautan lokal valid, ID kebutuhan unik, semua role tercakup, kontrak kolom Excel cocok dengan source, dan tidak ada implementasi aplikasi atau klaim hasil pengujian runtime yang dibuat oleh pekerjaan ini.

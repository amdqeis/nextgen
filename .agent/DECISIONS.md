# Decisions

## 2026-11-12: Batas pekerjaan dan data awal

Keputusan: tahap ini hanya menyusun PRD. Target aplikasi baru memakai database kosong yang terpisah dari database lama.

Alasan: pengguna membatasi hasil ke PRD dan memilih mulai database baru. Fitur restore tetap diperlukan untuk penggunaan yang disengaja kemudian.

Alternatif ditolak: mengimplementasikan rebuild pada tahap dokumentasi, migrasi otomatis akun/data lama, atau reset database produksi lama.

## 2026-11-12: Role dan onboarding

Keputusan: KELURAHAN menjadi ADMIN; operator RW1-RW12 memiliki CRUD/impor/ekspor hanya dalam RW sendiri. ADMIN mengelola USER/operator; SUPERADMIN mengelola seluruh role dan backup/restore. Akun dibuat admin dengan password sementara, tanpa registrasi publik.

Alasan: pengguna memilih hierarki ini; scope harus diperiksa backend untuk menghindari pembatasan yang hanya berlaku pada UI/daftar.

Alternatif ditolak: KELURAHAN dan ADMIN sebagai dua role berbeda, registrasi publik, atau operator mengakses seluruh RW.

## 2026-11-12: Kompatibilitas Excel

Keputusan: pertahankan seluruh workbook lama, termasuk lima kolom backup akun dengan bcrypt. Role ADMIN ditulis sebagai KELURAHAN pada backup kompatibel; field parrent dan nama sheet Child tetap dipertahankan.

Alasan: pengguna secara eksplisit memilih kompatibilitas seluruh Excel lama. Metadata baru dilindungi backup operasional database, bukan disisipkan ke kontrak workbook lama.

Alternatif ditolak: hanya mendukung Excel anak/laporan, menghapus backup akun, mengubah urutan/header, atau mengganti hash dengan format yang tidak dapat dibaca aplikasi lama.

## 2026-11-12: Arsitektur dan delivery target

Keputusan: frontend Next.js, API Rust, PostgreSQL, Redis, dan Docker; pipeline production membangun image GHCR lalu deploy Compose melalui SSH pada VPS/Caddy saat ini. Silver Mist V3 menjadi acuan visual dengan branding PAAREDI dan portal login ringkas.

Alasan: mengikuti stack dan pilihan deployment/desain pengguna; API menjadi sumber otorisasi dan aturan data.

Alternatif ditolak: mempertahankan Flask sebagai runtime baru, server deployment baru, pipeline publish image saja, atau mengganti identitas visual yang diberikan.

## 2026-11-20 — Konfigurasi PostgreSQL untuk pengembangan lokal

Pengguna memilih URL PostgreSQL lokal di `.env.example`. Pengembang menentukan kredensial dan database di `.env` agar konfigurasi dapat mengikuti instalasi lokal masing-masing.

Opsi membuat klaster PostgreSQL dari skrip startup dipertimbangkan pada awal pekerjaan. Pilihan akhir menyerahkan penyediaan basis data ke pengembang sesuai permintaan pengguna.

## 2026-11-20 — Valkey untuk pengembangan lokal

Gunakan Valkey pada port Redis yang sudah ditentukan di `.env`. Paket Arch yang terverifikasi dipasang di `~/.local/opt/paaredi-valkey` dan dijalankan sebagai layanan systemd pengguna yang hanya mendengarkan di loopback.

Pemasangan lewat Pacman memerlukan akses sudo. Layanan pengguna membuat Valkey tersedia pada sesi berikutnya tanpa mengubah paket sistem atau menjadikannya tanggung jawab `start.sh`.

## 2026-11-26 — Form langsung pada landing PAAREDI

Pertahankan form login di halaman utama. CTA hero memindahkan fokus ke username, sedangkan tautan pemulihan menggunakan alur reset yang ada.

Susunan panel dari referensi dapat dipakai untuk form, informasi akun petugas, dan bantuan tanpa mengubah alur autentikasi. Opsi modal login yang memerlukan satu klik tambahan tidak dipilih karena PRD menetapkan form langsung.

## 2026-11-26 — Konteks pendataan lintas dashboard dan rekap

Simpan tanggal acuan dan RW terapan pada URL saat berpindah rekap. Akses ke daftar anak membawa RW karena daftar memakai tanggal Jakarta hari ini untuk menghitung usia. Otorisasi cakupan tetap diputuskan server.

Penyimpanan filter di sesi peramban dipertimbangkan. Parameter URL dipilih agar tautan langsung dan refresh mempertahankan konteks yang sama.

## 2026-11-26 — Warna dan komposisi dashboard

Gunakan netral hangat dan navigasi ringkas pada dashboard untuk mengikuti referensi pengguna. Preferensi navigasi yang dipilih petugas tetap berlaku.

Tema aplikasi secara menyeluruh dipertimbangkan. Penyesuaian dibatasi pada dashboard karena referensi yang diminta hanya mencakup halaman tersebut.

## 2026-11-27 — Kepadatan dan feedback portal publik

Gunakan hero penuh lebar dengan satu aset WebP, lalu tempatkan form login dan bantuan di bawahnya. Bingkai luar dan foto yang diulang dipertimbangkan kembali karena menambah jarak visual dan menunda akses ke form.

Status proses ditempatkan pada aksi yang dipilih agar posisi kontrol dan fokus keyboard tetap stabil. Kirim ganda dicegah pada handler.

## 2026-11-27 — Beranda publik terpisah dari login petugas

Gunakan beranda di / dan form masuk di /login. Pisahkan informasi pengunjung dari pekerjaan autentikasi dan simpan tujuan internal saat sesi diperlukan. Pertahankan alias /home serta alihkan tautan status lama ke halaman masuk.

Form pada beranda dipertimbangkan kembali sesuai brief. Ilustrasi aktivitas warga menjadi konteks visual untuk PAAREDI, sedangkan narasi tetap menjelaskan pendataan yang didukung aplikasi.

## 2026-11-27 — Pemulihan sesi mengikuti navigasi aktif

Rute publik tetap dapat dirender saat sesi gagal. Retry mempertahankan rute yang sedang dibuka. Sesi yang berhasil dipulihkan dapat membuka kembali tautan privat awal melalui guard akses yang sama.

Status reset dimiliki setiap kunjungan halaman. Pilihan mengunci navigasi sampai konfirmasi OTP selesai ditolak karena pengguna perlu bisa kembali saat jaringan lambat. Respons tertunda dari kunjungan sebelumnya tidak mengambil alih tujuan pengguna.

Respons 401 hanya dapat menghapus sesi yang tokennya masih aktif. Setelah login merotasi cookie, token lama dibuang agar retry dapat membaca sesi baru. Mengulang POST login dengan token lama ditolak karena cookie dan token sudah berasal dari sesi berbeda.

Pembacaan sesi dari reset dibatalkan saat pengguna meninggalkan halaman. Opsi memeriksa payload saja ditolak karena browser dapat menerapkan header Set-Cookie sebelum aplikasi membaca payload.

## 2026-11-27 — Gerak ilustrasi beranda mengikuti guliran halaman

Parallax memakai CSS `view()` dengan `overflow: clip` pada bingkai ilustrasi. Chromium menunjukkan bahwa `overflow: hidden` membuat bingkai menjadi acuan gulir sendiri sehingga ilustrasi diam saat halaman digulir. Konten tetap terbaca dengan gambar statis saat pengguna mengurangi gerakan atau browser belum mendukung animasi berbasis gulir.

## 2026-11-28 — Garis bawah Masuk saat hover terputus

Gunakan `clip-path` untuk menganimasikan bagian garis yang terlihat. Uji saat kursor keluar di tengah animasi menunjukkan bahwa mengganti `transform-origin` memindahkan garis sekitar 22 px. Dengan batas potong, animasi keluar dimulai tepat dari posisi terakhir. Sentuhan menampilkan garis sejak jari menekan dan membatalkannya jika gestur berubah menjadi guliran.

## 2026-11-28 — Panel Data Anak dan Rekap terpadu

Simpan keadaan panel anak di query URL agar pengguna bisa membuka tautan langsung dan memakai riwayat browser sambil mempertahankan daftar yang sedang disaring. Selama simpan atau hapus, pergantian panel ditahan agar respons tidak diterapkan pada catatan yang berbeda. Rute lama dialihkan setelah guard sesi agar sasaran dari bookmark tetap terbaca saat aplikasi memulihkan sesi.

Gunakan tanggal acuan dan RW yang sama untuk semua bagian Rekap. Setiap bagian dapat mencoba ulang permintaannya sendiri. Grafik per RW mengikuti wewenang dan cakupan API. Distribusi usia memakai satu sumbu dengan gulir mendatar saat ruang terbatas agar tinggi batang selalu dapat dibandingkan pada skala yang sama.

## 2026-11-30: Fidelity impor snapshot anak

Keputusan: jalur restore snapshot anak mempertahankan nilai teks workbook apa adanya dan menerima RT 0 serta tanggal masa depan hanya untuk snapshot. Constraint lokal menerima RT 0; validasi input normal tetap mewajibkan RT positif dan tanggal yang tidak melewati hari ini.

Alasan: salinan lokal harus sama persis dengan workbook backup, yang memuat nilai tersebut dan teks dengan spasi bermakna.

Alternatif ditolak: mengubah nilai sumber, memangkas teks, atau melemahkan validasi untuk input normal.

## 2026-11-30 — Alias loopback HTTP pada verify_origin

Keputusan: `verify_origin` mempertahankan kecocokan eksak `PUBLIC_APP_URL` dan hanya mengizinkan pertukaran host `localhost` dan `127.0.0.1` jika `PUBLIC_APP_URL` adalah origin `http://` loopback dan portnya sama persis; origin `https://` serta domain produksi tetap eksak, dan header `Origin` yang hilang atau asing ditolak dengan 403.

Alasan: browser lokal dapat mengakses dev server melalui `http://localhost:5173` maupun `http://127.0.0.1:5173`, sedangkan perbandingan string eksak sebelumnya menolak salah satunya dengan 403.

Alternatif ditolak: melonggarkan `verify_origin` untuk menerima sembarang `Origin` atau mengubah `PUBLIC_APP_URL` sehingga salah satu origin loopback tetap gagal.

## 2026-11-30 — Umpan balik 401, cadangan ruang error, dan fokus pada LoginPage

Keputusan: penolakan kredensial HTTP 401 di `LoginPage.vue` menampilkan `'Username atau password salah.'` dengan `aria-invalid` serta `aria-describedby="login-feedback"` dan animasi shake pada kedua field kredensial, lalu memfokuskan `#auth-password` untuk percobaan ulang cepat sementara `role="alert"` mengumumkan kesalahan; `.auth-message-space` (`3rem`) dan `.auth-form-error` (`3.25rem`) mencadangkan ruang 2 baris (termasuk penskalaan teks 200% di 320px), `<Transition :css="!submitting">` meniadakan tumpang tindih saat submit, dan `.auth-notice` menyembunyikan outline mount non-keyboard sambil mempertahankan `:focus-visible`.

Alasan: backend mengembalikan 401 seragam agar tidak membocorkan apakah username terdaftar, sehingga copy, ARIA, dan umpan balik gerak harus konsisten pada kedua field tanpa pergeseran layout.

Alternatif ditolak: menampilkan `'Password salah.'` saat `#auth-username` ikut ditandai invalid, atau membiarkan ruang error 1 baris yang menyebabkan tombol `Masuk` dan `h1` bergeser vertikal.

## 2026-11-30 — Rentang rekap usia yang dapat disesuaikan

Keputusan: kelompok usia pada Rekap tetap memiliki bawaan 0–2, 3–6, dan 7–10 tahun, tetapi pengguna dapat menambah, mengubah, dan menghapus kelompok; agregasi kelompok khusus dilakukan di klien dari histogram usia per tahun yang sudah tersedia.

Alasan: pengguna dapat membentuk kelompok sesuai kebutuhan tanpa mengubah API atau meminta histogram ulang hanya karena batas kelompok berubah.

Alternatif ditolak: mengunci kelompok usia ke tiga rentang bawaan atau menambah endpoint server khusus untuk setiap konfigurasi kelompok.

## 2026-11-30 — Satu rentang usia tambahan di Rekap

Grafik dan tabel memakai tiga kelompok bawaan permanen. Pengguna dapat menghitung satu rentang tambahan usia 0–24 dari histogram yang sudah dimuat. Hasil tambahan dipisah karena rentangnya dapat beririsan dengan kelompok bawaan dan tidak boleh mengubah total atau proporsi bawaan. Nilai 25 ke atas tidak ditawarkan sebagai usia presisi karena endpoint menggabungkannya. Editor untuk mengganti semua kelompok dihapus agar tugas ini cukup dengan satu input.

## 2026-12-01 — Angka cakupan beranda publik

Beranda menampilkan 12 RW sesuai cakupan wilayah yang diterima aplikasi. Jumlah akun atau catatan anak tidak digunakan karena aplikasi belum memiliki statistik publik yang terverifikasi untuk angka itu. Gambar beranda bersifat ilustratif, sementara judul, penjelasan, dan tombol tetap berupa teks HTML yang bisa dibaca tanpa gambar.

## 2026-12-01 — Parallax pada lanjutan beranda

Gunakan scroll timeline CSS pada bingkai ilustrasi agar gerak bisa diikuti dan dibalik dengan scroll alami. Hanya gambar yang bergerak agar teks tetap stabil. Tanpa dukungan fitur atau saat reduced motion aktif, bingkai menampilkan gambar statis. Pendekatan ini memakai kembali aset hero dan menghindari listener scroll atau dependensi tambahan.

## 2026-12-01 — Identitas visual beranda pada halaman Masuk

Gunakan kembali ilustrasi, palet dan tipografi beranda di `/login`, dengan panel form warna kertas untuk menjaga keterbacaan. Terapkan gaya melalui stylesheet khusus login agar perubahan tidak bocor ke pemulihan password atau halaman petugas. Di lanskap pendek, dua field boleh berdampingan jika ruang cukup dan kembali satu kolom saat ukuran teks memerlukan ruang lebih besar.

## 2026-12-01 — Redis privat dan pengalihan domain Nextgen

Compose VPS menjalankan Redis pada jaringan internal dengan volume persisten untuk sesi, memakai image Redis yang sudah ditetapkan di Compose produksi. Redis host hanya mendengarkan loopback, sehingga membuka akses dari Docker ke Redis host akan memerlukan perubahan layanan bersama. Caddy memakai pola LearningArrafi dengan pencocokan `/api/*` untuk backend dan rute cadangan untuk frontend. Origin HTTPS Nextgen menjadi nilai produksi `PUBLIC_APP_URL` agar validasi origin dan cookie Secure bekerja melalui domain tersebut.

## 2026-12-01 — Batas sesi Ingat saya

Sesi yang dipilih lewat Ingat saya memakai cookie persisten dan tenggat Redis 30 hari sejak login. Akses berikutnya memakai sisa waktu dari tenggat yang sama agar cookie tetap dapat dipakai setelah browser ditutup dengan batas waktu yang jelas. Sesi reguler memakai cookie sesi browser, dengan batas menganggur 30 menit dan batas total 12 jam di server. Penyimpanan sesi lama tetap dapat dibaca dan pencabutan sesi lewat logout atau perubahan akun tetap berlaku.

## 2026-12-02 — Sesi permanen untuk Ingat saya

Pengguna meminta sesi permanen. Keputusan ini menggantikan durasi 30 hari di atas. Redis menyimpan sesi terautentikasi yang dipilih sampai logout atau pencabutan akses. Karena browser membatasi retensi cookie, API menerbitkan ulang cookie HttpOnly saat memverifikasi sesi yang diingat pada pembukaan aplikasi. Sesi lama yang masih valid dapat beralih melalui akses berikutnya.

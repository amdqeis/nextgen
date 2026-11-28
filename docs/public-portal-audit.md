# Audit portal publik PAAREDI

Audit mencakup beranda `/`, login petugas `/login`, dan pemulihan akun `/forgot-password`. Pemeriksaan alur berlanjut ke tujuan menurut peran, tautan langsung ke data anak, dan logout.

| Temuan awal | Perbaikan | Bukti |
| --- | --- | --- |
| Sesi HTTP 503 menyembunyikan form reset. Retry kembali ke URL pertama. | Rute publik tetap menampilkan form dan navigasi. Retry mempertahankan halaman reset. | Fixture mengembalikan 503, lalu 200. Pengguna dapat meminta kode dan melanjutkan ke OTP pada rute yang sama. |
| Respons OTP yang tertunda dapat mengambil alih navigasi setelah pengguna pergi. | Respons hanya dapat mengubah tampilan dari kunjungan reset yang masih aktif. | Fixture menahan konfirmasi hingga pengguna pergi dan membuka reset kembali. Form kunjungan baru tetap tampil setelah respons lama selesai. |
| Respons OTP 401 dari sesi sebelumnya dapat mengeluarkan pengguna yang baru masuk. | Pembersihan sesi hanya berlaku jika token sesi saat respons sama dengan token saat permintaan dikirim. | Fixture membuktikan sesi baru bertahan setelah menerima 401 lama. HTTP 401 dari sesi aktif tetap mengarahkan pengguna ke halaman masuk. |
| Pembacaan sesi yang tertunda dari reset dapat mengganti cookie setelah pengguna masuk. | Halaman reset membatalkan pembacaan sesi milik kunjungan tersebut saat ditinggalkan. Payload dari sesi lama juga diabaikan. | Fixture menahan respons `Set-Cookie` anonim, memeriksa pembatalan, lalu mengonfirmasi cookie login baru tetap berlaku setelah respons lama dilepas dan dashboard dimuat ulang. |
| Retry login dapat memakai token lama setelah cookie dirotasi dan pembacaan sesi gagal dengan 503. | Setelah login berhasil, token lama dibuang. Retry memuat sesi yang sudah aktif dari cookie. | Fixture mengembalikan 503 setelah satu POST login sukses. Retry melanjutkan ke tautan privat dengan query yang dipertahankan dan hanya satu POST login. |
| Form reset memakai perlakuan visual yang berbeda dan validasi bawaan browser. | Reset memakai header dan gaya portal yang sama, validasi per field, fokus pada input pertama yang gagal, input OTP ringkas, petunjuk password, dan toggle visibilitas. | Chromium memeriksa fokus saat email kosong, kirim ulang, OTP salah, sesi kedaluwarsa, serta kode berawalan nol. |
| Pesan HTTP 401 bersifat umum dan sempat transparan saat muncul. | Login menjelaskan kegagalan pasangan kredensial, menghubungkan pesan dengan input, dan menampilkan alert pada opasitas penuh. | API lokal mengembalikan 401 pada 320 × 568. Fixture pada 320 × 320 mencatat opasitas `1` pada frame pertama, satu shake dalam mode biasa, dan nol shake dalam reduced motion. |
| Kolom pada 768 px sempit dan beranda 320 px melebar sampai 335 px saat teks dibesarkan. | Layout bertumpuk pada lebar tablet yang sempit. Judul dan paragraf membungkus lebih seimbang. Header bisa membungkus saat ruang berkurang. | Chromium memeriksa 320, 390, 768, 1024, dan 1440 px. Zoom browser 200% dan pembesaran ukuran teks 200% tidak menghasilkan overflow horizontal pada ketiga rute, termasuk langkah OTP. |
| Jarak kosong sebelum tombol login, posisi ikon, dan animasi pesan mengganggu hierarki form. | Pesan punya ruang lebih rapat, label dan ikon tombol login dikelompokkan, dan motion memberi umpan balik tanpa menyembunyikan pesan awal. | Ukuran dasar tombol utama diperiksa pada 44 px atau lebih. Chromium mengukur hover `0.97`, press `0.95`, dan reduced motion melalui computed style. |

## Verifikasi

```bash
CHROMIUM_PATH=/usr/bin/chromium PAAREDI_TEST_ORIGIN=http://127.0.0.1:5173 \
  npm run test:e2e -- tests/public-portal.spec.ts
npm run lint
npm run check:contract
npm run check:tokens
npm run build --workspace apps/web
git diff --check
```

Suite Playwright memakai fixture untuk seluruh panggilan API. Login sukses, pengalihan akun dengan password sementara, pembatasan peran, penjagaan tujuan tautan langsung, pengiriman ulang OTP, dan logout diperiksa melalui fixture. Alias publik `/forgot-password/verify` membuka alur reset dan memulai dari permintaan kode jika belum ada challenge. Pemeriksaan terpisah lewat API lokal mengonfirmasi kesiapan layanan, respons login 401, dan penjagaan tautan langsung privat selama belum login.

Sebelas skenario Playwright lulus pada hasil akhir. Lint, pemeriksaan kontrak, pemeriksaan token, build, dan `git diff --check` selesai dengan kode 0. Reviewer Gemini memeriksa 26 render akhir pada run `run_38caa084c71c`, termasuk tampilan normal, validasi, kegagalan sesi, dan pemberitahuan reset berhasil. Form di layar seluler dan tablet berada dekat header. Dua aksi OTP berjajar saat muat dan bertumpuk dengan lebar yang sama pada 320 px.

Verifier independen pada run `run_c7d6441dd401` mengulang uji 401 tertunda, pemulihan login setelah rotasi cookie, dan pembatalan pembacaan sesi saat keluar dari reset. Ia mengonfirmasi cookie baru tetap berlaku setelah dashboard dimuat ulang, termasuk ketika reset dibuka melalui alias verifikasi.

Penerimaan SMTP dari layanan target, penerimaan kode di kotak masuk, dan konfirmasi OTP melalui layanan nyata masih terbuka. Pemeriksaan browser dilakukan di Chromium.

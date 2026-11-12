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

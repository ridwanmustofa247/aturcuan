# Audit Keamanan AturCuan

Tanggal audit: 30 Juli 2026

## Cakupan

Audit mencakup aplikasi Next.js dan API, autentikasi web/mobile, 2FA, RBAC admin,
isolasi workspace, upload, billing/webhook, marketplace OAuth, WhatsApp, cron,
PWA, konfigurasi deployment, secret, dan dependency langsung.

## Temuan yang diperbaiki

### Kritis

- Tanda tangan slip gaji sebelumnya ikut dicerminkan ke `public/uploads` dan
  dapat melewati route privat. File signature kini hanya disimpan di storage
  privat, file lama dimigrasikan saat instalasi/deploy, dan akses diverifikasi
  terhadap workspace pemilik.
- Force logout dan reset password sebelumnya tidak selalu mematikan JWT web.
  Field `User.authVersion` kini diperiksa pada setiap sesi; reset password,
  perubahan kredensial oleh admin, perubahan role, dan force logout menaikkan
  versi serta mencabut seluruh sesi web/mobile.
- App Store Server Notification sebelumnya hanya di-decode tanpa verifikasi
  tanda tangan. Notifikasi dan transaksi Apple kini diverifikasi dengan library
  resmi dan Apple Root CA G2/G3.
- Google Play RTDN sebelumnya menerima push tanpa autentikasi. JWT OIDC Pub/Sub
  kini diverifikasi terhadap Google JWKS, issuer, audience, email service
  account, `email_verified`, dan package Android.

### Tinggi

- Verifikasi 2FA web kini terikat ke JWT browser yang menyelesaikan OTP memakai
  bukti satu-kali. Sesi lain tidak dapat mewarisi hasil 2FA.
- OTP, reset password, dan handoff PWA dibuat sekali pakai secara atomik untuk
  mencegah replay/race.
- Ditambahkan proteksi CSRF berbasis `Origin` dan `Sec-Fetch-Site`, batas request
  3 MiB, serta `Cache-Control: no-store` untuk API/protected pages.
- CSP produksi memakai nonce per request tanpa `unsafe-inline` pada skrip.
  Seluruh halaman dirender request-time agar nonce benar-benar diterapkan ke
  semua skrip Next.js.
- Open redirect PWA ditutup; callback hanya menerima path internal yang
  terkanonisasi.
- Mutasi admin sensitif memerlukan permission sempit, 2FA aktif, sesi yang telah
  diverifikasi, dan grant sensitif yang masih berlaku.
- `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `CRON_SECRET`, webhook toko, dan bypass
  WhatsApp sekarang fail-closed pada konfigurasi production yang lemah/kosong.

### Menengah

- Upload gambar memverifikasi magic bytes, struktur header, dimensi, jumlah
  piksel, dan ukuran; SVG/script dan gambar berkanvas ekstrem ditolak.
- DDL dan raw SQL tidak aman di route payroll dihapus dan diganti Prisma.
- Cron yang mengubah state hanya menerima `POST`.
- Login web/mobile memakai dummy bcrypt untuk mengurangi user enumeration lewat
  timing; password dibatasi maksimal 128 karakter.
- URL redirect pembayaran dibatasi ke host dan path resmi Midtrans; aktivasi plan memerlukan signature,
  order, mata uang, dan nominal yang cocok dengan snapshot checkout server.
- Webhook deployment membatasi body, menolak replay delivery, memvalidasi secret,
  port, dan branch, serta mengunci deploy sampai proses selesai.
- SheetJS npm 0.18.5 diganti dengan rilis resmi 0.20.3 dari CDN otoritatif
  SheetJS.

## Verifikasi

- Prisma Client berhasil dihasilkan.
- TypeScript `tsc --noEmit` lulus.
- 24 file tes / 156 tes lulus.
- ESLint untuk seluruh file hardening baru lulus.
- Build production Next.js lulus tanpa warning.
- Smoke test production:
  - semua tag script memiliki nonce yang sama dengan CSP;
  - tidak ada script tanpa nonce;
  - request mutasi cross-site ditolak `403`;
  - header CSP, `DENY`, `nosniff`, dan COOP terpasang.
- `git diff --check` lulus.

Full lint repository masih memiliki error lama pada komponen web/mobile yang
tidak terkait perubahan audit ini. Error tersebut tidak menghalangi TypeScript,
tes, atau build production.

## Syarat sebelum deploy

1. Backup database dan upload.
2. Isi `NEXTAUTH_URL` dengan origin HTTPS production.
3. Generate `NEXTAUTH_SECRET`, `CRON_SECRET`, dan `WEBHOOK_SECRET` acak minimal
   32 karakter. Jangan memakai nilai contoh.
4. Bila billing Apple aktif, isi `APPLE_APP_STORE_ENVIRONMENT`,
   `APPLE_APP_STORE_APPLE_ID`, dan bundle ID.
5. Bila Google RTDN aktif, isi `GOOGLE_PLAY_PUBSUB_AUDIENCE` dan
   `GOOGLE_PLAY_PUBSUB_SERVICE_ACCOUNT`.
6. Jalankan sync schema agar kolom `User.authVersion` dibuat. Script deploy
   proyek sudah menjalankan `npm run db:push`.
7. Pastikan cron scheduler menggunakan `POST`, bukan `GET`.

## Risiko operasional yang masih harus digate di CI

Saat instalasi terakhir, npm melaporkan 50 advisory untuk keseluruhan monorepo
(web, mobile, dan tooling): 19 moderate, 30 high, dan 1 critical. Permintaan
audit online terperinci ditolak oleh kebijakan lingkungan eksekusi, sehingga
advisory transitif tersebut tidak boleh dianggap sudah selesai hanya dari audit
kode ini. Rilis production harus digate dengan audit dependency terperinci di
CI, memisahkan dependency runtime web dari mobile/tooling, lalu memperbarui atau
memberi pengecualian terdokumentasi hanya setelah memastikan exploitability.

Tidak ada audit yang dapat menjamin keamanan absolut. Perubahan ini menutup
temuan yang dapat direproduksi dari kode, sedangkan secret production, patch
dependency berkelanjutan, backup, TLS/reverse proxy, monitoring, dan respons
insiden tetap merupakan kontrol operasional wajib.

# Dokumentasi Aplikasi Mobile AturCuan

Dokumen ini adalah panduan utama untuk mengembangkan, menjalankan, menguji, dan merilis aplikasi AturCuan untuk Android dan iOS.

## Daftar isi

1. [Ringkasan](#ringkasan)
2. [Status implementasi](#status-implementasi)
3. [Arsitektur](#arsitektur)
4. [Struktur folder](#struktur-folder)
5. [Prasyarat](#prasyarat)
6. [Konfigurasi awal](#konfigurasi-awal)
7. [Konfigurasi environment](#konfigurasi-environment)
8. [Menjalankan aplikasi setiap hari](#menjalankan-aplikasi-setiap-hari)
9. [Pengujian Android Emulator](#pengujian-android-emulator)
10. [Pengujian Android fisik](#pengujian-android-fisik)
11. [Pengujian iPhone](#pengujian-iphone)
12. [EAS Build](#eas-build)
13. [Autentikasi dan keamanan](#autentikasi-dan-keamanan)
14. [Navigasi dan fitur](#navigasi-dan-fitur)
15. [Cache, draf, dan mode offline](#cache-draf-dan-mode-offline)
16. [Idempotensi mutasi](#idempotensi-mutasi)
17. [Billing App Store dan Google Play](#billing-app-store-dan-google-play)
18. [Database mobile](#database-mobile)
19. [Pengujian kode](#pengujian-kode)
20. [Troubleshooting](#troubleshooting)
21. [Checklist rilis](#checklist-rilis)
22. [Referensi resmi](#referensi-resmi)

## Ringkasan

Aplikasi mobile berada di `apps/mobile` dan dibangun menggunakan:

| Komponen             | Teknologi                  |
| -------------------- | -------------------------- |
| Framework            | Expo SDK 54                |
| UI native            | React Native 0.81          |
| React                | React 19.1                 |
| Navigasi             | Expo Router 6              |
| Penyimpanan rahasia  | Expo SecureStore           |
| Cache dan draf lokal | Expo SQLite                |
| App lock             | Expo Local Authentication  |
| Pembelian langganan  | React Native IAP           |
| API/backend          | Next.js di root repository |
| Database server      | PostgreSQL melalui Prisma  |
| Kontrak tipe bersama | `packages/contracts`       |
| Build cloud          | EAS Build                  |
| Update JavaScript    | EAS Update                 |

Aplikasi ini adalah UI React Native asli, bukan WebView. Backend Next.js dan PostgreSQL tetap menjadi sumber data tunggal untuk web dan mobile.

Expo Go dapat dipakai gratis untuk menguji UI, navigasi, login email, transaksi, laporan, cache SQLite, draf, dan koneksi API. Saat runtime mendeteksi Expo Go, aplikasi otomatis tidak memuat modul native in-app purchase.

Pembelian/pemulihan App Store dan Apple Sign In production dinonaktifkan pada mode ini. Gunakan development build untuk menguji integrasi toko, identitas aplikasi final, dan perilaku native yang sama dengan rilis produksi.

## Status implementasi

### Sudah tersedia

- Login email dan kata sandi.
- Pendaftaran akun, verifikasi email melalui alur backend, lupa kata sandi, dan reset kata sandi.
- Tantangan 2FA email.
- Google OAuth ketika client ID telah dikonfigurasi.
- Apple Sign In pada iOS.
- Onboarding dan pemilihan workspace.
- Dashboard.
- Daftar dan form transaksi.
- Rekening dan transfer.
- Kantong alokasi.
- Utang-piutang dan kontak.
- Laporan laba-rugi dan arus kas.
- Profil pengguna/perusahaan, kategori, 2FA, dan daftar perangkat.
- Billing BASIC, PRO, dan BUSINESS melalui App Store/Google Play.
- Cache data terakhir dan draf lokal.
- App lock setelah aplikasi berada di background selama minimal 30 detik.
- Payroll: karyawan, absensi, draft gajian, rincian per karyawan, dan pembayaran dari rekening/kantong.
- Marketplace: ringkasan laba, pesanan, HPP, sinkronisasi, koneksi TikTok Shop, dan pengelolaan toko. Integrasi Shopee masih berstatus segera.
- Bearer token, refresh token berotasi, pencabutan perangkat, dan idempotensi mutasi.

### Belum termasuk rilis pertama

- Invoice, pelanggan, dan produk.
- Stok.
- WhatsApp bot.
- Panel admin.
- Ekspor file dari aplikasi.
- Push notification.

## Arsitektur

```mermaid
flowchart LR
    A["Aplikasi React Native<br/>apps/mobile"] -->|HTTPS + Bearer token| B["Backend Next.js"]
    B --> C["PostgreSQL"]
    A --> D["SecureStore<br/>refresh token + device ID"]
    A --> E["SQLite<br/>cache + draf"]
    A --> F["Apple App Store / Google Play"]
    F -->|verifikasi server| B
    F -->|server notifications / RTDN| B
    B --> G["Entitlement workspace"]
    H["Web Next.js"] -->|cookie session| B
```

Prinsip penting:

- Web tetap menggunakan sesi cookie.
- Mobile menggunakan `Authorization: Bearer <access-token>`.
- Access token hanya disimpan di memori aplikasi.
- Refresh token hanya disimpan di SecureStore.
- Semua otorisasi workspace, role, limit paket, dan feature gate tetap diperiksa server.
- Perangkat tidak pernah menjadi sumber kebenaran status langganan.

## Struktur folder

```text
apps/mobile/
├── app/
│   ├── (auth)/                 # Login, register, reset, 2FA, onboarding
│   ├── (app)/
│   │   ├── (tabs)/             # Beranda, Transaksi, Rekening, Kantong, Lainnya
│   │   ├── transaction-new.tsx
│   │   ├── transfer-new.tsx
│   │   ├── account-new.tsx
│   │   ├── debt-new.tsx
│   │   ├── debts.tsx
│   │   ├── reports.tsx
│   │   ├── payroll.tsx
│   │   ├── payroll-run/[id].tsx
│   │   ├── marketplace.tsx
│   │   ├── settings.tsx
│   │   └── billing.tsx
│   ├── _layout.tsx
│   └── index.tsx
├── src/
│   ├── components/             # Komponen UI bersama
│   ├── hooks/                  # Hook pengambilan data + cache
│   ├── lib/                    # API, config, token, SQLite
│   └── providers/              # Auth dan app lock
├── .env                        # Konfigurasi lokal, tidak dikomit
├── .env.example                # Contoh konfigurasi
├── app.json                    # Identitas aplikasi dan plugin native
├── eas.json                    # Profile development/preview/production
├── babel.config.js             # Babel + Expo Router untuk monorepo
├── metro.config.js             # Metro untuk workspace
└── package.json
```

Komponen backend terkait mobile:

```text
packages/contracts/             # DTO dan tipe lintas web/mobile
src/app/api/mobile/             # Auth, OAuth marketplace, dan verifikasi billing mobile
src/app/api/billing/            # Webhook, notifikasi, dan rekonsiliasi
src/lib/mobile-auth.ts           # Token dan sesi mobile
src/lib/idempotency.ts           # Proteksi mutasi ganda
src/lib/billing/store.ts         # Validasi pembelian Apple/Google
prisma/schema.prisma             # Model database
```

## Prasyarat

### Wajib

- Windows 10/11, macOS, atau Linux.
- Node.js yang kompatibel dengan proyek.
- npm.
- Akun Expo.
- PostgreSQL yang dapat dijangkau backend.
- Repository AturCuan sudah di-clone.

### Untuk Android

- Android Studio jika memakai emulator atau build lokal.
- Android SDK Platform Tools/ADB.
- Android API 35 direkomendasikan untuk emulator yang stabil.
- Perangkat Android fisik bersifat opsional.

### Untuk iOS

- iPhone fisik untuk pengujian perangkat.
- Apple Developer Program tidak diperlukan untuk mode Expo Go terbatas, tetapi tetap diperlukan untuk EAS device build, TestFlight, dan rilis App Store.
- Mac dan Xcode diperlukan jika ingin melakukan build iOS lokal.
- Windows tidak dapat menjalankan iOS Simulator.

### Akun toko sebelum produksi

- Apple Developer dan App Store Connect.
- Google Play Console.
- Google Cloud project untuk OAuth dan Play Developer API.

## Konfigurasi awal

Semua perintah berikut dijalankan dari root repository kecuali dinyatakan lain.

### 1. Instal dependency

```powershell
cd C:\Users\ridwa\.gemini\antigravity\scratch\umkm-finance
npm install
```

Jika PowerShell menolak `npm.ps1`, gunakan:

```powershell
npm.cmd install
```

Jangan mengubah React mobile secara terpisah. Repository sengaja mengunci React 19.1 agar versi `react` sama dengan `react-native-renderer`.

### 2. Siapkan environment mobile

```powershell
Copy-Item apps/mobile/.env.example apps/mobile/.env
```

Isi `apps/mobile/.env` sesuai target pengujian. Lihat [Konfigurasi environment](#konfigurasi-environment).

### 3. Sinkronkan database

Untuk lingkungan development:

```powershell
npm run db:push
```

Perintah ini membuat tabel sesi mobile, identitas sosial, idempotensi, dan billing. Untuk production, tinjau SQL dan gunakan proses migration yang terkontrol sebelum menerapkannya.

Melihat perbedaan tanpa mengubah database:

```powershell
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
```

### 4. Login EAS

```powershell
npx eas-cli@latest login
```

Proyek saat ini sudah terhubung ke:

| Properti        | Nilai                                  |
| --------------- | -------------------------------------- |
| Expo project    | `aturcuan-mobile`                      |
| Owner           | `inovasi-cuan-digital`                 |
| EAS project ID  | `6885626e-bce3-4c1c-8483-abf79f1cd18e` |
| Android package | `com.aturcuan.mobile`                  |
| iOS bundle ID   | `com.aturcuan.mobile`                  |

Jangan menjalankan `eas init` dengan project ID lain kecuali memang ingin memindahkan proyek.

## Konfigurasi environment

### Environment publik aplikasi

File: `apps/mobile/.env`

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
EXPO_PUBLIC_IOS_BUNDLE_ID=com.aturcuan.mobile
```

Semua variabel dengan awalan `EXPO_PUBLIC_` masuk ke bundle aplikasi. Jangan menyimpan private key, password database, secret OAuth, atau service account dalam variabel tersebut.

### Memilih URL backend

| Target                             | Contoh `EXPO_PUBLIC_API_URL` |
| ---------------------------------- | ---------------------------- |
| Android Emulator                   | `http://10.0.2.2:3000`       |
| Android fisik pada Wi-Fi yang sama | `http://192.168.101.7:3000`  |
| iPhone fisik pada Wi-Fi yang sama  | `http://192.168.101.7:3000`  |
| Preview/production                 | `https://app.aturcuan.com`   |

`10.0.2.2` adalah alamat khusus Android Emulator untuk mengakses `localhost` milik PC. Alamat tersebut tidak dapat digunakan pada perangkat fisik.

IP PC dapat berubah ketika berpindah Wi-Fi. Cari IP terbaru dengan:

```powershell
ipconfig
```

Gunakan nilai `IPv4 Address` dari adapter Wi-Fi aktif.

Setelah mengubah `.env`, restart Metro dengan `--clear`. Perubahan URL API tidak membutuhkan build APK baru.

### Environment backend untuk OAuth

Backend menggunakan audience berikut untuk memverifikasi identity token:

```dotenv
GOOGLE_CLIENT_ID=
GOOGLE_ANDROID_CLIENT_ID=
GOOGLE_IOS_CLIENT_ID=
APPLE_IOS_CLIENT_ID=com.aturcuan.mobile
EXPO_PUBLIC_IOS_BUNDLE_ID=com.aturcuan.mobile
```

Client ID publik yang digunakan aplikasi dan audience di backend harus menunjuk pada konfigurasi OAuth yang sama.

Jika Google client ID belum tersedia, layar login tetap berjalan dan menampilkan tombol `Google belum dikonfigurasi`.

#### Menyiapkan Google OAuth

1. Buka Google Cloud Console dan pilih/buat project AturCuan.
2. Konfigurasikan OAuth consent screen.
3. Buat OAuth client Android dengan package `com.aturcuan.mobile` dan SHA-1 sertifikat EAS Android.
4. Buat OAuth client iOS dengan bundle ID `com.aturcuan.mobile`.
5. Buat OAuth client Web untuk audience/backend bila dibutuhkan.
6. Masukkan client ID publik ke `apps/mobile/.env`.
7. Masukkan audience yang sama ke environment backend.
8. Restart Metro dengan `--clear`.

Lihat credential Android EAS dengan:

```powershell
npx eas-cli@latest credentials --platform android
```

Jangan menyalin client secret Google ke `EXPO_PUBLIC_*`.

#### Menyiapkan Apple Sign In

1. Daftarkan App ID `com.aturcuan.mobile` pada Apple Developer.
2. Aktifkan capability **Sign in with Apple**.
3. Pastikan bundle ID pada `app.json`, Apple Developer, dan App Store Connect sama.
4. Isi audience backend `APPLE_IOS_CLIENT_ID`/`EXPO_PUBLIC_IOS_BUNDLE_ID`.
5. Build ulang iOS setelah capability atau plugin native berubah.

### Environment backend untuk billing

```dotenv
APPLE_APP_STORE_ISSUER_ID=
APPLE_APP_STORE_KEY_ID=
APPLE_APP_STORE_PRIVATE_KEY=
APPLE_APP_STORE_ENVIRONMENT=PRODUCTION
APPLE_APP_STORE_APPLE_ID=
APPLE_IOS_BUNDLE_ID=com.aturcuan.mobile

GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=
GOOGLE_PLAY_PACKAGE_NAME=com.aturcuan.mobile
GOOGLE_PLAY_PUBSUB_AUDIENCE=
GOOGLE_PLAY_PUBSUB_SERVICE_ACCOUNT=

MOBILE_IAP_PRODUCT_MAP=
CRON_SECRET=
```

`MOBILE_IAP_PRODUCT_MAP` bersifat opsional. Jika kosong, backend menggunakan enam SKU default yang dijelaskan pada bagian billing.
`APPLE_APP_STORE_APPLE_ID` adalah ID numerik aplikasi dari App Store Connect dan wajib
untuk environment `PRODUCTION`. `GOOGLE_PLAY_PUBSUB_AUDIENCE` harus sama persis dengan
audience OIDC yang dikonfigurasi pada push subscription, sedangkan
`GOOGLE_PLAY_PUBSUB_SERVICE_ACCOUNT` adalah email service account yang diberi izin
mengirim push. Webhook akan menolak request bila salah satu nilai verifikasi ini kosong.

### Environment EAS

Untuk development lokal, `.env` dibaca Metro. Untuk build/preview/production, kelola environment pada dashboard EAS atau EAS CLI sesuai kebutuhan.

Rahasia backend seperti `DATABASE_URL`, private key Apple, dan service account Google tidak dibutuhkan oleh build mobile dan tidak boleh dimasukkan ke bundle aplikasi.

## Menjalankan aplikasi setiap hari

Gunakan dua terminal.

### Terminal 1: backend

```powershell
cd C:\Users\ridwa\.gemini\antigravity\scratch\umkm-finance
npm run dev -- --hostname 0.0.0.0
```

`0.0.0.0` membuat backend dapat dijangkau perangkat lain pada jaringan lokal.

### Terminal 2: Metro

Untuk iPhone melalui Expo Go gratis:

```powershell
cd C:\Users\ridwa\.gemini\antigravity\scratch\umkm-finance\apps\mobile
npm run start:go
```

Untuk development build dengan semua modul native:

```powershell
cd C:\Users\ridwa\.gemini\antigravity\scratch\umkm-finance\apps\mobile
npx expo start --dev-client --clear --lan
```

Perintah berguna saat Metro aktif:

| Tombol   | Fungsi                                 |
| -------- | -------------------------------------- |
| `a`      | Membuka aplikasi pada Android Emulator |
| `r`      | Reload aplikasi                        |
| `j`      | Membuka debugger                       |
| `m`      | Membuka development menu               |
| `Ctrl+C` | Menghentikan Metro                     |

Untuk pemakaian harian, `--clear` tidak wajib. Gunakan `--clear` setelah mengubah dependency, Babel, Metro, `.env`, atau ketika cache bermasalah.

## Pengujian Android Emulator

### Persiapan

1. Buka Android Studio.
2. Buka Device Manager.
3. Buat emulator Android API 35.
4. Jalankan emulator.
5. Pastikan `apps/mobile/.env` berisi:

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000
```

### Instal development build

Jika build sudah ada:

```powershell
cd apps/mobile
npx eas-cli@latest build:run --platform android
```

Pilih build `development` terbaru.

Jika belum ada build:

```powershell
npx eas-cli@latest build --profile development --platform android
npx eas-cli@latest build:run --platform android
```

### Jalankan

1. Jalankan backend.
2. Jalankan Metro.
3. Tekan `a`.
4. Jika launcher development muncul, pilih server yang berakhiran `:8081`.

Android 17 preview pernah menyebabkan crash native pada kombinasi library tertentu. Gunakan Android 15/API 35 untuk baseline pengujian yang lebih stabil.

## Pengujian Android fisik

### Instal APK

1. Buka dashboard Expo.
2. Pilih project `aturcuan-mobile`.
3. Buka menu **Builds**.
4. Pilih build Android `development` terbaru dengan status **Finished**.
5. Klik **Install**.
6. Scan QR menggunakan kamera Android.
7. Download APK.
8. Izinkan browser memasang aplikasi dari sumber tersebut jika diminta.
9. Buka APK dan tekan **Install**.

Profil `development` menggunakan `distribution: internal`, sehingga Android menghasilkan APK yang dapat dipasang langsung. AAB production tidak dapat dipasang langsung.

### Hubungkan ke PC

1. Hubungkan PC dan Android ke Wi-Fi yang sama.
2. Cari IP PC dengan `ipconfig`.
3. Atur `.env`, misalnya:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.101.7:3000
```

4. Jalankan backend pada `0.0.0.0`.
5. Jalankan Metro dengan `--lan`.
6. Buka browser Android dan uji:

```text
http://192.168.101.7:3000
```

Jika web terbuka, aplikasi juga seharusnya dapat mengakses API.

### Windows Firewall

Jika browser Android tidak dapat membuka backend:

1. Buka **Settings → Network & Internet → Wi-Fi**.
2. Pilih jaringan aktif.
3. Atur **Network profile type** menjadi **Private**.
4. Buka **Windows Security → Firewall & network protection**.
5. Izinkan **Node.js JavaScript Runtime** pada jaringan Private.
6. Matikan VPN sementara jika VPN memisahkan jaringan.

Beberapa router mengaktifkan AP/client isolation sehingga perangkat pada Wi-Fi yang sama tidak dapat saling mengakses. Gunakan jaringan lain atau backend HTTPS yang sudah dideploy jika ini terjadi.

### Alternatif USB

Aktifkan Developer Options dan USB debugging pada Android, sambungkan kabel USB, lalu:

```powershell
adb devices
npx expo run:android --device
```

Build lokal dapat memakan waktu dan membutuhkan Android SDK lengkap. EAS APK + LAN biasanya lebih mudah bagi pemula.

## Pengujian iPhone

### Expo Go gratis (mode terbatas)

Mode ini tidak membutuhkan Apple Developer Program dan cocok untuk menguji sebagian besar alur aplikasi pada iPhone fisik.

1. Pasang **Expo Go** dari App Store.
2. Pastikan iPhone dan PC berada pada jaringan lokal yang sama.
3. Atur `apps/mobile/.env` menggunakan IP LAN PC, bukan `localhost`:

```dotenv
EXPO_PUBLIC_API_URL=http://<IP-LAN-PC>:3000
```

4. Jalankan backend seperti pada bagian sebelumnya.
5. Dari folder `apps/mobile`, jalankan:

```powershell
npm run start:go
```

6. Scan QR Metro menggunakan kamera iPhone atau pemindai di Expo Go.
7. Izinkan Expo Go mengakses jaringan lokal saat iOS meminta izin.

Gunakan login email dan kata sandi karena Apple Sign In production memiliki audience bundle aplikasi yang berbeda dari Expo Go.
Layar paket tetap dapat dibuka, tetapi pembelian dan pemulihan App Store diganti dengan pemberitahuan mode Expo Go.

### Keterbatasan pada Windows

- iOS Simulator hanya tersedia pada macOS/Xcode.
- Build iOS lokal tidak dapat dilakukan di Windows.
- EAS dapat melakukan build iOS di cloud.
- Untuk memasang EAS development build pada iPhone atau mengirim TestFlight, diperlukan keanggotaan Apple Developer Program dan provisioning yang sesuai.

### Setelah akun Apple Developer tersedia

```powershell
cd apps/mobile
npx eas-cli@latest device:create
npx eas-cli@latest build --profile development --platform ios
```

Kemudian buka URL instalasi dari iPhone yang sudah terdaftar.

Untuk beta yang lebih menyerupai production:

```powershell
npx eas-cli@latest build --profile production --platform ios
npx eas-cli@latest submit --platform ios
```

Distribusikan melalui TestFlight sebelum rilis publik.

### Koneksi backend lokal

iPhone dan PC harus berada pada Wi-Fi yang sama. Gunakan IP LAN PC pada `EXPO_PUBLIC_API_URL`, bukan `localhost`.

## EAS Build

File `apps/mobile/eas.json` menyediakan tiga profile:

| Profile       | Tujuan                                   | Hasil umum                   |
| ------------- | ---------------------------------------- | ---------------------------- |
| `development` | Coding/debug, Metro, modul native        | APK/dev client internal      |
| `preview`     | QA internal tanpa development menu utama | Build internal               |
| `production`  | Store/TestFlight/Play Console            | AAB Android atau archive iOS |

### Development

```powershell
npx eas-cli@latest build --profile development --platform android
```

Gunakan `--clear-cache` ketika dependency native atau konfigurasi build berubah:

```powershell
npx eas-cli@latest build --profile development --platform android --clear-cache
```

### Preview

```powershell
npx eas-cli@latest build --profile preview --platform android
```

### Production

```powershell
npx eas-cli@latest build --profile production --platform android
npx eas-cli@latest build --profile production --platform ios
```

### Submit

```powershell
npx eas-cli@latest submit --platform android
npx eas-cli@latest submit --platform ios
```

### Kapan harus build ulang?

Build EAS ulang jika:

- Menambah/menghapus library yang memiliki kode native.
- Mengubah plugin pada `app.json`.
- Mengubah permission.
- Mengubah package name/bundle ID.
- Mengubah ikon/splash yang tertanam native.
- Mengubah versi React Native/Expo SDK.

Tidak perlu build ulang jika hanya:

- Mengubah komponen React.
- Mengubah style.
- Mengubah logika JavaScript/TypeScript.
- Mengubah endpoint API pada `.env` saat development.
- Memperbaiki validasi form.

Untuk perubahan JavaScript, restart/reload Metro atau gunakan EAS Update untuk channel yang sesuai.

### EAS Update

EAS Update hanya boleh digunakan untuk perubahan JavaScript/TypeScript dan asset yang kompatibel dengan native runtime yang sudah terpasang.

Contoh development:

```powershell
npx eas-cli@latest update --channel development --message "Perbaikan mobile development"
```

Contoh production:

```powershell
npx eas-cli@latest update --channel production --message "Perbaikan mobile production"
```

`runtimeVersion` memakai kebijakan `appVersion`. Jika native module berubah, naikkan versi aplikasi dan buat build store baru; jangan mengirim perubahan native hanya melalui EAS Update.

## Autentikasi dan keamanan

### Alur login

1. Aplikasi mengirim email/password ke `POST /api/mobile/auth/login`.
2. Backend memvalidasi password dan status verifikasi email.
3. Jika 2FA aktif, backend mengirim challenge 5 menit dan kode email.
4. Setelah berhasil, backend membuat:
   - `DeviceSession`;
   - `MobileAuthSession`;
   - access token 15 menit;
   - refresh token 30 hari.
5. Access token disimpan hanya di memori.
6. Refresh token disimpan di SecureStore.
7. Saat access token kedaluwarsa, aplikasi melakukan refresh otomatis satu kali.
8. Refresh token dirotasi setiap kali digunakan.

### Endpoint autentikasi

| Method | Endpoint                      | Fungsi                   |
| ------ | ----------------------------- | ------------------------ |
| POST   | `/api/mobile/auth/login`      | Login email/password     |
| POST   | `/api/mobile/auth/social`     | Login Google/Apple       |
| POST   | `/api/mobile/auth/two-factor` | Verifikasi challenge 2FA |
| POST   | `/api/mobile/auth/refresh`    | Rotasi refresh token     |
| POST   | `/api/mobile/auth/logout`     | Cabut sesi saat ini      |
| GET    | `/api/mobile/auth/me`         | Profil mobile aktif      |

Alur register/reset masih menggunakan endpoint web bersama:

| Method | Endpoint                    |
| ------ | --------------------------- |
| POST   | `/api/auth/register`        |
| POST   | `/api/auth/forgot-password` |
| POST   | `/api/auth/reset-password`  |
| POST   | `/api/auth/onboarding`      |

### Device session

Setiap permintaan mobile mengirim:

```text
X-AturCuan-Device-ID
X-AturCuan-Device-Name
X-AturCuan-Platform
```

Sesi mobile terhubung ke `DeviceSession`. Ketika pengguna mencabut perangkat dari web atau mobile, access berikutnya dan refresh token perangkat tersebut tidak lagi berlaku.

### App lock

Jika aplikasi berada di background selama minimal 30 detik:

1. Aplikasi berubah menjadi terkunci.
2. Pengguna harus melakukan biometrik atau PIN/passcode perangkat.
3. Jika perangkat tidak memiliki autentikasi lokal yang terdaftar, aplikasi melakukan logout untuk mencegah bypass.

### Logout

Logout:

- Mencabut refresh token di server.
- Menghapus access token dari memori.
- Menghapus refresh token dari SecureStore.
- Menghapus cache dan draf untuk scope pengguna/workspace aktif.

## Navigasi dan fitur

### Tab utama

| Tab       | Route                        | Fungsi                                                    |
| --------- | ---------------------------- | --------------------------------------------------------- |
| Beranda   | `/(app)/(tabs)`              | Ringkasan dashboard periode berjalan                      |
| Transaksi | `/(app)/(tabs)/transactions` | Daftar pemasukan/pengeluaran                              |
| Rekening  | `/(app)/(tabs)/accounts`     | Rekening, saldo, dan akses transfer                       |
| Kantong   | `/(app)/(tabs)/budget`       | Anggaran/kantong alokasi                                  |
| Lainnya   | `/(app)/(tabs)/more`         | Payroll, marketplace, utang, laporan, pengaturan, billing |

### Layar modal/sekunder

| Layar                | Route                     |
| -------------------- | ------------------------- |
| Transaksi baru       | `/(app)/transaction-new`  |
| Transfer baru        | `/(app)/transfer-new`     |
| Rekening baru        | `/(app)/account-new`      |
| Daftar utang-piutang | `/(app)/debts`            |
| Utang-piutang baru   | `/(app)/debt-new`         |
| Laporan              | `/(app)/reports`          |
| Payroll              | `/(app)/payroll`          |
| Rincian gajian       | `/(app)/payroll-run/[id]` |
| Marketplace          | `/(app)/marketplace`      |
| Profil/pengaturan    | `/(app)/settings`         |
| Paket dan langganan  | `/(app)/billing`          |

### Workspace

- Profil mobile membawa `companyId`, role, dan status onboarding.
- Pergantian workspace memanggil `/api/workspaces/switch`.
- Cache lokal dipisahkan menggunakan scope `userId:companyId`.
- Server selalu memvalidasi membership dan role; aplikasi tidak dapat meningkatkan role sendiri.

## Cache, draf, dan mode offline

SQLite lokal menggunakan file:

```text
aturcuan-mobile.db
```

Tabel lokal:

| Tabel           | Isi                                                   |
| --------------- | ----------------------------------------------------- |
| `cache_entries` | Respons terakhir per pengguna/workspace dan cache key |
| `drafts`        | Draf form per pengguna/workspace dan draft key        |

### Cache

`useApiData` melakukan:

1. Membaca cache lokal jika tersedia.
2. Menampilkan data terakhir dan waktu cache.
3. Meminta data terbaru dari server.
4. Menimpa cache setelah permintaan berhasil.

Cache yang tersedia meliputi dashboard, transaksi, rekening, kantong, utang, payroll, marketplace, profil, workspace, perangkat, kategori, laporan, dan billing.

### Draf

Draf tersedia pada:

- Transaksi baru.
- Utang-piutang baru.

Draf hanya berada pada perangkat tersebut dan tidak dianggap transaksi final.

### Mutasi saat offline

Sebelum mutasi, aplikasi memeriksa status jaringan. Jika offline:

- Transaksi final tidak dikirim.
- Transfer tidak dikirim.
- Perubahan data tidak dikirim.
- Pengguna diminta menyimpan form sebagai draf bila tersedia.

Aplikasi belum memiliki antrean background untuk mengeksekusi transaksi otomatis ketika kembali online. Ini disengaja untuk mencegah transaksi keuangan terkirim tanpa konfirmasi terbaru pengguna.

## Idempotensi mutasi

Untuk mutasi dengan access token, aplikasi mengirim:

```text
Idempotency-Key: <UUID>
X-AturCuan-Idempotency-Scope: <METHOD:path>
X-AturCuan-Request-Hash: <SHA-256 body>
```

Backend menyimpan hasil pada `ApiIdempotencyKey`. Retry dengan key dan body yang sama mengembalikan hasil tersimpan tanpa mengeksekusi transaksi kedua kali.

Key yang sama dengan body berbeda harus ditolak.

Idempotensi tidak menggantikan transaction database, validasi saldo, role, limit paket, atau feature gate.

## Billing App Store dan Google Play

### SKU default

| Paket    | Bulanan                     | Tahunan                    |
| -------- | --------------------------- | -------------------------- |
| BASIC    | `aturcuan.basic.monthly`    | `aturcuan.basic.yearly`    |
| PRO      | `aturcuan.pro.monthly`      | `aturcuan.pro.yearly`      |
| BUSINESS | `aturcuan.business.monthly` | `aturcuan.business.yearly` |

Harga dan mata uang harus dibaca dari toko aplikasi. Jangan hard-code harga web ke aplikasi mobile.

### Aturan entitlement

- Sumber entitlement dapat berupa web, Apple, Google, trial, atau manual.
- Paket aktif mengikuti entitlement tertinggi milik OWNER yang masih berlaku.
- Entitlement disinkronkan ke workspace yang dimiliki owner.
- Pembelian tidak boleh dipindahkan diam-diam ke akun AturCuan lain.
- Server selalu memvalidasi transaksi ke Apple/Google.

### Endpoint

| Method | Endpoint                            | Fungsi                                |
| ------ | ----------------------------------- | ------------------------------------- |
| POST   | `/api/mobile/billing/verify`        | Verifikasi transaksi setelah purchase |
| POST   | `/api/mobile/billing/restore`       | Restore dan sinkronkan transaksi      |
| POST   | `/api/billing/apple/notifications`  | App Store Server Notifications V2     |
| POST   | `/api/billing/google/notifications` | Google Play RTDN                      |
| POST   | `/api/billing/cron/reconcile-store` | Rekonsiliasi harian                   |

Cron rekonsiliasi harus mengirim:

```text
x-cron-secret: <CRON_SECRET>
```

### Status yang ditangani

- `PENDING`
- `ACTIVE`
- `CANCELED`
- `REFUNDED`
- `EXPIRED`

### Pengujian Android billing

1. Buat aplikasi dengan package `com.aturcuan.mobile` di Play Console.
2. Buat subscription/base plan untuk semua SKU.
3. Tambahkan akun tester sebagai license tester.
4. Upload build ke Internal Testing.
5. Instal aplikasi melalui Google Play menggunakan akun tester.
6. Uji purchase, pending, cancel, renew, refund, restore, upgrade, dan downgrade.
7. Pastikan Google Play Developer API dan RTDN sudah terhubung ke backend.

APK yang di-sideload tidak selalu merepresentasikan alur billing Play secara lengkap. Gunakan Internal Testing untuk validasi akhir.

### Pengujian iOS billing

1. Buat subscription group dan produk di App Store Connect.
2. Siapkan Sandbox Apple Account.
3. Gunakan TestFlight atau development-signed build.
4. Uji purchase, restore, renewal, billing retry, cancel, refund, dan expired.
5. Pastikan App Store Server Notifications V2 mengarah ke backend HTTPS.

## Database mobile

Model baru:

| Model                 | Fungsi                                 |
| --------------------- | -------------------------------------- |
| `DeviceSession`       | Identitas dan pencabutan perangkat     |
| `MobileAuthSession`   | Refresh session dan rotasi token       |
| `AuthIdentity`        | Hubungan akun Google/Apple dengan user |
| `ApiIdempotencyKey`   | Ledger hasil mutasi                    |
| `BillingEntitlement`  | Entitlement multi-sumber               |
| `BillingWebhookEvent` | Deduplikasi event toko                 |

Jika login memberi pesan generik `Gagal masuk. Silakan coba lagi` setelah kredensial benar, periksa apakah tabel tersebut sudah ada.

Development:

```powershell
npm run db:push
```

Production sebaiknya menggunakan migration yang ditinjau dan dicadangkan sesuai prosedur deployment database.

## Pengujian kode

### TypeScript mobile

```powershell
npm run typecheck --workspace @aturcuan/mobile
```

### Lint mobile

```powershell
npm run lint --workspace @aturcuan/mobile
```

Lint harus mencapai nol error sebelum rilis publik. Beberapa file implementasi awal masih perlu dirapikan dari penggunaan `any` dan aturan hook.

### Unit test backend

Semua test:

```powershell
npm test
```

Test fokus mobile:

```powershell
npx vitest run src/lib/mobile-auth.test.ts src/lib/idempotency.test.ts
```

### Smoke test minimum

Lakukan pada emulator dan minimal satu Android fisik:

1. Register akun.
2. Verifikasi email.
3. Login benar dan login salah.
4. Login akun dengan 2FA.
5. Refresh token setelah access token habis.
6. Logout dan pastikan kembali ke login.
7. Cabut perangkat dari web dan pastikan sesi mobile berhenti.
8. Buat/switch workspace.
9. Tambah rekening.
10. Buat pemasukan dan pengeluaran.
11. Transfer antar-rekening.
12. Buat utang/piutang.
13. Lihat dashboard dan laporan.
14. Matikan jaringan dan pastikan cache tetap tampil.
15. Simpan dan pulihkan draf.
16. Background lebih dari 30 detik dan uji app lock.
17. Ubah profil/logo.
18. Uji role VIEWER/STAFF/ADMIN/OWNER.
19. Uji limit plan.
20. Uji purchase/restore/refund pada lingkungan toko.

### E2E kandidat

Untuk otomatisasi berikutnya, gunakan Maestro atau Detox pada build development/preview. Prioritaskan login, transaksi, transfer, offline draft, app lock, dan switch workspace.

## Troubleshooting

### `No development build ... is installed`

Penyebab: Metro mendeteksi emulator tetapi APK development belum terpasang.

Solusi:

```powershell
npx eas-cli@latest build:run --platform android
```

### Development launcher tampil, tetapi aplikasi tidak terbuka

1. Pastikan Metro aktif.
2. Pilih server `http://<alamat>:8081`.
3. Tekan `r`.
4. Restart:

```powershell
npx expo start --dev-client --clear
```

### `Invalid call ... EXPO_ROUTER_APP_ROOT`

Pastikan `babel.config.js` dan `metro.config.js` tidak dihapus. Keduanya menangani Expo Router pada npm workspace.

Restart Metro dengan cache bersih.

### `NoSuchMethodError` pada `expo-font`

Penyebab: versi `@expo/vector-icons`/`expo-font` tidak sesuai Expo SDK.

Versi proyek dikunci ke:

```text
@expo/vector-icons ^15.0.3
expo-font ~14.0.12
```

Jalankan `npm install`, kemudian build development baru karena ini dependency native.

### Aplikasi langsung tertutup

Ambil log:

```powershell
adb logcat -c
adb shell monkey -p com.aturcuan.mobile -c android.intent.category.LAUNCHER 1
adb logcat -d -b crash
```

Cari `FATAL EXCEPTION`, `SIGSEGV`, atau nama library pada backtrace.

Gunakan Android API 35 jika crash hanya terjadi pada Android preview terbaru.

### Layar hitam

Ambil log:

```powershell
adb logcat -d ReactNativeJS:V AndroidRuntime:E '*:S'
```

Jika muncul versi React tidak cocok, jalankan:

```powershell
npm install
npx expo start --dev-client --clear
```

Repository harus tetap memakai React 19.1 untuk web dan mobile agar Metro tidak mengambil salinan React yang berbeda.

### `androidClientId must be defined`

Google OAuth belum dikonfigurasi. Aplikasi saat ini menonaktifkan tombol Google ketika client ID kosong.

Isi:

```dotenv
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=
GOOGLE_ANDROID_CLIENT_ID=
```

Restart Metro setelah mengubah environment.

### `Network request failed` pada Android fisik

Periksa:

- Jangan gunakan `10.0.2.2`.
- Gunakan IP Wi-Fi PC.
- PC dan ponsel harus pada jaringan sama.
- Backend harus berjalan di `0.0.0.0:3000`.
- Metro harus berjalan dengan `--lan`.
- Windows Firewall harus mengizinkan Node.js.

Uji URL backend dari browser ponsel.

### Login selalu `Gagal masuk`

1. Uji backend berjalan.
2. Pastikan database sudah sinkron:

```powershell
npm run db:push
```

3. Periksa log terminal backend.
4. Pastikan email sudah diverifikasi.
5. Pastikan password benar.

### EAS `project is already linked to a different ID`

Periksa `app.json`:

```json
{
  "expo": {
    "extra": {
      "eas": {
        "projectId": "6885626e-bce3-4c1c-8483-abf79f1cd18e"
      }
    }
  }
}
```

Jangan overwrite dengan project lain tanpa keputusan migrasi.

### EAS build gagal pada install dependencies

Periksa:

- `package-lock.json` sudah terbaru.
- `npm install` berhasil lokal.
- Environment mobile tidak membutuhkan `DATABASE_URL`.
- `prisma.config.ts` tidak memaksa koneksi database saat `prisma generate` di EAS.
- Buka fase **Install dependencies** pada build log.

### EAS build gagal pada Gradle/Kotlin

Gunakan versi plugin bawaan Expo SDK. Jangan memaksa versi Kotlin lama melalui `expo-build-properties` tanpa kebutuhan dan pengujian.

Build ulang:

```powershell
npx eas-cli@latest build --profile development --platform android --clear-cache
```

### Build lama setelah restart komputer

Build EAS tersimpan di cloud. Restart komputer tidak menghapus build.

Instal kembali:

```powershell
npx eas-cli@latest build:run --platform android
```

Metro dan backend perlu dijalankan ulang setelah restart PC.

## Checklist rilis

### Kode dan kualitas

- [ ] TypeScript mobile lulus.
- [ ] Lint mobile nol error.
- [ ] Unit test backend lulus.
- [ ] Smoke test Android emulator lulus.
- [ ] Smoke test Android fisik lulus.
- [ ] Smoke test iPhone fisik lulus.
- [ ] Tidak ada secret dalam `EXPO_PUBLIC_*`.
- [ ] Tidak ada URL localhost/10.0.2.2 pada profile production.

### Backend dan database

- [ ] Migration database ditinjau dan diterapkan.
- [ ] Backup database tersedia.
- [ ] HTTPS aktif.
- [ ] Rate limit login aktif.
- [ ] Token refresh/revoke diuji.
- [ ] Role, membership, plan limit, dan feature gate diuji.
- [ ] Cron rekonsiliasi aktif.

### Android

- [ ] Package `com.aturcuan.mobile` final.
- [ ] Ikon, adaptive icon, splash, dan nama final.
- [ ] Privacy policy tersedia.
- [ ] Data safety form diisi.
- [ ] OAuth SHA/package cocok.
- [ ] Subscription dan base plan aktif.
- [ ] License tester dan Internal Testing lulus.
- [ ] Purchase, pending, cancel, refund, expired, restore diuji.
- [ ] AAB production berhasil.

### iOS

- [ ] Bundle ID `com.aturcuan.mobile` final.
- [ ] Apple Sign In capability aktif.
- [ ] App privacy details diisi.
- [ ] Subscription group dan produk aktif.
- [ ] App Store Server Notifications V2 aktif.
- [ ] Sandbox purchase dan restore lulus.
- [ ] TestFlight internal lulus.
- [ ] Review notes menjelaskan login/billing bila diperlukan.

### Beta dan production

- [ ] Environment `preview` terpisah dari production bila dibutuhkan.
- [ ] TestFlight didistribusikan.
- [ ] Google Play Internal Testing didistribusikan.
- [ ] Crash dan log backend dimonitor.
- [ ] Rollback/update strategy ditetapkan.

## Referensi resmi

- [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/)
- [Menggunakan development build](https://docs.expo.dev/develop/development-builds/use-development-builds/)
- [EAS Build](https://docs.expo.dev/build/introduction/)
- [Internal distribution](https://docs.expo.dev/build/internal-distribution/)
- [Build APK Android](https://docs.expo.dev/build-reference/apk/)
- [Expo authentication](https://docs.expo.dev/guides/authentication/)
- [Expo Updates](https://docs.expo.dev/eas-update/introduction/)
- [React Native IAP](https://github.com/hyochan/react-native-iap)
- [Google Play Billing testing](https://developer.android.com/google/play/billing/test)
- [Google Play billing backend](https://developer.android.com/google/play/billing/backend)
- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [Apple App Store Server Notifications V2](https://developer.apple.com/documentation/AppStoreServerNotifications/App-Store-Server-Notifications-V2)
- [Apple sandbox IAP testing](https://developer.apple.com/documentation/storekit/testing-in-app-purchases-with-sandbox)

---

Terakhir diperbarui: 17 Agustus 2026.

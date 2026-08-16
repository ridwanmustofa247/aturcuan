# AturCuan Mobile

Aplikasi React Native/Expo AturCuan untuk Android dan iOS.

Dokumentasi lengkap tersedia di [`docs/MOBILE.md`](../../docs/MOBILE.md).

## Expo Go (gratis, mode terbatas)

Mode ini tidak memerlukan Apple Developer Program dan otomatis menghindari modul native yang tidak tersedia di Expo Go.

Jalankan backend dari root repository:

```powershell
npm run dev -- --hostname 0.0.0.0
```

Di terminal kedua, jalankan Metro dari folder `apps/mobile`:

```powershell
npm run start:go
```

Buka Expo Go di iPhone lalu scan QR yang muncul. Izinkan akses jaringan lokal jika diminta.

Dalam mode ini, fitur berikut dinonaktifkan:

- Pembelian dan pemulihan langganan App Store.
- Apple Sign In production; gunakan login email dan kata sandi.

UI, navigasi, transaksi, laporan, cache SQLite, dan koneksi backend tetap dapat diuji.

Gunakan URL API berikut sesuai perangkat:

- Android Emulator: `http://10.0.2.2:3000`
- Perangkat fisik: `http://<IP-WIFI-PC>:3000`
- Production: URL backend HTTPS

## Development build

Development build Android dengan seluruh modul native:

```powershell
npx eas-cli@latest build --profile development --platform android
```

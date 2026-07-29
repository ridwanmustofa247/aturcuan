# AturCuan Mobile

Aplikasi React Native/Expo AturCuan untuk Android dan iOS.

Dokumentasi lengkap tersedia di [`docs/MOBILE.md`](../../docs/MOBILE.md).

## Mulai cepat

Jalankan backend dari root repository:

```powershell
npm run dev -- --hostname 0.0.0.0
```

Jalankan Metro dari folder ini:

```powershell
npx expo start --dev-client --lan
```

Gunakan URL API berikut sesuai perangkat:

- Android Emulator: `http://10.0.2.2:3000`
- Perangkat fisik: `http://<IP-WIFI-PC>:3000`
- Production: URL backend HTTPS

Development build Android:

```powershell
npx eas-cli@latest build --profile development --platform android
```

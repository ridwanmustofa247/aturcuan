# Dokumentasi developer AturCuan

Indeks dokumentasi teknis untuk maintenance dan debugging.

| Dokumen | Kapan dibaca |
|---------|----------------|
| [DEVELOPER.md](./DEVELOPER.md) | Memahami arsitektur, auth, plan, domain, env |
| [API.md](./API.md) | Mencari endpoint & kontrak singkat |
| [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) | Bug production / lokal — mulai di sini |

Alur disarankan saat bug masuk:

1. Baca gejala di **TROUBLESHOOTING**
2. Konfirmasi endpoint / kode di **API**
3. Lacak logika domain di **DEVELOPER** + file `src/lib/*` terkait

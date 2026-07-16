# Dokumentasi developer AturCuan

Indeks dokumentasi teknis untuk maintenance dan debugging.

| Dokumen | Kapan dibaca |
|---------|----------------|
| [DEVELOPER.md](./DEVELOPER.md) | Memahami arsitektur, auth, plan, domain, env |
| [API.md](./API.md) | Mencari endpoint & kontrak singkat |
| [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) | Bug production / lokal — mulai di sini |
| [MIGRATE_POSTGRES.md](./MIGRATE_POSTGRES.md) | Cutover SQLite → PostgreSQL |
| [MIGRATE_SUPABASE.md](./MIGRATE_SUPABASE.md) | Cutover Neon → Supabase |
| [DEPLOY_VPS_NEON.md](./DEPLOY_VPS_NEON.md) | Panduan deploy VPS + Postgres (pemula) |

Alur disarankan saat bug masuk:

1. Baca gejala di **TROUBLESHOOTING**
2. Konfirmasi endpoint / kode di **API**
3. Lacak logika domain di **DEVELOPER** + file `src/lib/*` terkait

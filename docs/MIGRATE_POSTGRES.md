# Migrasi SQLite → Neon PostgreSQL

## Status kode

App runtime sudah memakai **PostgreSQL** via `DATABASE_URL` + `@prisma/adapter-pg`.

Skrip migrasi data sudah diverifikasi lokal (semua row count cocok).

## Cutover production (Neon)

1. **Backup** file SQLite production (`prisma/dev.db`) ke mesin lokal, mis.  
   `prisma/backups/dev.db.prod-YYYYMMDD`
2. Buat project di [Neon Console](https://console.neon.tech)
3. Salin **pooled** connection string → set di `.env` lokal dan env hosting:
   ```
   DATABASE_URL=postgresql://...?sslmode=require
   ```
4. Push schema:
   ```bash
   npm run db:push
   ```
5. Copy data (pakai backup production, bukan file lokal kosong):
   ```bash
   npm run db:migrate:sqlite -- --sqlite prisma/backups/dev.db.prod-YYYYMMDD
   ```
6. Deploy app dengan `DATABASE_URL` di hosting
7. Smoke test: login 1–2 user, buka dashboard, cek transaksi
8. Simpan backup SQLite beberapa hari; **jangan** tulis lagi ke SQLite

Checklist cepat:

```bash
npm run db:cutover:checklist
```

Uji migrasi tanpa Neon (Postgres embedded lokal):

```bash
npm run db:verify:migrate
```

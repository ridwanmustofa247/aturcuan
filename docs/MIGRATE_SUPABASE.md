# Migrasi Neon → Supabase (PostgreSQL)

App sudah memakai Prisma + PostgreSQL. Pindah ke Supabase = **ganti host DB**, bukan rewrite ke Supabase Auth/Storage.

## Coba di lokal dulu (disarankan)

Jangan sentuh VPS / production dulu. Buat project Supabase **terpisah** untuk development.

### 1. Buat project Supabase
1. Buka [supabase.com](https://supabase.com) → **New project**
2. Region: **Southeast Asia (Singapore)** kalau ada
3. Simpan database password

### 2. Ambil connection string
**Project Settings → Database → Connection string → URI**

Pilih **Session mode** / pooler port **5432** (bukan Transaction 6543).

Contoh:

```env
DATABASE_URL=postgresql://postgres.YOUR_REF:YOUR_PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require
```

### 3. Backup URL Neon lokal (penting)
Di `.env`, sebelum diganti, salin baris Neon lama ke file cadangan, mis. `.env.neon.bak`, atau comment:

```env
# DATABASE_URL=postgresql://...neon.tech...   # backup Neon lokal
DATABASE_URL=postgresql://...supabase.../postgres?sslmode=require
```

### 4. Sync schema + jalanin app
```powershell
cd C:\Users\ridwa\.gemini\antigravity\scratch\umkm-finance
npx prisma db push
npm run dev
```

Buka http://localhost:3000 — daftar/login user baru (DB masih kosong kecuali kamu import data).

### 5. (Opsional) Isi data uji dari SQLite lokal
Kalau `prisma/dev.db` masih ada dan ingin data lama:

```powershell
npm run db:migrate:sqlite -- --sqlite prisma/dev.db
```

### 6. Kalau ingin balik ke Neon lokal
Kembalikan `DATABASE_URL` dari backup, lalu `npm run dev` lagi. Tidak perlu `db push` ulang kecuali schema berubah.

---

Setelah lokal oke, lanjut cutover production di bawah.

## Persiapan (production)

- [ ] Project Supabase **Prod** (beda dari project lokal)
- [ ] Password database Supabase disimpan aman
- [ ] Akses ke `DATABASE_URL` Neon Prod saat ini (untuk dump)
- [ ] Maintenance singkat (opsional tapi disarankan) supaya tidak ada write di tengah cutover

## Connection string Supabase (untuk Prisma)

Di dashboard Supabase: **Project Settings → Database → Connection string → URI**

Rekomendasi untuk app ini:

1. **Session pooler** (port `5432`) — paling aman untuk Prisma runtime + `db push`
2. Tambahkan `sslmode=require` jika belum ada

Contoh bentuk URL (ganti password & ref):

```env
DATABASE_URL=postgresql://postgres.YOUR_REF:YOUR_PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require&uselibpqcompat=true
```

Alternatif **direct** (host `db.XXXX.supabase.co:5432`) juga bisa untuk migrasi/`db push`.  
Transaction mode (port `6543`) sering bermasalah dengan Prisma migrate — hindari dulu.

Kalau password mengandung `@`, encode jadi `%40` di URL.

---

## TAHAP 1 — Siapkan schema di Supabase (laptop)

Untuk **production cutover**, set sementara di PowerShell (jangan campur dengan `.env` lokal kalau lokal sudah Supabase dev):

```powershell
cd C:\Users\ridwa\.gemini\antigravity\scratch\umkm-finance

$env:DATABASE_URL = "postgresql://postgres.YOUR_REF:YOUR_PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require&uselibpqcompat=true"

npx prisma db push
```

Tunggu sampai schema sync.

---

## TAHAP 2 — Copy data Neon → Supabase

### Opsi A (disarankan): `pg_dump` / `pg_restore`

Butuh [PostgreSQL client tools](https://www.postgresql.org/download/) (`pg_dump`, `pg_restore`) di laptop.

```powershell
# Dump dari Neon (pakai URL Neon Prod yang lama)
pg_dump "$env:NEON_DATABASE_URL" --no-owner --no-acl -F c -f neon-prod.dump

# Restore ke Supabase (URL Supabase Prod dari tahap 1)
pg_restore --no-owner --no-acl --clean --if-exists -d $env:DATABASE_URL neon-prod.dump
```

Kalau `--clean` gagal karena extension/permission, coba tanpa `--clean` setelah DB Supabase masih kosong (hanya hasil `db push`).

### Opsi B: data masih dari SQLite backup production

Kalau masih punya `prisma/backups/dev.db.prod`:

```powershell
$env:DATABASE_URL = "postgresql://...supabase.../postgres?sslmode=require&uselibpqcompat=true"
npx prisma db push
npm run db:migrate:sqlite -- --sqlite prisma/backups/dev.db.prod
```

Pastikan output: `All table counts match.`

### Verifikasi cepat

Di Supabase SQL Editor:

```sql
SELECT COUNT(*) FROM "User";
SELECT COUNT(*) FROM "Transaction";
SELECT COUNT(*) FROM "Company";
```

Bandingkan dengan Neon / catatan sebelumnya.

---

## TAHAP 3 — Cutover VPS

SSH ke VPS:

```bash
cd /var/www/aturcuan
nano .env
```

Ganti baris:

```env
DATABASE_URL=postgresql://postgres.YOUR_REF:YOUR_PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require&uselibpqcompat=true
```

Simpan, lalu deploy ulang supaya kode terbaru ikut (termasuk `deploy.sh` yang sudah terima Supabase):

```bash
bash scripts/deploy.sh
```

atau kalau kode di VPS sudah up-to-date, cukup:

```bash
pm2 restart aturcuan
```

---

## TAHAP 4 — Smoke test

- [ ] Login / Google OAuth
- [ ] Dashboard load
- [ ] Buat 1 transaksi uji
- [ ] Laporan / export (jika plan Pro)
- [ ] Cek row count di Supabase naik sesuai transaksi uji

---

## TAHAP 5 — Setelah stabil

- Simpan Neon 1–3 hari sebagai fallback
- Baru pause / hapus project Neon
- Update `.env` lokal (dev) ke Supabase project **terpisah** kalau perlu, jangan pakai Prod untuk development

---

## Troubleshooting

| Gejala | Cek |
|---|---|
| `deploy.sh` error localhost | Pastikan URL remote Supabase, bukan `127.0.0.1` |
| Timeout / SSL | Pastikan `?sslmode=require` |
| Prisma error di pooler 6543 | Ganti ke session pooler / port 5432 |
| Data kosong setelah deploy | VPS masih pakai URL Neon lama, atau restore belum jalan |
| Auth gagal | `NEXTAUTH_URL` / secret tidak berubah; hanya `DATABASE_URL` yang diganti |

## Yang tidak perlu diganti

- NextAuth, Midtrans, WhatsApp, kode Prisma models
- Tidak wajib pakai Supabase Auth / Storage / JS client — Postgres URL saja cukup

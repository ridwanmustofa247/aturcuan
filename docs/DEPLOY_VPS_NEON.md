# Panduan Deploy AturCuan (VPS + Postgres) — untuk pemula

Panduan ini khusus cutover dari SQLite ke PostgreSQL, lalu update website di VPS.

> Sudah di Neon dan ingin pindah ke **Supabase**? Ikuti [MIGRATE_SUPABASE.md](./MIGRATE_SUPABASE.md) (lebih pendek). Dokumen ini tetap relevan untuk langkah VPS (ganti `DATABASE_URL` + deploy).

Asumsi setup kamu (sesuai repo):
- App di VPS: `/var/www/aturcuan`
- Restart pakai: `pm2` + `scripts/deploy.sh`
- Database lokal (testing) dan Prod **berbeda** (Supabase atau Neon)

---

## Gambaran besar (3 tahap)

```text
1) Laptop  → isi Neon Prod dengan data dari dev.db.prod
2) VPS     → isi DATABASE_URL Neon Prod di .env
3) VPS     → git pull / jalankan deploy.sh
```

Jangan loncat ke tahap 3 sebelum tahap 1 & 2 selesai.

---

## Persiapan yang harus sudah ada

Centang dulu:

- [ ] File `prisma/backups/dev.db.prod` sudah ada di laptop (dari VPS)
- [ ] Project Neon **Prod** sudah dibuat (beda dari Neon lokal)
- [ ] Connection string Neon Prod sudah disalin (pilih **Connection pooling ON**, ada `-pooler`)
- [ ] Kode Postgres sudah ada di GitHub/branch `main` (atau branch yang biasa di-deploy)

---

## TAHAP 1 — Pindahkan data production ke Neon Prod (di laptop)

Buka PowerShell di folder project:

```powershell
cd C:\Users\ridwa\.gemini\antigravity\scratch\umkm-finance
```

### 1A. Set DATABASE_URL sementara ke Neon Prod

**Jangan ubah `.env` lokal** (biarkan tetap Neon testing).

Tempel di PowerShell (ganti dengan string Neon Prod-mu):

```powershell
$env:DATABASE_URL = "postgresql://neondb_owner:PASSWORD@ep-XXXX-pooler....neon.tech/neondb?sslmode=require"
```

Cek cepat (tidak menampilkan password penuh):

```powershell
if ($env:DATABASE_URL) { "DATABASE_URL OK" } else { "BELUM DIISI" }
```

### 1B. Buat tabel di Neon Prod

```powershell
npx prisma db push
```

Tunggu sampai muncul kurang lebih: `Your database is now in sync`.

### 1C. Copy data dari `dev.db.prod`

```powershell
npm run db:migrate:sqlite -- --sqlite prisma/backups/dev.db.prod
```

Harus muncul:

```text
All table counts match.
```

Kalau ada `MISMATCH` / error → **jangan deploy**. Screenshot error-nya dulu.

### 1D. Tutup sesi PowerShell (opsional)

Supaya `$env:DATABASE_URL` Neon Prod tidak “nempel” terus. Tutup terminal, buka lagi. `.env` lokal tetap aman untuk testing.

---

## TAHAP 2 — Isi `DATABASE_URL` di VPS

SSH ke VPS:

```powershell
ssh USER@IP_VPS
```

Masuk folder app:

```bash
cd /var/www/aturcuan
```

Edit `.env` production:

```bash
nano .env
```

Tambah / ganti baris ini (pakai Neon **Prod**, bukan Neon lokal):

```env
DATABASE_URL=postgresql://neondb_owner:PASSWORD@ep-XXXX-pooler....neon.tech/neondb?sslmode=require
```

Pastikan juga masih ada (sesuaikan domainmu):

```env
NEXTAUTH_URL=https://domain-kamu.com
NEXTAUTH_SECRET=...
```

Simpan di nano: `Ctrl+O` → Enter → `Ctrl+X`.

---

## TAHAP 3 — Deploy kode di VPS

### Opsi A — Pakai skrip (disarankan)

Masih di VPS, folder `/var/www/aturcuan`:

```bash
bash scripts/deploy.sh
```

Skrip ini akan:
1. `git fetch` + ambil kode terbaru
2. `npm install`
3. `prisma db push`
4. `npm run build`
5. restart `pm2` (`aturcuan` di port `3001`)

### Opsi B — Manual (kalau skrip gagal)

```bash
cd /var/www/aturcuan
git fetch origin
git reset --hard origin/main
npm install
npm run db:push
rm -rf .next
npm run build
pm2 restart aturcuan
# atau jika belum ada proses:
# pm2 start ./node_modules/next/dist/bin/next --name aturcuan -- start -p 3001
pm2 save
```

---

## TAHAP 4 — Cek berhasil atau tidak

1. Buka website production di browser
2. Login pakai akun **user live** (bukan hanya akun testing lokal)
3. Cek dashboard / transaksi masih ada
4. Di Neon Prod → Tables / SQL Editor:
   ```sql
   SELECT COUNT(*) FROM "User";
   ```

Cek log kalau error:

```bash
pm2 logs aturcuan --lines 100
```

---

### Kalau `db push` masih ke `localhost:5432`

Artinya `DATABASE_URL` tidak terbaca. Cek di VPS:

```bash
cd /var/www/aturcuan
pwd
ls -la .env
grep DATABASE_URL .env
```

Pastikan:
- File-nya benar-benar `.env` (bukan `.env.local` / `.env.example`)
- Satu baris, **tanpa spasi** di sekitar `=`
- Tidak ada tanda kutip aneh / baris terpotong
- URL mengandung `neon.tech` dan `-pooler`

Contoh benar:
```env
DATABASE_URL=postgresql://neondb_owner:PASSWORD@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
```

Lalu:
```bash
# pastikan kode terbaru (perbaikan prisma.config) sudah di Git
git pull
bash scripts/deploy.sh
```

Di log harus muncul host `....neon.tech`, bukan `localhost:5432`.

---

| Salah | Benar |
|------|--------|
| Deploy dulu, database belakangan | Isi Neon Prod dulu, baru deploy |
| Neon lokal = Neon Prod | Pisah. Lokal testing, Prod untuk VPS |
| Hanya `git pull` | Harus + `DATABASE_URL` + `npm install` + build/restart |
| Migrasi `prisma/dev.db` lokal ke Prod | Pakai `prisma/backups/dev.db.prod` |

---

## Checklist cepat (cetak mental)

1. [ ] Migrasi `dev.db.prod` → Neon Prod (`db push` + `db:migrate:sqlite`) → counts match  
2. [ ] VPS `.env` punya `DATABASE_URL` Neon Prod  
3. [ ] Kode Postgres sudah di `main` (Git)  
4. [ ] `bash scripts/deploy.sh` di VPS  
5. [ ] Login user live OK  

---

## Butuh bantuan Agent

Kalau tahap 1 mau dijalankan oleh Agent:
1. Switch ke Agent mode
2. Set dulu di chat: “Neon Prod URL sudah siap” (atau tempel URL)
3. Minta: migrasi `prisma/backups/dev.db.prod` ke Neon Prod

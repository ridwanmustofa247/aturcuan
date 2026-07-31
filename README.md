# AturCuan (umkm-finance)

Aplikasi keuangan UMKM berbasis web: pencatatan kas, rekening, kantong alokasi, laporan, utang/piutang, tim, dan langganan.

## Stack singkat

- **Next.js 16** (App Router) + **React 19** + TypeScript
- **Prisma 7** + **PostgreSQL** (Supabase / Neon via `DATABASE_URL`)
- **Valkey** (opsional, cache agregat maksimal 30 detik)
- **TanStack Query** (cache memori di browser)
- **NextAuth v4** (Credentials + Google)
- **Midtrans hosted checkout** (billing)
- **Nodemailer** (SMTP email)

> Perhatian: Next.js di repo ini mungkin berbeda dari versi lama. Baca `AGENTS.md` dan docs di `node_modules/next/dist/docs/` sebelum mengubah pola framework.

## Mulai lokal

```bash
cp .env.example .env
# isi minimal: DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL=http://localhost:3000

npm install
npm run db:push
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000).

Opsional agar fitur lengkap jalan: Google OAuth, SMTP, Midtrans (lihat `.env.example`).

### Migrasi data dari SQLite (cutover)

1. Backup file SQLite production (`prisma/dev.db`) ke `prisma/backups/`.
2. Buat database Supabase (atau Neon) dan set `DATABASE_URL` (`sslmode=require`; Supabase: session pooler port 5432).
3. `npm run db:push`
4. `npm run db:migrate:sqlite -- --sqlite path/ke/dev.db`
5. Deploy app dengan `DATABASE_URL` di hosting; jangan tulis lagi ke SQLite.

Pindah Neon → Supabase: lihat [docs/MIGRATE_SUPABASE.md](./docs/MIGRATE_SUPABASE.md).

## Skrip

| Perintah | Fungsi |
|----------|--------|
| `npm run dev` | Dev server |
| `npm run build` / `start` | Production build & serve |
| `npm run lint` | ESLint |
| `npm run test` | Unit test |
| `npm run cache:check` | Uji koneksi dan izin Valkey |
| `npm run db:push` | Sync schema Prisma → PostgreSQL |
| `npm run db:migrate:sqlite` | Copy data SQLite → PostgreSQL |
| `npm run db:cutover:checklist` | Cetak checklist cutover Postgres |
| `npm run db:verify:migrate` | Uji migrasi ke Postgres lokal (embedded) |
| `npm install` | Install + `prisma generate` (postinstall) |

## Dokumentasi developer

Saat ada bug atau onboarding engineer baru, mulai dari sini:

| Dokumen | Isi |
|---------|-----|
| [docs/DEVELOPER.md](./docs/DEVELOPER.md) | Arsitektur, domain, auth, plan, env, alur fitur |
| [docs/API.md](./docs/API.md) | Peta endpoint API |
| [docs/TROUBLESHOOTING.md](./docs/TROUBLESHOOTING.md) | Playbook bug (gejala → cek → perbaikan) |
| [docs/MIGRATE_POSTGRES.md](./docs/MIGRATE_POSTGRES.md) | Cutover SQLite → Postgres |
| [docs/MIGRATE_SUPABASE.md](./docs/MIGRATE_SUPABASE.md) | Cutover Neon → Supabase |
| [docs/DEPLOY_VPS_NEON.md](./docs/DEPLOY_VPS_NEON.md) | Deploy VPS + Postgres (langkah pemula) |
| [docs/CACHING.md](./docs/CACHING.md) | Arsitektur cache + pemasangan Valkey di VPS |

## Struktur singkat

```
src/app/(auth)        → login, register, onboarding, verify email
src/app/(dashboard)   → aplikasi utama (setelah login + punya workspace)
src/app/(admin)       → panel super admin
src/app/api           → Route Handlers
src/lib               → domain logic (auth, subscription, accounts, debts, …)
prisma/schema.prisma  → model data
docs/                 → dokumentasi developer
```

## Lisensi

Private (`package.json`).

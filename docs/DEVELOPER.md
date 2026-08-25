# AturCuan — Developer Handbook

Dokumentasi ini untuk developer yang mengerjakan atau men-debug AturCuan (`umkm-finance`).

Dokumen terkait:

- [API.md](./API.md) — peta endpoint
- [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) — playbook bug
- [MIGRATE_POSTGRES.md](./MIGRATE_POSTGRES.md) — cutover SQLite → Postgres
- [MIGRATE_SUPABASE.md](./MIGRATE_SUPABASE.md) — cutover Neon → Supabase

---

## 1. Ringkasan produk

AturCuan adalah aplikasi keuangan untuk UMKM / individu:

- Catat **pemasukan** & **pengeluaran**
- Kelola **rekening** + transfer
- **Kantong alokasi** (anggaran virtual dari omzet)
- **Utang & piutang** + kontak (Pro/Business)
- **Laporan**, **billing**, **anggota tim**, **multi-workspace**
- Panel **super admin**

Nama package: `umkm-finance`. Brand UI: **AturCuan**.

---

## 2. Stack teknologi

| Area | Teknologi | Lokasi utama |
|------|-----------|--------------|
| Framework | Next.js 16.2 (App Router) | `package.json`, `next.config.ts` |
| UI | React 19, `globals.css` | `src/app/globals.css` |
| Auth | NextAuth v4 (JWT) | `src/lib/auth.ts` |
| DB | Prisma 7 + PostgreSQL (Supabase/Neon) | `prisma/schema.prisma`, `DATABASE_URL` |
| Email | Nodemailer | `src/lib/email-verification.ts` |
| Pembayaran | Midtrans hosted checkout | `src/lib/billing/midtrans.ts` |
| Charts / export | recharts, jspdf, xlsx | halaman reports / dashboard |

**Catatan Next.js:** lihat `AGENTS.md`. Jangan asumsi API Next lama; cek `node_modules/next/dist/docs/` bila ragu.

**Database:** `DATABASE_URL` (PostgreSQL) di `.env` / hosting env. Runtime lewat `@prisma/adapter-pg` di `src/lib/prisma.ts`. Migrasi dari SQLite: `npm run db:migrate:sqlite`.

---

## 3. Struktur direktori

```
umkm-finance/
├── prisma/
│   ├── schema.prisma
│   ├── seed.js                 # demo user (belum ada npm script seed)
│   └── backups/                # backup SQLite (gitignored)
├── public/uploads/logos/       # upload logo perusahaan
├── scripts/                    # migrate-sqlite-to-postgres.js + helper ops
├── docs/                       # dokumentasi (folder ini)
├── src/
│   ├── app/
│   │   ├── page.tsx            # landing
│   │   ├── (auth)/             # login, register, forgot-password, verify-email, onboarding
│   │   ├── (dashboard)/        # app utama + layout gate auth
│   │   ├── (admin)/            # /admin (super admin)
│   │   ├── api/                # Route Handlers
│   │   └── privacy|terms|…     # halaman legal
│   ├── components/
│   └── lib/                    # business logic
├── .env.example
└── package.json
```

### Route groups

| Group | Path contoh | Gate |
|-------|-------------|------|
| Public | `/`, `/privacy`, `/terms` | — |
| `(auth)` | `/login`, `/register`, `/onboarding` | unauthenticated / tanpa company |
| `(dashboard)` | `/dashboard`, `/income`, … | session + `companyId` |
| `(admin)` | `/admin` | `isSuperAdmin` |

Layout dashboard: `src/app/(dashboard)/layout.tsx`  
→ redirect login jika unauthenticated  
→ redirect `/onboarding` jika belum punya `companyId`

---

## 4. Model data inti (`prisma/schema.prisma`)

Entitas penting:

| Model | Fungsi |
|-------|--------|
| `User` | Akun login (password opsional untuk Google) |
| `Company` | Workspace (`INDIVIDUAL` / `BUSINESS`) |
| `Member` | Relasi user↔company + `role` |
| `Subscription` | Plan per company (1:1) |
| `Account` | Rekening kas/bank/ewallet |
| `AccountGroup` | Grup tampilan rekening (opsional); saldo grup = Σ anggota; terpisah dari kantong |
| `Category` | Kategori transaksi |
| `Transaction` | Pemasukan / pengeluaran |
| `AccountTransfer` | Transfer antar rekening |
| `AllocationCategory` + `BudgetAllocation` + `AllocationLedger` | Kantong: `sharePercent` tampilan + ledger income |
| `AllocationGroup` | Grup tampilan kantong (opsional); Σ saldo di UI; terpisah dari `%` alokasi |
| `Contact` + `Debt` + `DebtPayment` | Utang/piutang |
| `WhatsAppLink` | Pairing nomor WA → user + company |
| `WhatsAppSession` | Draft percakapan (konfirmasi / klarifikasi) |

### Rekening vs kantong (model sederhana)

| Konsep | Aturan |
|--------|--------|
| Rekening | Uang nyata (`initialBalance` + transaksi ± transfer) |
| Grup rekening | Tampilan saja (`Account.accountGroupId`); Σ saldo di UI `/accounts`; tidak mempengaruhi alokasi |
| Saldo tampilan kantong | Pecah by `%` income di antara kantong **satu rekening**; 1:1 = 100% rekening |
| % income | `BudgetAllocation.percentage` — income + bobot tampilan + saran transfer multi-rekening |
| Tautan | Setiap kantong USER wajib `accountId` |
| Bootstrap | Rekening & kantong **kosong**; setup di `/setup` |

Kantong `UNALLOCATED` legacy disembunyikan; tidak dipakai untuk saldo awal.

`Member` unique: `[userId, companyId]`.

---

## 5. Auth & session

**File:** `src/lib/auth.ts`  
**Route:** `src/app/api/auth/[...nextauth]/route.ts`  
**Strategy:** JWT, maxAge 30 hari.

### Provider

1. **Credentials** — email + password (bcrypt). Butuh email terverifikasi.
2. **Google** — buat user tanpa password; verifikasi email otomatis; workspace dibuat di onboarding jika belum ada.

### Alur register credentials

1. `POST /api/auth/register` → user + workspace (biasanya `INDIVIDUAL`) + token verifikasi
2. User verifikasi email (`/verify-email`)
3. Login → masuk dashboard

### Alur Google

1. Login Google → user dibuat tanpa company (jika baru)
2. Layout dashboard redirect → `/onboarding`
3. `POST /api/auth/onboarding` → buat workspace pertama

### Role

**Platform:** `User.isSuperAdmin` (dari `SUPER_ADMIN_EMAILS` saat login).

**Workspace (`Member.role`):**

| Role | Kemampuan utama |
|------|-----------------|
| `OWNER` | Billing, trial, undang Admin, hapus anggota |
| `ADMIN` | Edit perusahaan, undang Staff/Viewer |
| `STAFF` | Input data (default undangan) |
| `VIEWER` | Fokus lihat (penegakan role di API belum menyeluruh) |

### Field session penting

```
id, name, email, image
companyId, companyName, companyLogo, accountType, role
isSuperAdmin
plan, effectivePlan, planLabel
subscriptionStatus, trialEndsAt, trialDaysRemaining
```

`effectivePlan` dihitung dari DB lewat `resolveEffectivePlan()` — **bukan selalu sama dengan `plan` tersimpan**.

Ganti workspace: `POST /api/workspaces/switch` lalu `session.update()`.

---

## 6. Langganan & feature gating

**Sumber kebenaran limit:** `src/lib/subscription/plans.ts`  
**Efektif plan:** `src/lib/subscription/trial.ts` → `resolveEffectivePlan`  
**Enforce API:** `src/lib/subscription/enforce.ts` → `requireFeature`, `require*Limit`, `subscriptionError` (403)

### Plan

| | FREE | PRO | BUSINESS |
|--|------|-----|----------|
| Harga / bln | 0 | Rp 35.000 | Rp 199.000 |
| Transaksi / bln | 100 | ∞ | ∞ |
| Rekening | 2 | 10 | ∞ |
| Anggota | 1 | 2 | ∞ |
| Kategori custom | 4 | ∞ | ∞ |
| Kantong alokasi | 3 | 5 | ∞ |
| Workspace owned | 1 | 1 | 3 |
| Periode dashboard custom | ✗ | ✓ | ✓ |
| Export laporan | ✗ (UI) | ✓ | ✓ |
| Tipe akun BUSINESS | ✗ | ✓ | ✓ |
| Logo branding | ✗ | ✓ | ✓ |
| **Utang & piutang** | ✗ | ✓ | ✓ |

Feature flag contoh: `debts`, `export_reports`, `company_branding`, …

### Trial

- 30 hari Pro: `POST /api/billing/trial` (OWNER)
- Sekali pakai (`trialUsedAt`)
- Cron expire: `POST /api/billing/cron/expire-trials` + header `x-cron-secret: CRON_SECRET`

### Midtrans hosted checkout

1. OWNER `POST /api/billing/checkout` → URL hosted checkout
2. Client redirect penuh ke halaman pembayaran Midtrans
3. Webhook `POST /api/billing/webhook` (dan/atau `POST /api/billing/confirm` setelah kembali dari Midtrans) → ACTIVE + `currentPeriodEnd`
4. Entitlement owner di-sync ke semua workspace owned (`syncOwnerEntitlementToOwnedWorkspaces`)

Billing bersifat **per owner**, bukan per workspace secara terisolasi.

---

## 7. Domain fitur (di mana kodenya)

| Fitur | Page | API / lib |
|-------|------|-----------|
| Dashboard | `(dashboard)/dashboard` | `api/dashboard`, `lib/dashboard-data.ts` |
| Pemasukan / pengeluaran | `/income`, `/expenses` | `api/transactions`, kuota transaksi |
| Rekening | `/accounts` | `api/accounts`, `api/transfers`, `lib/accounts.ts` |
| Kantong alokasi | `/budget` | `api/budget`, `lib/allocation-pockets.ts` |
| Utang/piutang | `/debts` | `api/debts`, `api/contacts`, feature `debts` |
| Laporan | `/reports` | `api/reports` (export gate di UI) |
| Settings | `/settings` | company, categories, members, WhatsApp link |
| Billing | `/billing` | `api/billing/*` |
| Admin | `/admin` | `api/admin/*` |
| WhatsApp bot | (chat) | `api/whatsapp/webhook`, `lib/whatsapp/*` |

### WhatsApp + AI (ringkas)

- User link nomor di **Pengaturan → WhatsApp** (QR / tautan `wa.me` dengan kode 6 digit).
- User kirim `DAFTAR 123456` ke nomor Cloud API (user-initiated = gratis).
- Pesan masuk → webhook → Gemini parse → draft → konfirmasi YA → `createTransaction` (sama seperti form web).
- Tanpa `GEMINI_API_KEY`, bot tetap jalan dengan heuristic parser terbatas.

### Utang / piutang (ringkas)

- Hanya `effectivePlan` Pro/Business
- Mencatat kewajiban (belum gerak kas)
- Pelunasan (`DebtPayment`) wajib pilih rekening → create `Transaction` + update saldo alokasi
- Kontak di-gate dengan feature yang sama

### Anggota (ringkas)

- `POST /api/members`: undang by email
- User baru → password sementara acak + email undangan
- User lama → jadi member, email undangan tanpa password baru
- Jika SMTP gagal → password sementara bisa dikembalikan di response untuk ditampilkan di UI

---

## 8. Modul `src/lib` penting

| File | Tanggung jawab |
|------|----------------|
| `auth.ts` | NextAuth + hydrate session |
| `prisma.ts` | Client PostgreSQL + `@prisma/adapter-pg` |
| `bootstrap-company.ts` | Buat workspace, kategori default, Google user |
| `email-verification.ts` | SMTP, From/Gmail fix, verifikasi email |
| `password-reset.ts` | Kode reset password |
| `subscription/*` | Plan, trial, enforce, sync entitlement |
| `billing/midtrans.ts` | Midtrans hosted checkout + verifikasi signature/status |
| `accounts.ts` | Hitung saldo rekening (+ metadata grup) |
| `account-groups.ts` | Membership grup tampilan rekening |
| `allocation-pockets.ts` | Tampilan saldo (share × rekening) + ledger income/expense |
| `debts.ts` | Status/sisa utang-piutang |
| `dashboard-data.ts` | Agregasi dashboard |
| `admin.ts` | Super admin check |
| `site-config.ts` | Info bisnis dari env |
| `transactions/create.ts` | Shared create transaksi (+ ledger) |
| `whatsapp/*` | Cloud API client, Gemini parse, bot, session |

---

## 9. Environment variables

Salin dari `.env.example`. Minimal lokal:

```env
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=<random-kuat>
```

| Variabel | Wajib? | Keterangan |
|----------|--------|------------|
| `NEXTAUTH_*` | Ya | Auth |
| `GOOGLE_*` | Opsional | Login Google |
| `SUPER_ADMIN_EMAILS` | Opsional | Email admin (koma) |
| `SMTP_*` | Prod: ya | Email verifikasi / undangan / reset |
| `MIDTRANS_SERVER_KEY` / `MIDTRANS_IS_PRODUCTION` | Opsional | Billing (Midtrans hosted checkout) |
| `CRON_SECRET` | Prod: ya | Expire trial |
| `BUSINESS_*` | Disarankan | Legal/kontak bisnis |
| `WHATSAPP_TOKEN` | Opsional | Cloud API access token |
| `WHATSAPP_PHONE_NUMBER_ID` | Opsional | ID nomor pengirim bot |
| `WHATSAPP_VERIFY_TOKEN` | Opsional | Verifikasi webhook Meta |
| `WHATSAPP_APP_SECRET` | Opsional (prod: ya) | Signature `X-Hub-Signature-256` |
| `GEMINI_API_KEY` | Opsional | Parse bahasa bebas chatbot |
| `GEMINI_MODEL` | Opsional | Default `gemini-2.0-flash` |
| `MARKETPLACE_ENCRYPTION_KEY` | Marketplace: ya | Base64 dari 32 byte untuk AES-256-GCM |
| `SHOPEE_BETA_ACCESS_EMAILS` | Opsional | Email tester/reviewer Shopee beta, dipisahkan koma |
| `SHOPEE_PARTNER_*` | Shopee: ya | Partner ID/key dari Open Platform |
| `SHOPEE_API_BASE_URL` | Shopee: ya | Host API sesuai region/aplikasi |
| `TIKTOK_SHOP_APP_*`, `TIKTOK_SHOP_SERVICE_ID` | TikTok Shop: ya | App key/secret dan Service ID Custom Service |
| `TIKTOK_SHOP_API_BASE_URL` | Opsional | Default `https://open-api.tiktokglobalshop.com` |
| `TIKTOK_SHOP_AUTHORIZATION_URL` | Opsional | Default non-US `https://services.tiktokshop.com/open/authorize` |
| `TIKTOK_SHOP_AUTH_BASE_URL` | Opsional | Default token host `https://auth.tiktok-shops.com` |

**SMTP Gmail:**

- Pakai App Password
- `SMTP_FROM` harus email yang sama dengan `SMTP_USER`
- Password app: spasi di strip otomatis di kode
- Production sebaiknya domain sendiri + SPF/DKIM/DMARC (Resend/SES), bukan Gmail pribadi

---

## 10. Menjalankan & migrasi

```bash
npm install
npm run db:push
npm run dev
```

Setelah ubah `schema.prisma` → selalu `npm run db:push` (atau generate client).

Cron marketplace menjalankan `POST /api/marketplace/cron/sync` dengan header
`x-cron-secret`. Sinkronisasi menggunakan backfill 90 hari, cursor pagination,
idempotent upsert, dan webhook raw-body signature. Shopee Ads serta TikTok API
for Business memerlukan approval/scope terpisah; konfigurasi report path hanya
diaktifkan setelah endpoint tersedia untuk aplikasi partner.

Seed demo (`prisma/seed.js`, user contoh `demo@aturcuan.com`) **belum** terhubung ke npm script — jalankan manual jika perlu.

---

## 11. Prinsip debug cepat

1. Cek **gejala UI** vs **response API** (Network tab / log server).
2. Cek **session**: `companyId`, `role`, `effectivePlan` (bisa berbeda dari badge plan tersimpan).
3. Cek **enforce** di API (`FEATURE_LOCKED`, `*_LIMIT`).
4. Cek **SMTP / Midtrans env** untuk alur email & bayar.
5. Cek **PostgreSQL** (`DATABASE_URL`) / schema mismatch → `db:push` + restart.

Lanjut ke playbook detail: [TROUBLESHOOTING.md](./TROUBLESHOOTING.md).

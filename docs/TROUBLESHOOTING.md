# AturCuan — Troubleshooting Playbook

Format tiap isu: **Gejala → Cek → Penyebab umum → Perbaikan**.

File acuan cepat: [DEVELOPER.md](./DEVELOPER.md), [API.md](./API.md).

---

## A. Auth & login

### A1. Tidak bisa login (credentials)

| Cek | Detail |
|-----|--------|
| Network | `POST` credentials ke NextAuth gagal? |
| Email verified? | User credentials harus `emailVerified != null` |
| Google-only? | User `password = null` harus login via Google |

**Perbaikan:**

- Minta user verifikasi email / resend di `/verify-email`
- Reset password via `/forgot-password` (bukan untuk akun Google)
- Cek log SMTP bila verifikasi tidak sampai

### A2. Redirect terus ke `/onboarding`

**Penyebab:** session tanpa `companyId` (umum setelah Google pertama kali).

**Perbaikan:** selesaikan onboarding; pastikan `POST /api/auth/onboarding` 200 dan `session.update` terpanggil.

### A3. Session role / plan “salah” setelah ganti workspace

**Cek:** `POST /api/workspaces/switch` + `update()` NextAuth.

**Perbaikan:** logout/login ulang; pastikan switch mengembalikan field session lengkap (`role`, `effectivePlan`, …).

### A4. Super admin tidak masuk `/admin`

**Cek:** email ada di `SUPER_ADMIN_EMAILS`? Login ulang setelah ubah env (flag di-set di callback login).

---

## B. Email (verifikasi / reset / undangan)

### B1. Email tidak masuk / masuk spam

**Cek berurutan:**

1. Env SMTP terisi? (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`)
2. Restart server setelah ubah `.env`
3. Log server: `[email] sendMail failed:` atau warning From mismatch
4. Untuk Gmail: `SMTP_FROM` harus sama dengan `SMTP_USER`
5. Inbox + **Spam** penerima

**Penyebab umum:**

- From `noreply@domain-lain` sementara auth Gmail → ditolak/spam
- App password salah / spasi
- Gmail pribadi untuk production (reputasi rendah)

**Perbaikan:**

- Samakan From dengan user Gmail (kode juga auto-correct)
- Production: domain sendiri + SPF/DKIM/DMARC + Resend/SES
- Saat undangan gagal: lihat notifikasi UI — password sementara bisa muncul jika user baru

### B2. Undangan anggota “sukses” tapi penerima tidak dapat email

**Artinya:** row `Member` sudah dibuat; pengiriman email gagal/silent.

**Cek response** `invite.emailSent` / `invite.emailError`.

**Untuk user sudah terdaftar:** mereka tetap harus dapat email undangan (tanpa password baru). Jika `emailSent: false`, perbaiki SMTP lalu undang ulang atau beri tahu manual: login → pilih workspace.

### B3. Verifikasi email / reset: “link tidak dikirim”

Tanpa SMTP, link/kode sering hanya di **console log** server. Cari log `[email]` atau `devLink`.

---

## C. Langganan & limit

### C1. Fitur terkunci padahal sudah bayar / Business

**Cek:**

1. Session `effectivePlan` vs DB `Subscription`
2. `currentPeriodEnd` sudah lewat? → efektif **FREE**
3. Status `TRIALING` sudah expired?
4. Workspace yang dibuka — entitlement sync ke owned workspace?

**File:** `resolveEffectivePlan`, `getEffectivePlanForCompany`, webhook Midtrans.

**Perbaikan:**

- Jalankan cron expire trial bila status menunggak
- Cek webhook Midtrans (URL publik + `signature_key`)
- Admin panel: manul sync plan jika perlu (`/admin/subscriptions`)
- Login ulang untuk refresh JWT

### C2. “Batas anggota tercapai” di Free

Normal: Free `maxMembers = 1` (hanya owner). Upgrade Pro (2) / Business (∞).

### C3. Tidak bisa create workspace kedua

Free/Pro hanya **1** owned company. Business sampai **3**.  
Error code: `COMPANY_LIMIT` / `COMPANY_LIMIT_CONTACT_ADMIN`.

### C4. Utang/piutang tidak bisa dipakai

Feature flag `debts` hanya Pro/Business. API mengembalikan `FEATURE_LOCKED`.  
UI Free: upgrade prompt + badge Pro di sidebar.

### C5. Export laporan disabled

Gate utama di **UI** (`effectivePlan`). API reports belum selalu men-check `export_reports`.

---

## D. Keuangan / data

### D1. Saldo rekening tidak cocok

**Cek:** transaksi + transfer vs `lib/accounts.ts` (saldo dihitung, bukan selalu field cache).

**Perbaikan:** pastikan setiap gerak kas melalui API yang benar; untuk utang, pelunasan harus lewat payments (bukan transaksi manual sembarangan bila ingin sinkron).

### D2. Kantong alokasi kosong / salah

**Cek:** tautan `accountId`, `sharePercent` per rekening (harus total 100%), ledger income di `allocation-pockets`.

File: `src/lib/allocation-pockets.ts`, halaman `/budget`, setup `/setup`.

**Saldo tampilan:** `displayBalance = accountBalance × sharePercent/100`. Saldo awal rekening langsung terlihat setelah kantong dikaitkan — bukan lewat ledger ADJUSTMENT.

**% income** (`BudgetAllocation.percentage`) hanya mempengaruhi meteran “income masuk” dan saran transfer, bukan angka saldo terkait.

### D3. Pelunasan utang tidak memotong “sisa”

**Cek:**

- Payment tercatat di `DebtPayment`?
- Status debt di-recompute (`computeDebtStatus`)?
- Transaction terbuat dengan kategori settlement?

### D4. Transaksi ditolak (limit)

Error `TRANSACTION_LIMIT` — Free 100 trx/bulan. Upgrade atau tunggu bulan berikutnya.

### D5. WhatsApp bot tidak membalas

- Env `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, webhook → `/api/whatsapp/webhook`
- `WHATSAPP_VERIFY_TOKEN` harus sama dengan Meta dashboard
- Production: `WHATSAPP_APP_SECRET` untuk signature
- Nomor harus status ACTIVE (Pengaturan → WhatsApp → pairing)
- Tanpa `GEMINI_API_KEY`: parser heuristic terbatas

---

## E. Midtrans / billing UI

### E1. Tombol upgrade: “Belum siap” / pembayaran belum dikonfigurasi

Server key Midtrans kosong di env (`MIDTRANS_SERVER_KEY`).

### E2. Bayar sukses di Midtrans tapi plan belum berubah

**Cek webhook / confirm:**

- URL notification reachable dari internet (bukan localhost tanpa tunnel)
- `signature_key` valid terhadap `MIDTRANS_SERVER_KEY`
- Log `POST /api/billing/webhook`
- `order_id`, `gross_amount`, dan status transaksi sesuai snapshot checkout
- Redirect kembali dari hosted checkout memanggil `/api/billing/confirm`

### E3. Trial tidak bisa mulai

`canStartTrial` false jika `trialUsedAt` sudah ada atau status masih TRIALING.

---

## F. Build / runtime lokal

### F1. Prisma client stale / model tidak ketemu

```bash
npx prisma generate
npm run db:push
# restart next dev
```

Ada catatan HMR di `src/lib/prisma.ts` (versi schema).

### F2. Perubahan `.env` tidak terbaca

Restart proses `next dev` / `next start`.

### F3. Upload logo gagal

Cek plan branding (`company_branding`), size max ~2MB, folder `public/uploads/logos` writable.

---

## G. Anggota & role

### G1. Tombol Undang Anggota tidak muncul

Hanya `OWNER` / `ADMIN`. Cek `session.user.role`.

### G2. Admin tidak bisa undang role Admin

Hanya OWNER yang boleh set role `ADMIN` (dicek di API).

### G3. User diundang sudah jadi anggota

Error: sudah ada pada workspace yang sama (`userId_companyId` unique).

### G4. User lama diundang — cara masuk workspace

1. Login akun lama  
2. Menu akun (sidebar bawah) → pilih workspace yang mengundang  

---

## H. Checklist triage 5 menit

Saat bug masuk:

1. [ ] Repro path (URL + role + plan + workspace)
2. [ ] Screenshot / pesan error UI
3. [ ] Response Network (status + `code`)
4. [ ] Log terminal server (SMTP / Prisma / webhook)
5. [ ] Session fields: `companyId`, `role`, `effectivePlan`
6. [ ] Env terkait fitur (SMTP / Midtrans / cron)
7. [ ] Apakah hanya satu workspace / multi-workspace entitlement?

---

## I. Log & tempat “lihat dulu”

| Gejala | Cari di |
|--------|---------|
| Email | Console: `[email]`, `[members]` |
| Plan / limit | Response 403 + `src/lib/subscription/enforce.ts` |
| Auth | `src/lib/auth.ts`, NextAuth callbacks |
| Saldo / alokasi | `accounts.ts`, `allocation-pockets.ts` |
| Utang | `src/lib/debts.ts`, `api/debts/**` |
| Webhook bayar | `api/billing/webhook` |
| Admin | `src/lib/admin.ts` |

---

## J. Known gaps (jangan kaget)

Developer perlu tahu limitasi saat ini:

1. **VIEWER** belum di-enforce ketat di semua mutation API.
2. **Export laporan** terutama gate UI, bukan selalu server.
3. **Rate limit in-memory** — belum shared across multi-instance.
4. **Seed** demo tidak terhubung npm script.
5. **NextAuth secret fallback** berbahaya jika `NEXTAUTH_SECRET` kosong di production.
6. Email via **Gmail pribadi** rentan spam — bukan setup production ideal.

Perbarui dokumen ini saat menemukan bug baru + resolusi permanen.

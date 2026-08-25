# AturCuan — Peta API

Semua endpoint adalah Next.js Route Handlers di `src/app/api/**/route.ts`.  
Kebanyakan butuh session NextAuth + `companyId` (kecuali auth publik & webhook/cron).

Konvensi error langganan:

```json
{
  "error": "pesan manusiawi",
  "code": "FEATURE_LOCKED | TRANSACTION_LIMIT | ACCOUNT_LIMIT | MEMBER_LIMIT | …",
  "upgradePlan": "PRO" | "BUSINESS"
}
```

Status umumnya `403`.

---

## Auth

| Method | Path | Keterangan |
|--------|------|------------|
| * | `/api/auth/[...nextauth]` | NextAuth |
| POST | `/api/auth/register` | Daftar credentials (+ bootstrap workspace) |
| POST | `/api/auth/verify-email` | Verifikasi token email |
| POST | `/api/auth/resend-verification` | Kirim ulang verifikasi |
| POST | `/api/auth/onboarding` | Buat workspace pertama (Google / tanpa company) |
| POST | `/api/auth/forgot-password` | Kirim kode reset |
| POST | `/api/auth/verify-reset-code` | Validasi kode |
| POST | `/api/auth/reset-password` | Set password baru |

---

## Workspace & profil

| Method | Path | Keterangan |
|--------|------|------------|
| GET | `/api/workspaces` | Daftar workspace user + kuota create |
| POST | `/api/workspaces` | Buat workspace tambahan (OWNER quota) |
| POST | `/api/workspaces/switch` | Ganti workspace aktif → payload session |
| GET/PUT | `/api/company` | Profil perusahaan/workspace (+ logo Pro+) |
| GET/PUT | `/api/profile` | Profil user |
| PUT | `/api/profile/password` | Ganti password |

---

## Anggota

| Method | Path | Keterangan |
|--------|------|------------|
| GET | `/api/members` | `{ members, usage }` — usage berisi `maxMembers`, `canInvite` |
| POST | `/api/members` | Undang anggota (OWNER/ADMIN). Body: `name`, `email`, `role` |
| PUT | `/api/members/[id]` | Ubah role (bukan OWNER) |
| DELETE | `/api/members/[id]` | Hapus anggota (bukan OWNER) |

Response invite sukses mencakup:

```json
{
  "member": { … },
  "invite": {
    "emailSent": true,
    "emailError": null,
    "isNewUser": false,
    "temporaryPassword": null
  }
}
```

Jika email gagal & user baru, `temporaryPassword` diisi agar UI bisa menampilkan.

---

## Keuangan inti

| Method | Path | Keterangan |
|--------|------|------------|
| GET/POST | `/api/accounts` | Rekening (limit plan saat create); GET sertakan `accountGroupId` + `group` |
| PUT/DELETE | `/api/accounts/[id]` | (jika ada) |
| GET/POST | `/api/account-groups` | Grup tampilan rekening (`accountIds[]`); saldo grup = Σ anggota |
| PUT/DELETE | `/api/account-groups/[id]` | Update membership / hapus grup |
| GET/POST | `/api/allocation-groups` | Grup tampilan kantong (`allocationCategoryIds[]`); saldo grup = Σ displayBalance |
| PUT/DELETE | `/api/allocation-groups/[id]` | Update membership / hapus grup kantong |
| GET/POST | `/api/transfers` | Transfer antar rekening |
| GET/POST | `/api/categories` | Kategori |
| PUT/DELETE | `/api/categories/[id]` | Edit/hapus |
| PUT | `/api/categories/reorder` | Urutan kategori |
| GET/POST | `/api/transactions` | Transaksi; POST cek kuota bulanan |
| GET | `/api/dashboard` | Agregasi dashboard (+ periode; custom → Pro+) |
| GET | `/api/reports` | Laporan by `period` & `type` |

---

## WhatsApp bot

| Method | Path | Keterangan |
|--------|------|------------|
| GET | `/api/whatsapp/webhook` | Verifikasi Meta (`hub.verify_token`) |
| POST | `/api/whatsapp/webhook` | Pesan masuk (signature + AI parse) |
| GET | `/api/whatsapp/link` | Status link nomor user/workspace |
| POST | `/api/whatsapp/link` | Mulai pairing user-initiated → kode + QR / `wa.me` |
| DELETE | `/api/whatsapp/link` | Putuskan / revoke link |

Logic: `src/lib/whatsapp/bot.ts`, create tx: `src/lib/transactions/create.ts`.

---

## Kantong alokasi

| Method | Path | Keterangan |
|--------|------|------------|
| GET/PUT | `/api/budget` | Aturan / persentase alokasi periode |
| GET/POST | `/api/allocation-categories` | CRUD kantong (limit plan) |
| … | `/api/allocation-categories/[id]` | Update/hapus |

Logic: `src/lib/allocation-pockets.ts`.

Kantong USER wajib `accountId`. Satu `%` di budget membagi **income** dan **tampilan saldo** (pecah otomatis jika N kantong share 1 rekening). Multi-rekening: saran transfer dari lokasi income. Setup: `GET /api/setup`.

---
## Talangan Antar Kantong (Pro / Business)

| Method | Path | Keterangan |
|--------|------|------------|
| GET/POST | `/api/pocket-advances` | Daftar + rekomendasi / buat talangan |
| GET | `/api/pocket-advances/[id]` | Detail dan riwayat pengembalian |
| POST | `/api/pocket-advances/[id]/reverse` | Reversal pendanaan dengan transaksi kompensasi |
| GET | `/api/pocket-advance-recommendations` | Saran pengembalian berdasarkan saldo aman |
| POST | `/api/pocket-advance-repayments` | Konfirmasi pengembalian FIFO; wajib `requestKey` atau header `Idempotency-Key` |
| POST | `/api/pocket-advance-repayments/[id]/reverse` | Reversal pengembalian terkonfirmasi |

Talangan memakai ledger internal dan `AccountTransfer` sistem, sehingga tidak dihitung sebagai income/expense. Rekomendasi juga tampil di area **Rekomendasi Perpindahan Dana**. Outstanding baru berkurang saat endpoint repayment berhasil.

Field `minimumSafeBalance` diubah melalui `PUT /api/allocation-categories/[id]`. Repayment tidak boleh melewati outstanding, saldo rekening, atau membuat saldo kantong turun di bawah batas ini.

---


## Utang & piutang (Pro / Business)

Semua route di bawah ini memanggil `requireFeature(companyId, 'debts')`.

| Method | Path | Keterangan |
|--------|------|------------|
| GET/POST | `/api/contacts` | Kontak |
| PUT/DELETE | `/api/contacts/[id]` | Edit/hapus kontak |
| GET/POST | `/api/debts` | List/create utang-piutang |
| GET/PUT/DELETE | `/api/debts/[id]` | Detail / update / hapus |
| GET/POST | `/api/debts/[id]/payments` | Catat pelunasan (buat Transaction) |
| DELETE | `/api/debts/[id]/payments?paymentId=` | Batalkan pelunasan |

---

## Billing

| Method | Path | Keterangan |
|--------|------|------------|
| GET | `/api/billing` | Plan efektif, usage, harga, trial flags |
| POST | `/api/billing/checkout` | BODY `{ plan, interval }` → URL hosted checkout Midtrans |
| POST | `/api/billing/trial` | Mulai trial Pro 30 hari |
| POST | `/api/billing/confirm` | Verifikasi status setelah kembali dari Midtrans |
| POST | `/api/billing/webhook` | Notifikasi Midtrans (SHA-512 signature) |
| POST | `/api/billing/cron/expire-trials` | Header `x-cron-secret` |

---

## Marketplace (Shopee preview)

TikTok Shop mengikuti akses Marketplace biasa. Selama fase beta terbatas, integrasi Shopee tersedia
untuk `User.isSuperAdmin` dan email yang didaftarkan pada `SHOPEE_BETA_ACCESS_EMAILS` (pisahkan
dengan koma, titik koma, atau baris baru). Pengguna lain melihat status **Coming Soon** dan
permintaan Shopee langsung ditolak dengan `403 SHOPEE_COMING_SOON`. Webhook dan cron tetap memakai
signature/secret masing-masing agar koneksi preview dapat diuji. Token seller disimpan terenkripsi
dan tidak pernah dikirim ke browser.

| Method | Path | Keterangan |
|--------|------|------------|
| GET | `/api/marketplace/connections` | Daftar toko terhubung |
| GET | `/api/marketplace/connect/[platform]` | Mulai OAuth Shopee/TikTok Shop |
| GET | `/api/marketplace/callback/[platform]` | Callback OAuth sekali pakai |
| DELETE | `/api/marketplace/connections/[id]` | Cabut token dan koneksi |
| POST | `/api/marketplace/sync` | Sync produk, order, finance, dan ads |
| GET | `/api/marketplace/overview` | KPI laba dan iklan per periode |
| GET | `/api/marketplace/orders` | Daftar pesanan ternormalisasi |
| GET/PATCH | `/api/marketplace/products` | Listing, mapping, dan HPP bertanggal efektif |
| POST | `/api/marketplace/webhook/[platform]` | Webhook bertanda tangan dan idempotent |
| POST | `/api/marketplace/cron/sync` | Rekonsiliasi berkala, header `x-cron-secret` |

Platform: `shopee` dan `tiktok_shop`. Akses order/finance/ads live memerlukan scope aplikasi partner yang disetujui.

---

## Admin (super admin)

Gate: `requireSuperAdmin()` di `src/lib/admin.ts`.

| Method | Path | Keterangan |
|--------|------|------------|
| GET | `/api/admin/overview?period=7\|30\|90` | KPI, tren, distribusi paket, dan perhatian |
| GET | `/api/admin/users` | Daftar user |
| PUT/DELETE | `/api/admin/users/[id]` | Perbarui atau hapus user |
| GET | `/api/admin/users/[id]/security` | Verifikasi email, 2FA, login, dan perangkat |
| POST | `/api/admin/users/[id]/resend-verification` | Kirim ulang verifikasi dengan rate limit |
| POST | `/api/admin/users/[id]/force-logout` | Cabut sesi web/mobile; alasan dan konfirmasi wajib |
| GET | `/api/admin/companies` | Daftar company berfilter dan berhalaman |
| GET | `/api/admin/companies/[id]` | Detail company, owner, aktivitas, dan marketplace |
| PUT | `/api/admin/companies/[id]/subscription` | Perbarui plan manual |
| GET | `/api/admin/plans` | Harga aktif, terjadwal, dan histori |
| POST | `/api/admin/plans/[plan]/prices` | Buat versi harga langsung/terjadwal |
| DELETE | `/api/admin/plans/[plan]/prices/[id]` | Batalkan harga yang belum aktif |
| GET | `/api/admin/audit-logs` | Audit Log berfilter dan berhalaman |
| GET | `/api/admin/marketplace` | Kesehatan koneksi dan histori sinkronisasi |
| POST | `/api/admin/marketplace/[connectionId]/retry` | Retry resource gagal untuk 7 hari terakhir |
| GET | `/api/admin/analytics` | Pertumbuhan, paket, trial, batal/expired |
| POST | `/api/admin/cron/cleanup-audit-logs` | Hapus Audit Log >365 hari; header `x-cron-secret` |

Mutation admin sensitif menulis `AdminAuditLog` yang disanitasi dalam transaksi database
yang sama. Harga web dipilih dari `PlanPriceVersion`; checkout Midtrans divalidasi terhadap
snapshot `BillingCheckoutSession`, bukan terhadap harga terbaru.

---

## Tips debug API

1. Pastikan cookie session terkirim (same-origin fetch dari dashboard biasanya ok).
2. Baca `code` + `upgradePlan` pada 403 subscription.
3. Untuk Midtrans: log webhook di server, cek `signature_key` & `order_id`.
4. Untuk email: log `[email] sendMail failed:` / `[members] Undangan…`.
5. Restart `next dev` setelah ubah `.env`.

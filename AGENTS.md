<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Cursor Cloud specific instructions

Single Next.js 16 app (`umkm-finance`, brand "AturCuan"), package manager `npm`, backed by local PostgreSQL 16. Standard commands live in `README.md` / `docs/DEVELOPER.md` and `package.json` scripts (`dev`, `lint`, `test`, `db:push`). Notes below are only the non-obvious cloud caveats.

- PostgreSQL is installed but not auto-started on boot. Start it before running the app/tests: `sudo pg_ctlcluster 16 main start` (or `sudo service postgresql start`). The `aturcuan` database and `postgres`/`postgres` credentials persist in the VM.
- The persisted `.env` points `DATABASE_URL` at the local DB (`postgresql://postgres:postgres@localhost:5432/aturcuan`) — do NOT use the Supabase/`sslmode=require` string from `.env.example` locally. After any `schema.prisma` change run `npm run db:push`.
- `prisma generate` runs on `npm install` (postinstall) and reads `DATABASE_URL` from `.env` via `prisma.config.ts`; it fails if `.env` is absent even though it never connects. Keep a `.env` present.
- Email/SMTP is not configured, so credential login is blocked by the "email belum diverifikasi" check (`src/lib/auth.ts`). To make a test account usable without SMTP, verify it directly in the DB: `UPDATE "User" SET "emailVerified"=NOW(), "emailVerifyToken"=NULL WHERE email='...';`. Google OAuth, Midtrans, WhatsApp/Groq are all optional and unset locally.
- New credential accounts auto-create a workspace but still land on `/setup` onboarding (create an account + pocket) before the dashboard is usable.
- `npm run lint` currently reports many pre-existing errors in the app source (unrelated to setup); the lint tooling itself works.

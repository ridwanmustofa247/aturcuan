#!/bin/bash
# Deploy manual AturCuan di VPS
# Cara: cd /var/www/aturcuan && bash scripts/deploy.sh
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/aturcuan}"
BRANCH="${DEPLOY_BRANCH:-main}"
APP_NAME="${PM2_APP_NAME:-aturcuan}"
EXPECTED_USER="${DEPLOY_USER:-ridwan}"
APP_HOST="${APP_HOST:-127.0.0.1}"
PORT="${APP_PORT:-3001}"
LOG_FILE="${DEPLOY_LOG:-/var/log/aturcuan-deploy.log}"
NEXT_BIN="./node_modules/next/dist/bin/next"

export GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes -o ConnectTimeout=20}"

if [ "$(id -u)" -eq 0 ]; then
  echo "ERROR: deploy tidak boleh dijalankan sebagai root. Gunakan user $EXPECTED_USER."
  exit 1
fi
if [ "$(id -un)" != "$EXPECTED_USER" ]; then
  echo "ERROR: deploy wajib dijalankan sebagai user $EXPECTED_USER (saat ini: $(id -un))."
  exit 1
fi

DEPLOY_HOME="$(getent passwd "$EXPECTED_USER" | cut -d: -f6)"
if [ -z "$DEPLOY_HOME" ] || [ ! -d "$DEPLOY_HOME" ]; then
  echo "ERROR: home user $EXPECTED_USER tidak ditemukan."
  exit 1
fi
export HOME="$DEPLOY_HOME"
if [ -n "${PM2_HOME:-}" ] && [ "$PM2_HOME" != "$DEPLOY_HOME/.pm2" ]; then
  echo "ERROR: PM2_HOME harus $DEPLOY_HOME/.pm2, bukan $PM2_HOME"
  exit 1
fi
export PM2_HOME="$DEPLOY_HOME/.pm2"
umask 077

if [ "$APP_HOST" != "127.0.0.1" ]; then
  echo "ERROR: APP_HOST production wajib 127.0.0.1 agar port Next.js tidak terbuka ke internet."
  exit 1
fi
if ! [[ "$PORT" =~ ^[0-9]+$ ]] || [ "$PORT" -lt 1024 ] || [ "$PORT" -gt 65535 ]; then
  echo "ERROR: APP_PORT tidak valid: $PORT"
  exit 1
fi

STATE_DIR="$DEPLOY_HOME/.local/state/aturcuan"
mkdir -p "$STATE_DIR"
exec 9>"$STATE_DIR/deploy.lock"
if ! flock -n 9; then
  echo "ERROR: deployment lain masih berjalan."
  exit 1
fi


mkdir -p "$(dirname "$LOG_FILE")"
if ! touch "$LOG_FILE"; then
  echo "ERROR: $EXPECTED_USER tidak dapat menulis $LOG_FILE"
  exit 1
fi
exec > >(tee -a "$LOG_FILE") 2>&1

echo "========== deploy start $(date -Iseconds) =========="
cd "$APP_DIR"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "ERROR: ada perubahan tracked yang belum disimpan di server. Deploy dibatalkan."
  git status --short --untracked-files=no
  exit 1
fi

echo "-> git fetch ($BRANCH)"
timeout 120 git fetch origin
git checkout "$BRANCH" 2>/dev/null || git checkout -B "$BRANCH" "origin/$BRANCH"
git reset --hard "origin/$BRANCH"
echo "-> git OK ($(git rev-parse --short HEAD))"

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js belum terpasang."
  exit 1
fi

NODE_MAJOR="$(node -p "Number(process.versions.node.split('.')[0])")"
case "$NODE_MAJOR" in
  22|24) ;;
  *)
    echo "ERROR: Node.js 22 atau 24 LTS wajib digunakan (saat ini: $(node -v))."
    exit 1
    ;;
esac
echo "-> Node.js OK ($(node -v))"

if [ ! -f .env ]; then
  echo "ERROR: file .env tidak ada di $APP_DIR"
  exit 1
fi

read_env_value() {
  local key="$1"
  local line
  line="$(grep -m1 -E "^${key}=" .env || true)"
  line="${line#*=}"
  printf '%s' "$line" |
    sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

# Ambil DATABASE_URL SEBELUM npm install (postinstall = prisma generate butuh ini)
DATABASE_URL="$(read_env_value DATABASE_URL)"
export DATABASE_URL

if [ -z "${DATABASE_URL}" ]; then
  echo "ERROR: DATABASE_URL belum diisi di .env"
  echo "       Tambahkan baris: DATABASE_URL=postgresql://...@.../?sslmode=require"
  echo "       (Supabase / Neon / managed Postgres remote)"
  exit 1
fi

NEXTAUTH_URL_VALUE="$(read_env_value NEXTAUTH_URL)"
NEXTAUTH_SECRET_VALUE="$(read_env_value NEXTAUTH_SECRET)"
CRON_SECRET_VALUE="$(read_env_value CRON_SECRET)"
CACHE_ENABLED_VALUE="$(read_env_value CACHE_ENABLED)"
REDIS_URL_VALUE="$(read_env_value REDIS_URL)"
CACHE_ENABLED_VALUE="${CACHE_ENABLED_VALUE:-false}"

if [[ "${NEXTAUTH_URL_VALUE}" != https://* ]]; then
  echo "ERROR: NEXTAUTH_URL production wajib berupa origin HTTPS."
  exit 1
fi
if [ "${#NEXTAUTH_SECRET_VALUE}" -lt 32 ] || echo "${NEXTAUTH_SECRET_VALUE}" | grep -Eqi 'change|replace|example|ganti|dev-only|your-secret'; then
  echo "ERROR: NEXTAUTH_SECRET wajib acak, minimal 32 karakter, dan bukan placeholder."
  exit 1
fi
if [ "${#CRON_SECRET_VALUE}" -lt 32 ] || echo "${CRON_SECRET_VALUE}" | grep -Eqi 'change|replace|example|ganti|dev-only|your-secret'; then
  echo "ERROR: CRON_SECRET wajib acak, minimal 32 karakter, dan bukan placeholder."
  exit 1
fi

case "${CACHE_ENABLED_VALUE}" in
  true|false) ;;
  *)
    echo "ERROR: CACHE_ENABLED hanya boleh true atau false."
    exit 1
    ;;
esac

if [ "${CACHE_ENABLED_VALUE}" = "true" ]; then
  if [ -z "${REDIS_URL_VALUE}" ]; then
    echo "ERROR: REDIS_URL wajib diisi saat CACHE_ENABLED=true."
    exit 1
  fi
  case "${REDIS_URL_VALUE}" in
    redis://*|rediss://*) ;;
    *)
      echo "ERROR: REDIS_URL harus diawali redis:// atau rediss://"
      exit 1
      ;;
  esac
  if [[ "${REDIS_URL_VALUE}" != *"@"* ]]; then
    echo "ERROR: REDIS_URL wajib memakai autentikasi ACL."
    exit 1
  fi
  if [[ "${REDIS_URL_VALUE}" == redis://* ]] &&
     [[ "${REDIS_URL_VALUE}" != *"@127.0.0.1:"* ]] &&
     [[ "${REDIS_URL_VALUE}" != *"@localhost:"* ]] &&
     [[ "${REDIS_URL_VALUE}" != *"@[::1]:"* ]]; then
    echo "ERROR: koneksi Valkey non-loopback wajib memakai TLS (rediss://)."
    exit 1
  fi
fi

case "${DATABASE_URL}" in
  postgresql://*|postgres://*) ;;
  *)
    echo "ERROR: DATABASE_URL harus diawali postgresql:// atau postgres://"
    exit 1
    ;;
esac

if [[ "${DATABASE_URL}" == *"localhost"* || "${DATABASE_URL}" == *"127.0.0.1"* ]]; then
  echo "ERROR: DATABASE_URL mengarah ke localhost — production harus remote (Supabase/Neon)."
  exit 1
fi

readarray -t DB_TLS_VALUES < <(
  node -e 'const u=new URL(process.env.DATABASE_URL); console.log(u.searchParams.get("sslmode")||""); console.log(u.searchParams.get("sslrootcert")||""); console.log(u.hostname)'
)
DB_SSL_MODE="${DB_TLS_VALUES[0]:-}"
DB_SSL_ROOT_CERT="${DB_TLS_VALUES[1]:-}"
DB_HOST="${DB_TLS_VALUES[2]:-unknown}"
if [ "$DB_SSL_MODE" != "verify-full" ]; then
  echo "ERROR: DATABASE_URL production wajib memakai sslmode=verify-full."
  exit 1
fi
if [ -z "$DB_SSL_ROOT_CERT" ] || [ ! -r "$DB_SSL_ROOT_CERT" ]; then
  echo "ERROR: sslrootcert tidak ada atau tidak dapat dibaca: ${DB_SSL_ROOT_CERT:-belum-diisi}"
  exit 1
fi

echo "-> DATABASE_URL OK (host: $DB_HOST, TLS: verify-full)"

echo "-> memastikan folder upload persisten"
mkdir -p storage/uploads/logos storage/uploads/avatars storage/uploads/signatures
# Pindahkan logo lama dari public/uploads (jika masih ada) ke storage/
if [ -d public/uploads ]; then
  cp -an public/uploads/. storage/uploads/ 2>/dev/null || true
fi
node scripts/migrate-private-uploads.mjs

echo "-> install dependensi web dari lockfile"
if ! npm ci --include=dev --workspaces=false; then
  echo "ERROR: npm ci gagal. Aplikasi aktif tidak dihentikan dan node_modules tidak dihapus paksa."
  exit 1
fi

if [ "${CACHE_ENABLED_VALUE}" = "true" ]; then
  echo "-> memeriksa koneksi dan izin cache"
  npm run cache:check
else
  echo "-> cache dinonaktifkan"
fi

if ! find prisma/migrations -mindepth 2 -maxdepth 2 -name migration.sql -type f -print -quit 2>/dev/null | grep -q .; then
  echo "ERROR: migration Prisma belum tersedia. Deploy production dibatalkan."
  exit 1
fi
echo "-> prisma migrate deploy"
npm run db:migrate:deploy

echo "-> npm run build (tunggu sampai selesai)..."
npm run build

if [ ! -f .next/BUILD_ID ]; then
  echo "ERROR: build gagal — .next/BUILD_ID tidak ada. App lama tidak diutak-atik."
  exit 1
fi
echo "-> build OK (BUILD_ID=$(cat .next/BUILD_ID))"

echo "-> pm2 restart $APP_NAME pada $APP_HOST:$PORT"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 restart "$APP_NAME" --update-env
else
  pm2 start "$NEXT_BIN" --name "$APP_NAME" -- start -H "$APP_HOST" -p "$PORT"
fi

APP_READY=false
for _ in {1..20}; do
  if curl -sf -o /dev/null -I "http://${APP_HOST}:${PORT}/"; then
    APP_READY=true
    break
  fi
  sleep 1
done
if [ "$APP_READY" != "true" ]; then
  echo "WARNING: app belum merespons di :$PORT — cek: pm2 logs $APP_NAME"
  exit 1
fi
pm2 save

echo "========== deploy ok $(date -Iseconds) =========="

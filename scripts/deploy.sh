#!/bin/bash
# Deploy manual AturCuan di VPS
# Cara: cd /var/www/aturcuan && bash scripts/deploy.sh
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/aturcuan}"
BRANCH="${DEPLOY_BRANCH:-main}"
APP_NAME="${PM2_APP_NAME:-aturcuan}"
PORT="${APP_PORT:-3001}"
LOG_FILE="${DEPLOY_LOG:-/var/log/aturcuan-deploy.log}"
NEXT_BIN="./node_modules/next/dist/bin/next"

export GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes -o ConnectTimeout=20}"

mkdir -p "$(dirname "$LOG_FILE")"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "========== deploy start $(date -Iseconds) =========="
cd "$APP_DIR"

echo "-> remote: $(git remote get-url origin)"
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

# Ambil DATABASE_URL SEBELUM npm install (postinstall = prisma generate butuh ini)
DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
export DATABASE_URL

if [ -z "${DATABASE_URL}" ]; then
  echo "ERROR: DATABASE_URL belum diisi di .env"
  echo "       Tambahkan baris: DATABASE_URL=postgresql://...@.../?sslmode=require"
  echo "       (Supabase / Neon / managed Postgres remote)"
  exit 1
fi

NEXTAUTH_URL_VALUE="$(grep -E '^NEXTAUTH_URL=' .env | head -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
NEXTAUTH_SECRET_VALUE="$(grep -E '^NEXTAUTH_SECRET=' .env | head -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
CRON_SECRET_VALUE="$(grep -E '^CRON_SECRET=' .env | head -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
CACHE_ENABLED_VALUE="$(grep -E '^CACHE_ENABLED=' .env | head -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
REDIS_URL_VALUE="$(grep -E '^REDIS_URL=' .env | head -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"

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

case "${CACHE_ENABLED_VALUE:-false}" in
  true|false) ;;
  *)
    echo "ERROR: CACHE_ENABLED hanya boleh true atau false."
    exit 1
    ;;
esac

if [ "${CACHE_ENABLED_VALUE:-false}" = "true" ]; then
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

echo "-> DATABASE_URL OK (host: $(echo "$DATABASE_URL" | sed -E 's#.*@([^/?]+).*#\1#'))"

echo "-> memastikan folder upload persisten"
mkdir -p storage/uploads/logos storage/uploads/avatars storage/uploads/signatures
# Pindahkan logo lama dari public/uploads (jika masih ada) ke storage/
if [ -d public/uploads ]; then
  cp -an public/uploads/. storage/uploads/ 2>/dev/null || true
fi
node scripts/migrate-private-uploads.mjs

echo "-> install dependensi web dari lockfile"
if ! npm ci --include=dev --workspaces=false; then
  echo "WARNING: install pertama gagal; menghentikan aplikasi dan membersihkan dependensi lama"
  pm2 stop "$APP_NAME" 2>/dev/null || true

  NODE_MODULES_DIR="$APP_DIR/node_modules"
  if [ "$NODE_MODULES_DIR" != "/node_modules" ] && [ -d "$NODE_MODULES_DIR" ]; then
    rm -rf -- "$NODE_MODULES_DIR"
  fi

  echo "-> mengulang install dependensi dari kondisi bersih"
  npm ci --include=dev --workspaces=false
fi

if [ "${CACHE_ENABLED_VALUE:-false}" = "true" ]; then
  echo "-> memeriksa koneksi dan izin cache"
  npm run cache:check
else
  echo "-> cache dinonaktifkan"
fi

echo "-> prisma db push"
npm run db:push

echo "-> membersihkan build lama"
rm -rf .next

echo "-> npm run build (tunggu sampai selesai)..."
npm run build

if [ ! -f .next/BUILD_ID ]; then
  echo "ERROR: build gagal — .next/BUILD_ID tidak ada. App lama tidak diutak-atik."
  exit 1
fi
echo "-> build OK (BUILD_ID=$(cat .next/BUILD_ID))"

echo "-> membuang tooling development dari runtime"
npm prune --omit=dev --workspaces=false

echo "-> pm2 restart $APP_NAME pada port $PORT"
pm2 delete "$APP_NAME" 2>/dev/null || true
pm2 start "$NEXT_BIN" --name "$APP_NAME" -- start -p "$PORT"
pm2 save

sleep 2
if ! curl -sf -o /dev/null -I "http://127.0.0.1:${PORT}"; then
  echo "WARNING: app belum merespons di :$PORT — cek: pm2 logs $APP_NAME"
  exit 1
fi

echo "========== deploy ok $(date -Iseconds) =========="

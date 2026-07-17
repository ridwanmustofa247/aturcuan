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
export HOME="${HOME:-/root}"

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

echo "-> npm install"
npm install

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

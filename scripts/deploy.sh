#!/bin/bash
# Deploy AturCuan di VPS (manual / webhook)
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/aturcuan}"
BRANCH="${DEPLOY_BRANCH:-main}"
APP_NAME="${PM2_APP_NAME:-aturcuan}"
PORT="${APP_PORT:-3001}"
LOG_FILE="${DEPLOY_LOG:-/var/log/aturcuan-deploy.log}"

# SSH non-interaktif (penting untuk deploy key github.com-aturcuan)
export GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes -o ConnectTimeout=20}"
export HOME="${HOME:-/root}"

mkdir -p "$(dirname "$LOG_FILE")"
exec >>"$LOG_FILE" 2>&1

echo "========== deploy start $(date -Iseconds) =========="
cd "$APP_DIR"

echo "-> remote: $(git remote get-url origin)"
echo "-> git fetch origin ($BRANCH)"
timeout 120 git fetch origin || {
  echo "ERROR: git fetch gagal/timeout"
  exit 1
}

echo "-> git reset --hard origin/$BRANCH"
git checkout "$BRANCH" 2>/dev/null || git checkout -B "$BRANCH" "origin/$BRANCH"
git reset --hard "origin/$BRANCH"

echo "-> npm install"
npm install

echo "-> prisma db push"
npm run db:push

echo "-> npm run build"
npm run build

echo "-> pm2 restart ($APP_NAME :$PORT)"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 delete "$APP_NAME"
fi
PORT="$PORT" pm2 start npm --name "$APP_NAME" -- start
pm2 save

echo "========== deploy ok $(date -Iseconds) =========="

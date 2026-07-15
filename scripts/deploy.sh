#!/bin/bash
# Deploy AturCuan di VPS (dipanggil webhook / manual)
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/aturcuan}"
BRANCH="${DEPLOY_BRANCH:-main}"
APP_NAME="${PM2_APP_NAME:-aturcuan}"
PORT="${APP_PORT:-3001}"
LOG_FILE="${DEPLOY_LOG:-/var/log/aturcuan-deploy.log}"

mkdir -p "$(dirname "$LOG_FILE")"
exec >>"$LOG_FILE" 2>&1

echo "========== deploy start $(date -Iseconds) =========="
cd "$APP_DIR"

echo "-> git fetch/reset ($BRANCH)"
git fetch origin
git checkout "$BRANCH"
git reset --hard "origin/$BRANCH"

echo "-> npm install"
npm install

echo "-> prisma db push"
npm run db:push

echo "-> npm run build"
npm run build

echo "-> pm2 restart"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 delete "$APP_NAME"
fi
PORT="$PORT" pm2 start npm --name "$APP_NAME" -- start
pm2 save

echo "========== deploy ok $(date -Iseconds) =========="

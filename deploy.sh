#!/usr/bin/env bash
set -euo pipefail

# Self-update script for NOCWatch production server (tracks origin/main).
# Preserves backend/.env and backend/data/ because both are gitignored.

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BRANCH="main"
SERVICE_NAME="${NOCWATCH_PM2_NAME:-nocwatch-backend}"

cd "$APP_DIR"

echo "[deploy] Fetching latest changes from origin/$BRANCH..."
git fetch origin "$BRANCH"

LOCAL_SHA="$(git rev-parse HEAD)"
REMOTE_SHA="$(git rev-parse "origin/$BRANCH")"

if [ "$LOCAL_SHA" = "$REMOTE_SHA" ] && [ "${1:-}" != "--force" ]; then
  echo "[deploy] Already up to date ($LOCAL_SHA)."
  exit 0
fi

echo "[deploy] Updating $LOCAL_SHA -> $REMOTE_SHA"
git pull --ff-only origin "$BRANCH"

echo "[deploy] Installing dependencies..."
pnpm install --frozen-lockfile

echo "[deploy] Building frontend..."
pnpm build

if command -v pm2 >/dev/null 2>&1; then
  if pm2 describe "$SERVICE_NAME" >/dev/null 2>&1; then
    echo "[deploy] Restarting PM2 process '$SERVICE_NAME'..."
    pm2 restart "$SERVICE_NAME"
  else
    echo "[deploy] PM2 process '$SERVICE_NAME' not found. Start it manually or set NOCWATCH_PM2_NAME."
  fi
else
  echo "[deploy] pm2 not found; please restart your backend service manually."
fi

echo "[deploy] Update complete."

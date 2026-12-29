#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "Building the API and FishKaata Admin frontend..."
pnpm run build

API_BUNDLE="artifacts/api-server/dist/index.mjs"
WEB_INDEX="artifacts/fishtokri-admin/dist/public/index.html"
WEB_DIR="artifacts/fishtokri-admin/dist/public"
WEB_JS="$(grep -oE 'src="/assets/[^"]+\.js"' "$WEB_INDEX" 2>/dev/null | head -n 1 | cut -d '"' -f 2 || true)"
if [[ ! -s "$API_BUNDLE" ]]; then
  echo "Build failed: API bundle is missing at $API_BUNDLE" >&2
  exit 1
fi
if [[ -z "$WEB_JS" || ! -s "${WEB_DIR}${WEB_JS}" ]]; then
  echo "Build failed: Admin JavaScript bundle is missing or not referenced by $WEB_INDEX" >&2
  exit 1
fi
if ! command -v pm2 >/dev/null 2>&1; then
  echo "Cannot restart FishKaata: pm2 is not installed or is not on PATH." >&2
  exit 1
fi

echo "Restarting the API that serves the production frontend..."
pm2 restart fishtokri-weight-api --update-env

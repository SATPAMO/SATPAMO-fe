#!/usr/bin/env bash
# Deploy/update backend + frontend SAMA. Aman dijalankan berulang.
# Jalankan sebagai root dari folder deploy: bash deploy-server.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"

if [ -f deploy.env ]; then
  # shellcheck disable=SC1091
  source deploy.env
fi

APP_DIR="${APP_DIR:-$(cd "$HERE/../.." && pwd)}"
FE_DIR="$APP_DIR/sama-fe"
BE_DIR="$APP_DIR/sama-be"
SERVER_IP="${SERVER_IP:-127.0.0.1}"

if [ -n "${JWT_SECRET:-}" ] && [ "${#JWT_SECRET}" -lt 32 ]; then
  echo "PERINGATAN: JWT_SECRET kurang dari 32 karakter. Ganti di deploy.env." >&2
fi

[ -d "$BE_DIR" ] || { echo "Tidak menemukan $BE_DIR" >&2; exit 1; }
[ -d "$FE_DIR" ] || { echo "Tidak menemukan $FE_DIR" >&2; exit 1; }

if [ ! -f "$BE_DIR/.env" ]; then
  : "${DB_PASS:?DB_PASS belum diisi di deploy.env}"
  : "${JWT_SECRET:?JWT_SECRET belum diisi di deploy.env}"
  echo "==> Membuat $BE_DIR/.env dari deploy.env"
  cat > "$BE_DIR/.env" <<EOF
DATABASE_URL="mysql://${DB_USER:-sama}:${DB_PASS}@127.0.0.1:3306/${DB_NAME:-sama}"
PORT=3001
NODE_ENV=production
JWT_SECRET="${JWT_SECRET}"
JWT_EXPIRES_IN=${JWT_EXPIRES_IN:-7d}
CLIENT_APP_URL=http://${SERVER_IP}
PUBLIC_API_URL=http://${SERVER_IP}:3001
SMTP_HOST=${SMTP_HOST:-}
SMTP_PORT=${SMTP_PORT:-465}
SMTP_USER=${SMTP_USER:-}
SMTP_PASS="${SMTP_PASS:-}"
MAIL_DOMAIN_BLOCKLIST=${MAIL_DOMAIN_BLOCKLIST:-satpamo.ac.id}
DOSEN_REGISTRATION_CODE="${DOSEN_REGISTRATION_CODE:-}"
GEMINI_API_KEY="${GEMINI_API_KEY:-}"
EOF
  chmod 600 "$BE_DIR/.env"
elif grep -q "3308" "$BE_DIR/.env" 2>/dev/null; then
  echo "PERINGATAN: $BE_DIR/.env masih memakai port MySQL 3308 (XAMPP)." >&2
  echo "Edit DATABASE_URL ke 127.0.0.1:3306, atau hapus .env lalu jalankan ulang." >&2
fi

echo "==> Backend: dependencies"
cd "$BE_DIR"
npm ci --include=dev

echo "==> Backend: Prisma"
npx prisma generate
npx prisma db push

echo "==> Frontend: dependencies + build"
cd "$FE_DIR"
npm ci
npm run build

echo "==> Publish frontend"
mkdir -p /var/www/sama
rm -rf /var/www/sama/*
cp -r "$FE_DIR/dist/." /var/www/sama/

echo "==> pm2"
export APP_DIR
export TZ="${TIMEZONE:-Asia/Jakarta}"
pm2 startOrReload "$HERE/ecosystem.config.cjs" --update-env
pm2 save

echo "==> Nginx"
nginx -t
systemctl reload nginx

echo "==> Health check"
curl -fsS --retry 5 --retry-connrefused --retry-delay 1 \
  http://127.0.0.1:3001/api/health || true
echo
echo "Selesai. Web: http://${SERVER_IP}  API: http://${SERVER_IP}:3001/api/health"

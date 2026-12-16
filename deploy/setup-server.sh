#!/usr/bin/env bash
# Menyiapkan CT/VM Ubuntu 24.04 di Proxmox: Node 22, MySQL, Nginx, pm2.
# Jalankan sebagai root dari folder deploy: bash setup-server.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"

if [ -f deploy.env ]; then
  # shellcheck disable=SC1091
  source deploy.env
fi

APP_DIR="${APP_DIR:-/opt/sama}"
TIMEZONE="${TIMEZONE:-Asia/Jakarta}"
DB_NAME="${DB_NAME:-sama}"
DB_USER="${DB_USER:-sama}"
DB_PASS="${DB_PASS:-}"

if [ -z "$DB_PASS" ]; then
  echo "DB_PASS belum diisi. Salin deploy.vars.example ke deploy.env lalu isi nilainya." >&2
  exit 1
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "Jalankan sebagai root: sudo bash setup-server.sh" >&2
  exit 1
fi

echo "==> Paket dasar"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y curl git nginx mysql-server unzip ca-certificates

echo "==> Node.js 22"
NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
fi
if [ "$NODE_MAJOR" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

echo "==> Zona waktu"
timedatectl set-timezone "$TIMEZONE" 2>/dev/null ||
  ln -snf "/usr/share/zoneinfo/$TIMEZONE" /etc/localtime

echo "==> Database"
mysql <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
CREATE USER IF NOT EXISTS '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL

echo "==> Direktori aplikasi"
mkdir -p "$APP_DIR" /var/www/sama

echo "==> Nginx"
install -m 0644 "$HERE/nginx-sama.conf" /etc/nginx/sites-available/sama.conf
ln -sf /etc/nginx/sites-available/sama.conf /etc/nginx/sites-enabled/sama.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx
systemctl reload nginx

echo "==> pm2 autostart"
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true
pm2 save >/dev/null 2>&1 || true

echo
echo "Setup selesai."
echo "Langkah berikutnya:"
echo "  1. Salin source ke $APP_DIR/sama-be dan $APP_DIR/sama-fe"
echo "  2. Isi $HERE/deploy.env (SERVER_IP, DB_PASS, JWT_SECRET, dll.)"
echo "  3. bash deploy-server.sh"

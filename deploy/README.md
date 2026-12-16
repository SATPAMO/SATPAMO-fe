# Deploy SAMA ke Proxmox (LAN)

Bundle deploy untuk tiga komponen:

| Komponen | Dijalankan di | Cara |
|---|---|---|
| `sama-be` (Express + Prisma) | CT/VM Proxmox | `pm2` di port 3001 |
| `sama-fe` (React + Vite) | CT/VM Proxmox | Nginx port 80, `/api` di-proxy ke backend |
| `sama-mobile` (Flutter) | HP device lain | APK dibangun di laptop, diarahkan ke IP Proxmox |

```
Device lain ──► http://IP_PROXMOX:80 (Nginx)
                    ├── /      → /var/www/sama (hasil build React)
                    └── /api   → Express 127.0.0.1:3001 → MySQL
HP ───────────► http://IP_PROXMOX:3001 (API langsung, untuk APK)
```

Asumsi: satu CT/VM Ubuntu 24.04 di Proxmox, MySQL di dalamnya, semua device berada di LAN yang sama. Bundle ini tidak mengubah kode aplikasi.

## Alur cepat

```bash
# Di server (console CT), setelah source ada di /opt/sama:
cd /opt/sama/sama-fe/deploy
cp deploy.vars.example deploy.env && nano deploy.env   # isi SERVER_IP, DB_PASS, JWT_SECRET
sudo bash setup-server.sh
sudo bash deploy-server.sh
```

```powershell
# Di laptop, untuk APK:
cd C:\xampp\htdocs\sama\sama-fe\deploy
powershell -ExecutionPolicy Bypass -File .\build-apk.ps1 -ServerIp 192.168.1.50
```

Detail tiap langkah ada di bawah.

## Isi folder

- `deploy.vars.example` — template konfigurasi; disalin jadi `deploy.env` (tidak ikut git).
- `setup-server.sh` — install Node 22, MySQL, Nginx, pm2, database, site Nginx, timezone.
- `deploy-server.sh` — install dependency, Prisma, build FE, publish, restart pm2. Aman dijalankan berulang.
- `nginx-sama.conf` — site Nginx: SPA React + reverse proxy `/api`.
- `ecosystem.config.cjs` — konfigurasi proses pm2 untuk backend.
- `build-apk.ps1` — build APK dengan `API_BASE_URL` mengarah ke Proxmox.

## 0. Siapkan CT di Proxmox

Create CT → template Ubuntu 24.04:

- 2 vCPU, 2 GB RAM (4 GB lebih aman untuk build FE), disk 20 GB.
- Network **bridge `vmbr0`**, IP statis satu subnet dengan Wi-Fi device lain (contoh `192.168.1.50`).
- LXC cukup. Pilih VM bila nanti butuh Docker.

Kalau CT memakai NAT (IP `10.x` dan tidak bisa dihubungi device lain), ubah ke bridged atau tambahkan port forward di router.

## 1. Kirim source ke server

Layout di server:

```
/opt/sama/sama-be
/opt/sama/sama-fe     ← termasuk folder deploy ini
```

Cara paling rapi, clone dari Git di dalam console CT:

```bash
mkdir -p /opt/sama && cd /opt/sama
git clone https://github.com/SATPAMO/SATPAMO-be.git sama-be
git clone https://github.com/SATPAMO/SATPAMO-fe.git sama-fe
```

Folder `deploy/` ini belum ter-commit. Kalau server akan clone dari Git, commit dan push dulu dari laptop:

```powershell
git -C C:\xampp\htdocs\sama\sama-fe add deploy
git -C C:\xampp\htdocs\sama\sama-fe commit -m "Tambah bundle deploy"
git -C C:\xampp\htdocs\sama\sama-fe push
```

Tanpa Git, kirim lewat `scp` (OpenSSH bawaan Windows 10/11):

```powershell
scp -r C:\xampp\htdocs\sama\sama-be root@192.168.1.50:/opt/sama/
scp -r C:\xampp\htdocs\sama\sama-fe root@192.168.1.50:/opt/sama/
```

`node_modules` ikut terkirim dan memperlambat, tetapi akan diganti `npm ci` di server. Jangan menyalin `sama-be/.env` dari laptop; kalau ikut tersalin, hapus:

```bash
rm -f /opt/sama/sama-be/.env
```

## 2. Konfigurasi server

```bash
cd /opt/sama/sama-fe/deploy
cp deploy.vars.example deploy.env
nano deploy.env
```

Isi minimal: `SERVER_IP`, `DB_PASS`, `JWT_SECRET`. Isi juga SMTP dan `GEMINI_API_KEY` bila fitur terkait dipakai. Gunakan password database alfanumerik (hindari `#`, spasi, tanda kutip).

`deploy.env` otomatis diabaikan Git (cocok dengan pola `*.env`).

## 3. Setup server (sekali)

Jika login sebagai root (default console LXC), hilangkan `sudo`:

```bash
cd /opt/sama/sama-fe/deploy
sudo bash setup-server.sh
```

Yang dilakukan: install Node 22/MySQL/Nginx/pm2, membuat database + user, memasang site Nginx, menyalin timezone, mendaftarkan pm2 autostart. Script membuat database kosong; skema tabel dibuat pada langkah berikutnya.

## 4. Deploy backend + frontend

```bash
cd /opt/sama/sama-fe/deploy
sudo bash deploy-server.sh
```

Alurnya:

1. Membuat `/opt/sama/sama-be/.env` dari `deploy.env` (hanya jika belum ada).
2. `npm ci`, `prisma generate`, `prisma db push` — tabel dibuat/disinkronkan.
3. `npm ci` + `npm run build` untuk FE.
4. Menyalin `dist` ke `/var/www/sama`.
5. `pm2 startOrReload` + `pm2 save`.
6. Reload Nginx dan health check `http://127.0.0.1:3001/api/health`.

Setelah ini web bisa dibuka dari device lain: **`http://192.168.1.50`**.

## 5. Firewall dan akses device lain

- Proxmox: jika firewall node/CT aktif, izinkan inbound **80** (web) dan **3001** (APK mobile) ke CT.
- Di dalam CT, hanya jika `ufw` aktif:

```bash
ufw allow 80/tcp
ufw allow 3001/tcp
```

Uji dari device lain:

```bash
curl http://192.168.1.50:3001/api/health
```

Lalu buka `http://192.168.1.50` di browser device tersebut.

Catatan: di mode production, CORS backend hanya mengizinkan origin `localhost`. Karena itu web **harus** diakses lewat Nginx port 80 (`/api` di-proxy sehingga origin-nya sama). Jangan memakai `http://IP:3001` sebagai alamat web. APK mobile tidak terpengaruh CORS karena HTTP native, tetapi tetap butuh port 3001 terbuka.

## 6. Migrasi data dari XAMPP (opsional)

Lakukan setelah setup dan sebelum/sesudah deploy; `db push` akan menyamakan skema.

```powershell
C:\xampp\mysql\bin\mysqldump.exe -h 127.0.0.1 -P 3308 -u root sama > sama.sql
scp sama.sql root@192.168.1.50:/tmp/
```

```bash
mysql -u sama -p sama < /tmp/sama.sql
cd /opt/sama/sama-fe/deploy && sudo bash deploy-server.sh
```

Jangan menjalankan `npm run db:seed` setelah restore dump karena berisiko menimpa data.

## 7. Build dan pasang APK di device lain

Di laptop, isi `deploy.env` lokal (cukup `SERVER_IP`) lalu:

```powershell
cd C:\xampp\htdocs\sama\sama-fe\deploy
Copy-Item deploy.vars.example deploy.env   # sekali saja, lalu isi SERVER_IP
powershell -ExecutionPolicy Bypass -File .\build-apk.ps1
```

Atau langsung beri IP tanpa file:

```powershell
powershell -ExecutionPolicy Bypass -File .\build-apk.ps1 -ServerIp 192.168.1.50
```

Hasil: `C:\xampp\htdocs\sama\dist-apk\sama-<tanggal>.apk`.

Pasang di HP device lain:

```powershell
adb install -r "C:\xampp\htdocs\sama\dist-apk\sama-20261216-1200.apk"
```

Atau kirim file APK ke HP, izinkan "Install unknown apps", lalu buka file. HP harus berada di Wi-Fi yang sama dengan server.

Penting:

- IP server ditanam saat build (`--dart-define=API_BASE_URL`). Kalau IP Proxmox berubah, **build ulang APK**.
- Build `release` saat ini masih memakai debug keystore (`android/app/build.gradle.kts`). Aman untuk pemakaian internal, tetapi buat keystore sendiri sebelum distribusi resmi/Play Store.
- Aplikasi mengizinkan HTTP cleartext (`usesCleartextTraffic="true"`), jadi `http://IP:3001` bisa dipakai di Android.

## 8. Update aplikasi

```bash
cd /opt/sama/sama-be && git pull
cd /opt/sama/sama-fe && git pull
cd /opt/sama/sama-fe/deploy && sudo bash deploy-server.sh
```

`deploy-server.sh` tidak menghapus `/opt/sama/sama-be/uploads`, jadi foto presensi/selfie tetap aman. File lain di luar `dist` tidak disentuh.

## Troubleshooting

| Gejala | Cek |
|---|---|
| Web 502 | `pm2 logs sama-be --lines 50`; biasanya `DATABASE_URL` salah atau MySQL mati. |
| Halaman putih setelah refresh | Pastikan `try_files $uri $uri/ /index.html;` ada di site Nginx dan `nginx -t` lolos. |
| CORS error di browser | Akses lewat `http://IP`, bukan `http://IP:3001`. |
| APK tidak bisa konek | HP satu Wi-Fi; `curl http://IP:3001/api/health` dari HP; port 3001 dibuka di firewall. |
| Prisma error `query engine` | Jangan salin `node_modules` Windows; jalankan `npm ci` di server. |
| Jam presensi meleset | `timedatectl`; zona waktu di-set `Asia/Jakarta` oleh setup. |
| Build FE kehabisan memori | Naikkan RAM CT ke 4 GB, atau build `dist` di laptop lalu salin ke `/var/www/sama`. |
| Script error `$'\r'` | File ter-copy dengan CRLF: `sed -i 's/\r$//' deploy/*.sh`. |

# Build APK SAMA yang mengarah ke backend Proxmox.
#
# Contoh:
#   powershell -ExecutionPolicy Bypass -File .\build-apk.ps1
#   powershell -ExecutionPolicy Bypass -File .\build-apk.ps1 -ServerIp 192.168.1.50
#
# SERVER_IP dibaca dari deploy.env bila parameter dikosongkan.

[CmdletBinding()]
param(
    [string]$ServerIp = "",
    [int]$ApiPort = 3001,
    [string]$MobileDir = "",
    [switch]$DebugBuild
)

$ErrorActionPreference = "Stop"

$DeployDir = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($MobileDir)) {
    $MobileDir = Join-Path (Split-Path (Split-Path $DeployDir -Parent) -Parent) "sama-mobile"
}

if ([string]::IsNullOrWhiteSpace($ServerIp)) {
    $varsFile = Join-Path $DeployDir "deploy.env"
    if (Test-Path $varsFile) {
        $line = Get-Content $varsFile |
            Where-Object { $_ -match "^\s*SERVER_IP\s*=" } |
            Select-Object -First 1
        if ($line) {
            $ServerIp = ($line -split "=", 2)[1].Trim().Trim('"', "'")
        }
    }
}

if ([string]::IsNullOrWhiteSpace($ServerIp)) {
    throw "SERVER_IP kosong. Isi deploy.env atau pakai -ServerIp 192.168.1.50"
}
if (-not (Test-Path $MobileDir)) {
    throw "Folder mobile tidak ditemukan: $MobileDir"
}

$mode = if ($DebugBuild) { "--debug" } else { "--release" }
$baseUrl = "http://${ServerIp}:${ApiPort}"

Write-Host "==> Build APK $mode, API $baseUrl"
Push-Location $MobileDir
try {
    flutter pub get
    flutter build apk $mode "--dart-define=API_BASE_URL=$baseUrl"
}
finally {
    Pop-Location
}

$apkName = if ($DebugBuild) { "app-debug.apk" } else { "app-release.apk" }
$apkPath = Join-Path $MobileDir "build\app\outputs\flutter-apk\$apkName"
if (-not (Test-Path $apkPath)) {
    throw "APK tidak ditemukan: $apkPath"
}

$outDir = Join-Path (Split-Path $MobileDir -Parent) "dist-apk"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$outFile = Join-Path $outDir "sama-$stamp.apk"
Copy-Item $apkPath $outFile -Force

Write-Host ""
Write-Host "APK : $outFile"
Write-Host "Install via USB: adb install -r `"$outFile`""
Write-Host "Atau kirim file ke HP lain, izinkan 'Install unknown apps', lalu buka APK."
if (-not $DebugBuild) {
    Write-Host "Catatan: build release masih memakai debug keystore (android/app/build.gradle.kts)."
}

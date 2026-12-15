# Sinkron hari libur nasional (dulu Vercel Cron, vercel.json). Dijalankan tiap
# Senin 03.00 oleh task "tapabsen-libur" (pasang-server.ps1). Membaca
# CRON_SECRET dari .env.production.local agar rahasia tidak tersimpan di task.
$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$line = Get-Content (Join-Path $Root ".env.production.local") | Where-Object { $_ -match '^\s*CRON_SECRET\s*=' } | Select-Object -First 1
if (-not $line) { throw "CRON_SECRET tidak ada di .env.production.local" }
$secret = ($line -split "=", 2)[1].Trim().Trim('"').Trim("'")
Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/cron/holidays" -Headers @{ Authorization = "Bearer $secret" } -TimeoutSec 120

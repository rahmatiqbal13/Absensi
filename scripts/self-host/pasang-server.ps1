#Requires -RunAsAdministrator
<#
  Pasang / perbarui tapabsen sebagai server di PC Windows kantor
  (pengganti Vercel). Lihat docs/self-host-windows.md.

  Jalankan dari PowerShell (Run as administrator), di folder proyek:
      powershell -ExecutionPolicy Bypass -File scripts\self-host\pasang-server.ps1

  Yang dilakukan:
    1. npm ci + npm run build
    2. Task "tapabsen-server": next start di 127.0.0.1:3000, jalan sebagai
       SYSTEM sejak boot (tanpa login), dicek ulang tiap 5 menit.
    3. Task "tapabsen-libur": sinkron hari libur nasional tiap Senin 03.00
       (dulu Vercel Cron).
  Untuk update: git pull, lalu jalankan skrip ini lagi.
#>
$ErrorActionPreference = "Stop"

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$Port = 3000
$Task = "tapabsen-server"
$TaskLibur = "tapabsen-libur"
$LogDir = Join-Path $env:ProgramData "tapabsen-server"
$Log = Join-Path $LogDir "server.log"

$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { throw "Node.js belum terpasang. Pasang Node.js LTS dari https://nodejs.org lalu buka ulang PowerShell." }
if (-not (Test-Path (Join-Path $Root ".env.production.local"))) {
  throw "File .env.production.local belum ada di $Root (lihat docs\self-host-windows.md langkah 3)."
}
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

# Hentikan server lama dulu: Windows mengunci file .next yang sedang dipakai.
if (Get-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue
}
Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }

Push-Location $Root
try {
  Write-Host "npm ci ..."
  npm ci
  if ($LASTEXITCODE) { throw "npm ci gagal." }
  Write-Host "npm run build ..."
  npm run build
  if ($LASTEXITCODE) { throw "Build gagal; server lama tidak dijalankan ulang." }
} finally { Pop-Location }

$next = Join-Path $Root "node_modules\next\dist\bin\next"
$cmdArgs = "/c `"`"$($node.Source)`" `"$next`" start -H 127.0.0.1 -p $Port >> `"$Log`" 2>&1`""
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument $cmdArgs -WorkingDirectory $Root
$boot = New-ScheduledTaskTrigger -AtStartup
$check = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
$who = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $Task -Action $action -Trigger @($boot, $check) -Settings $set -Principal $who `
  -Description "Server aplikasi tapabsen (next start, 127.0.0.1:$Port)" -Force | Out-Null
Start-ScheduledTask -TaskName $Task

$libur = Join-Path $PSScriptRoot "libur.ps1"
$liburAction = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$libur`"" -WorkingDirectory $Root
$weekly = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At "03:00"
$liburSet = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries
Register-ScheduledTask -TaskName $TaskLibur -Action $liburAction -Trigger $weekly -Settings $liburSet -Principal $who `
  -Description "Sinkron hari libur nasional tapabsen (mingguan)" -Force | Out-Null

Write-Host "Menunggu server ..."
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
  Start-Sleep -Seconds 2
  try { Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/" -TimeoutSec 5 | Out-Null; $ok = $true }
  catch { if ($_.Exception.Response) { $ok = $true } } # 3xx/4xx = server sudah menjawab
}
if ($ok) { Write-Host "Selesai: tapabsen jalan di http://127.0.0.1:$Port. Log: $Log" -ForegroundColor Green }
else { Write-Warning "Server belum menjawab. Periksa log: $Log" }

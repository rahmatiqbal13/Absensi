# Pasang / lepas jembatan mesin absensi di PC Windows kantor sebagai Scheduled
# Task: jalan sendiri sejak PC menyala (tanpa perlu login), dicek ulang tiap
# 5 menit dan dijalankan lagi bila berhenti.
#
# Jalankan dari PowerShell "Run as administrator" di folder ini:
#   powershell -ExecutionPolicy Bypass -File .\pasang-windows.ps1           pasang / perbarui
#   powershell -ExecutionPolicy Bypass -File .\pasang-windows.ps1 status    status + log terakhir
#   powershell -ExecutionPolicy Bypass -File .\pasang-windows.ps1 lepas     hentikan dan hapus
#
# (File ini sengaja ASCII saja: PowerShell 5.1 salah membaca huruf non-ASCII.)

param([ValidateSet("pasang", "status", "lepas")] [string]$Aksi = "pasang")
$ErrorActionPreference = "Stop"

$TaskName = "tapabsen-mesin-bridge"
$RuleName = "tapabsen mesin absensi (masuk)"
$Dir = $PSScriptRoot
$Log = Join-Path $Dir "mesin-bridge.log"
$EnvFile = Join-Path $Dir "bridge.env"

function Port {
  if (Test-Path $EnvFile) {
    $m = Select-String -Path $EnvFile -Pattern '^PUSH_PORT=(\d+)' | Select-Object -First 1
    if ($m) { return [int]$m.Matches[0].Groups[1].Value }
  }
  return 8014
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)

switch ($Aksi) {
  "status" {
    $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($t) {
      $i = Get-ScheduledTaskInfo -TaskName $TaskName
      "Task      : $($t.State)   (terakhir jalan $($i.LastRunTime), hasil $($i.LastTaskResult))"
    } else { "Task      : belum terpasang" }
    $p = Port
    $listen = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    "Port $p : $(if ($listen) { 'mendengarkan (OK)' } else { 'TIDAK mendengarkan' })"
    "IP PC     : " + ((Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.PrefixOrigin -ne 'WellKnown' -and $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' }).IPAddress -join ', ')
    "--- log terakhir ($Log)"
    if (Test-Path $Log) { Get-Content $Log -Tail 15 }
    exit 0
  }
  "lepas" {
    if (-not $isAdmin) { throw "Jalankan PowerShell sebagai Administrator." }
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
      Where-Object { $_.CommandLine -like "*bridge.mjs*" } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Remove-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
    "Jembatan dihentikan dan dilepas. (antrian.json & bridge.env tidak dihapus)"
    exit 0
  }
}

# ---- pasang ----
if (-not $isAdmin) { throw "Jalankan PowerShell sebagai Administrator (klik kanan > Run as administrator)." }
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw "Node.js tidak ditemukan. Pasang versi LTS dari https://nodejs.org lalu buka PowerShell baru." }
if (-not (Test-Path $EnvFile)) { throw "Buat $EnvFile dulu (salin dari bridge.env.example dan isi)." }
$p = Port

# Pembaruan: hentikan jembatan lama dulu, baru periksa port.
Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -like "*bridge.mjs*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Sleep -Seconds 2
if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) {
  throw "Port $p sedang dipakai program lain. Hentikan dulu, lalu ulangi."
}

# Jalan sebagai SYSTEM sejak PC menyala; log ditambahkan ke mesin-bridge.log.
$cmd = "/c cd /d `"$Dir`" && `"$node`" bridge.mjs >> `"$Log`" 2>&1"
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument $cmd -WorkingDirectory $Dir
$atBoot = New-ScheduledTaskTrigger -AtStartup
# Pemeriksa: tiap 5 menit; bila jembatan masih jalan, instance baru diabaikan.
$every5 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($atBoot, $every5) -Settings $settings `
  -Principal $principal -Description "Jembatan mesin absensi -> aplikasi tapabsen" -Force | Out-Null

# Mesin mengirim ke PC ini: buka port masuk hanya untuk jaringan lokal.
Remove-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
New-NetFirewallRule -DisplayName $RuleName -Direction Inbound -Protocol TCP -LocalPort $p `
  -RemoteAddress LocalSubnet -Action Allow -Profile Any | Out-Null

# PC harus tetap terjaga saat dicolok listrik (layar boleh mati).
powercfg /change standby-timeout-ac 0 | Out-Null
powercfg /change hibernate-timeout-ac 0 | Out-Null

Start-ScheduledTask -TaskName $TaskName
Start-Sleep -Seconds 4
"Jembatan terpasang dan berjalan. Log: $Log"
if (Test-Path $Log) { Get-Content $Log -Tail 5 }
""
"Server IP untuk diisi di mesin (pilih IP jaringan kantor):"
(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.PrefixOrigin -ne 'WellKnown' -and $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' }).IPAddress
"Server Port: $p"

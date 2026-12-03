/**
 * tapabsen-bridge.exe: the mesin bridge (../bridge.mjs) as one Windows program,
 * built into a Node.js single executable by build.mjs.
 *
 *   tapabsen-bridge.exe            double-click: install / update (asks for admin)
 *   tapabsen-bridge.exe status     task, port, IP and the last log lines
 *   tapabsen-bridge.exe lepas      stop and uninstall
 *   tapabsen-bridge.exe run        the bridge itself (what the scheduled task starts)
 *
 * Installing copies the .exe and bridge.env to C:\ProgramData\tapabsen-bridge,
 * registers a scheduled task that runs as SYSTEM from boot (no login needed)
 * and is re-checked every 5 minutes, opens the push port for the local network
 * only, and keeps the PC from sleeping on mains power.
 *
 * bridge.env comes from the web app (Pengaturan > Mesin absensi > Unduh
 * konfigurasi); it is picked up next to the .exe or in the Downloads folder.
 */
import "./embed-env.mjs";
import { startBridge } from "../bridge.mjs";
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
} from "node:fs";
import { networkInterfaces, homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";

const TASK = "tapabsen-mesin-bridge";
const RULE = "tapabsen mesin absensi (masuk)";
const HOME = process.env.BRIDGE_DIR; // set by embed-env.mjs
const EXE_NAME = "tapabsen-bridge.exe";
const INSTALLED_EXE = join(HOME, EXE_NAME);
const LOG = join(HOME, "mesin-bridge.log");
const LOG_MAX = 5 * 1024 * 1024;

const self = process.execPath;
// Node and a single executable both put user arguments from index 2.
const cmd = (process.argv[2] ?? "pasang").toLowerCase();

function sh(file, args, opts = {}) {
  const r = spawnSync(file, args, { encoding: "utf8", windowsHide: true, ...opts });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}
const ps = (script) => sh("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]);
const psq = (s) => `'${String(s).replace(/'/g, "''")}'`;

const isAdmin = () => sh("net.exe", ["session"]).ok;

function lanIps() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
    .map((a) => a.address);
}

function envPort(file) {
  const m = existsSync(file) && readFileSync(file, "utf8").match(/^PUSH_PORT=(\d+)/m);
  return m ? Number(m[1]) : 8014;
}

function tail(file, n = 15) {
  if (!existsSync(file)) return "(belum ada log)";
  return readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).slice(-n).join("\n");
}

async function pause(msg = "Tekan Enter untuk menutup jendela ini...") {
  if (!process.stdin.isTTY) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await new Promise((r) => rl.question(`\n${msg}`, () => r()));
  rl.close();
}

/** bridge.env: next to this .exe, the current folder, or the newest bridge*.env in Downloads. */
function findEnv() {
  const here = [join(dirname(self), "bridge.env"), join(process.cwd(), "bridge.env")].filter(existsSync);
  if (here.length) return here[0];
  const dl = join(homedir(), "Downloads");
  if (!existsSync(dl)) return null;
  const found = readdirSync(dl)
    .filter((f) => /^bridge.*\.env$/i.test(f))
    .map((f) => join(dl, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return found[0] ?? null;
}

function stopRunning() {
  ps(`Stop-ScheduledTask -TaskName ${psq(TASK)} -ErrorAction SilentlyContinue`);
  // Every other copy of the bridge (the installed one, an old manual run), never this process.
  ps(
    `Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq ${psq(EXE_NAME)} -or $_.CommandLine -like '*bridge.mjs*') -and $_.ProcessId -ne ${process.pid} } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`,
  );
}

function portBusy(port) {
  return ps(`if (Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }`).ok;
}

async function install() {
  console.log("Jembatan mesin absensi tapabsen - pemasangan\n");
  if (!isAdmin()) {
    console.log("Meminta izin Administrator...");
    const r = ps(`Start-Process -FilePath ${psq(self)} -ArgumentList 'pasang' -Verb RunAs`);
    if (!r.ok) {
      console.log("Izin Administrator ditolak. Klik kanan program ini > Run as administrator.");
      await pause();
    }
    return;
  }

  const src = findEnv();
  const target = join(HOME, "bridge.env");
  if (!src && !existsSync(target)) {
    console.log(
      "File konfigurasi bridge.env belum ditemukan.\n\n" +
        "1. Di PC ini, buka aplikasi tapabsen > Pengaturan > Mesin absensi.\n" +
        "2. Klik 'Unduh konfigurasi (bridge.env)' (perlu akun super admin).\n" +
        "3. Jalankan program ini lagi.",
    );
    await pause();
    return;
  }

  mkdirSync(HOME, { recursive: true });
  stopRunning();
  await new Promise((r) => setTimeout(r, 1500));
  if (src && src !== target) copyFileSync(src, target);
  if (self.toLowerCase() !== INSTALLED_EXE.toLowerCase()) copyFileSync(self, INSTALLED_EXE);
  // The config holds the bridge token: only SYSTEM and Administrators may read it.
  sh("icacls.exe", [HOME, "/inheritance:r", "/grant:r", "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F"]);

  const port = envPort(target);
  if (portBusy(port)) {
    console.log(`Port ${port} sedang dipakai program lain. Tutup program itu lalu ulangi.`);
    await pause();
    return;
  }

  const reg = ps(`
$action = New-ScheduledTaskAction -Execute ${psq(INSTALLED_EXE)} -Argument 'run' -WorkingDirectory ${psq(HOME)}
$boot = New-ScheduledTaskTrigger -AtStartup
$check = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
$who = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName ${psq(TASK)} -Action $action -Trigger @($boot, $check) -Settings $set -Principal $who -Description 'Jembatan mesin absensi -> aplikasi tapabsen' -Force | Out-Null
`);
  if (!reg.ok) {
    console.log("Gagal memasang layanan:\n" + reg.out);
    await pause();
    return;
  }
  sh("netsh.exe", ["advfirewall", "firewall", "delete", "rule", `name=${RULE}`]);
  sh("netsh.exe", ["advfirewall", "firewall", "add", "rule", `name=${RULE}`, "dir=in", "action=allow", "protocol=TCP", `localport=${port}`, "remoteip=localsubnet"]);
  sh("powercfg.exe", ["/change", "standby-timeout-ac", "0"]);
  sh("powercfg.exe", ["/change", "hibernate-timeout-ac", "0"]);
  ps(`Start-ScheduledTask -TaskName ${psq(TASK)}`);
  await new Promise((r) => setTimeout(r, 5000));

  console.log("Terpasang. Jembatan berjalan sendiri setiap PC menyala, tanpa perlu login.\n");
  console.log("Isi di mesin absensi (Menu > Komunikasi > Jaringan):");
  console.log(`  Mode        : Internet`);
  console.log(`  Server IP   : ${lanIps().join("  atau  ") || "(tidak ada jaringan?)"}`);
  console.log(`  Server Port : ${port}`);
  console.log(`  Server Req  : Ya\n`);
  console.log(`Port ${port}: ${portBusy(port) ? "mendengarkan (OK)" : "BELUM mendengarkan - lihat log di bawah"}`);
  console.log(`--- log (${LOG})\n${tail(LOG, 8)}`);
  console.log("\nLangkah berikutnya: IP PC ini harus tetap - minta admin jaringan membuat DHCP reservation.");
  await pause();
}

async function status() {
  // The folder is readable by SYSTEM / Administrators only (it holds the token).
  if (!isAdmin()) {
    ps(`Start-Process -FilePath ${psq(self)} -ArgumentList 'status' -Verb RunAs`);
    return;
  }
  const t = ps(`$t = Get-ScheduledTask -TaskName ${psq(TASK)} -ErrorAction SilentlyContinue; if ($t) { $i = Get-ScheduledTaskInfo -TaskName ${psq(TASK)}; "$($t.State) (terakhir jalan $($i.LastRunTime))" } else { 'belum terpasang' }`);
  const port = envPort(join(HOME, "bridge.env"));
  console.log(`Layanan     : ${t.out}`);
  console.log(`Port ${port}   : ${portBusy(port) ? "mendengarkan (OK)" : "TIDAK mendengarkan"}`);
  console.log(`Server IP   : ${lanIps().join(", ")}`);
  console.log(`Folder      : ${HOME}`);
  console.log(`--- log terakhir\n${tail(LOG)}`);
  await pause();
}

async function uninstall() {
  if (!isAdmin()) {
    ps(`Start-Process -FilePath ${psq(self)} -ArgumentList 'lepas' -Verb RunAs`);
    return;
  }
  stopRunning();
  ps(`Unregister-ScheduledTask -TaskName ${psq(TASK)} -Confirm:$false -ErrorAction SilentlyContinue`);
  sh("netsh.exe", ["advfirewall", "firewall", "delete", "rule", `name=${RULE}`]);
  console.log(`Jembatan dihentikan dan dilepas. Folder ${HOME} (konfigurasi, antrian, log) tidak dihapus.`);
  await pause();
}

/** The scheduled task: run the bridge, all output appended to the log (rotated at 5 MB). */
async function run() {
  mkdirSync(HOME, { recursive: true });
  const logFile = LOG;
  const write = (line) => {
    try {
      if (existsSync(logFile) && statSync(logFile).size > LOG_MAX) renameSync(logFile, `${logFile}.1`);
      appendFileSync(logFile, line + "\n");
    } catch {
      /* logging must never stop the bridge */
    }
  };
  const fmt = (a) => a.map((x) => (typeof x === "string" ? x : x instanceof Error ? x.stack : JSON.stringify(x))).join(" ");
  for (const k of ["log", "info", "warn", "error"]) {
    const orig = console[k].bind(console);
    console[k] = (...a) => {
      write(fmt(a));
      orig(...a);
    };
  }
  process.on("uncaughtException", (e) => {
    write(`FATAL ${e?.stack ?? e}`);
    process.exit(1); // the task restarts it
  });
  await startBridge();
}

if (process.platform !== "win32" && cmd !== "run") {
  console.error("Program ini untuk Windows. Di macOS pakai pasang-macos.sh.");
  process.exit(1);
}
switch (cmd) {
  case "run":
    await run();
    break;
  case "status":
    await status();
    break;
  case "lepas":
    await uninstall();
    break;
  default:
    await install();
}

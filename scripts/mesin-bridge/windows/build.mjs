/**
 * Builds dist/tapabsen-bridge.exe: the Windows app (app.mjs + ../bridge.mjs)
 * as a Node.js single executable application, so the office PC needs nothing
 * installed. Run on macOS / Linux from the repo root:
 *
 *   npm run build:bridge-windows              (Node version = this machine's)
 *   npm run build:bridge-windows -- --node v24.11.1
 *
 * Steps: bundle with esbuild into one ESM file; download the official Node.js
 * for this OS (to build the blob: Homebrew's node has SEA compiled out) and the
 * official win-x64 node.exe of the SAME version, both checked against the
 * release's SHASUMS256.txt; then `node --build-sea` injects the app into a copy
 * of node.exe. The .exe is unsigned: Windows SmartScreen may ask "Run anyway".
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, ".cache");
const DIST = join(HERE, "dist");
const OUT = join(DIST, "tapabsen-bridge.exe");

const i = process.argv.indexOf("--node");
const V = i > 0 ? process.argv[i + 1] : process.version;
if (!/^v\d+\.\d+\.\d+$/.test(V ?? "")) throw new Error(`Versi Node tidak valid: ${V}`);
const [major, minor] = V.slice(1).split(".").map(Number);
if (major < 25 || (major === 25 && minor < 5)) throw new Error(`Butuh Node v25.5+ (punya --build-sea dan mainFormat). Pakai --node v26.x.y`);

const hostOs = { darwin: "darwin", linux: "linux" }[platform()];
const hostArch = { arm64: "arm64", x64: "x64" }[arch()];
if (!hostOs || !hostArch) throw new Error(`Build dari ${platform()}/${arch()} belum didukung; jalankan di macOS atau Linux.`);

const BASE = `https://nodejs.org/dist/${V}`;
const step = (m) => console.log(`\n» ${m}`);

async function fetchTo(url, file) {
  if (existsSync(file) && statSync(file).size > 0) return file;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Gagal mengunduh ${url}: HTTP ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

mkdirSync(CACHE, { recursive: true });
mkdirSync(DIST, { recursive: true });

step(`Checksum resmi Node ${V}`);
const sums = readFileSync(await fetchTo(`${BASE}/SHASUMS256.txt`, join(CACHE, `SHASUMS256-${V}.txt`)), "utf8");
const expected = (name) => {
  const line = sums.split("\n").find((l) => l.trim().endsWith(`  ${name}`));
  if (!line) throw new Error(`${name} tidak ada di SHASUMS256.txt ${V}`);
  return line.split(/\s+/)[0];
};
function verify(file, name) {
  const got = sha256(file);
  if (got !== expected(name)) {
    rmSync(file);
    throw new Error(`Checksum ${name} TIDAK cocok — file dihapus, unduhan mungkin rusak atau dipalsukan.`);
  }
  console.log(`  ${name}: checksum cocok`);
}

step("Node.js untuk Windows (win-x64)");
const winExe = await fetchTo(`${BASE}/win-x64/node.exe`, join(CACHE, `node-${V}-win-x64.exe`));
verify(winExe, "win-x64/node.exe");

step(`Node.js resmi untuk build (${hostOs}-${hostArch})`);
const tarName = `node-${V}-${hostOs}-${hostArch}.tar.gz`;
const tar = await fetchTo(`${BASE}/${tarName}`, join(CACHE, tarName));
verify(tar, tarName);
const hostDir = join(CACHE, `node-${V}-${hostOs}-${hostArch}`);
if (!existsSync(hostDir)) execFileSync("tar", ["xzf", tar, "-C", CACHE], { stdio: "inherit" });
const hostNode = join(hostDir, "bin", "node");

step("Bundle app.mjs + bridge.mjs (esbuild)");
const bundle = join(CACHE, "main.mjs");
execFileSync(
  "npx",
  ["--yes", "esbuild@0.28.2", join(HERE, "app.mjs"), "--bundle", "--platform=node", "--format=esm", "--target=node22", `--outfile=${bundle}`],
  { stdio: "inherit" },
);

step("Single executable");
const config = join(CACHE, "sea-config.json");
writeFileSync(
  config,
  JSON.stringify(
    {
      main: bundle,
      mainFormat: "module",
      executable: winExe,
      output: OUT,
      disableExperimentalSEAWarning: true,
      // Cross-platform build: both must be off (Node docs).
      useCodeCache: false,
      useSnapshot: false,
    },
    null,
    2,
  ),
);
rmSync(OUT, { force: true });
execFileSync(hostNode, ["--build-sea", config], { stdio: "inherit" });

const mb = (statSync(OUT).size / 1024 / 1024).toFixed(0);
console.log(`\nSelesai: ${OUT} (${mb} MB, Node ${V}).`);
console.log("Salin ke PC kantor, lalu double-click. Lihat scripts/mesin-bridge/README.md bagian Windows.");

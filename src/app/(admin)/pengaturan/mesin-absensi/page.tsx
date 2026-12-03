import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, Download, MonitorDown, Network, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { MesinImport } from "./mesin-import";
import { PinTable } from "./pin-table";
import { MachineUsers, type MachineUser, type PullJob } from "./machine-users";
import { MachineLogs, type LogJob } from "./machine-logs";
import { importMachineFile, previewMachineFile, requestMachineLogs, requestMachineUsers, setEmployeePin } from "./actions";
import { COMMAND_TTL_MS } from "@/lib/mesin/commands";
import { bridgeHealth, type BridgeHealth, type BridgeStatusRow } from "@/lib/mesin/bridge-status";

export const metadata = { title: "Mesin absensi" };

const waktuFmt = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Jakarta" });

export default async function MesinAbsensiPage() {
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me) redirect("/login");
  if (me.role !== "hr_admin" && me.role !== "super_admin") redirect("/dashboard");

  const [empRes, lastLan, pendingLan, jobRes, usersRes, logRootRes, statusRes, autoRes] = await Promise.all([
    db.from("employees").select("id, nama, pin_mesin").eq("status", "aktif").order("nama"),
    db.from("mesin_scans").select("created_at, sn").eq("sumber", "jaringan").order("created_at", { ascending: false }).limit(1),
    db.from("mesin_scans").select("pin").is("employee_id", null).limit(1000),
    db
      .from("mesin_commands")
      .select("id, status, kode_balasan, created_at")
      .eq("cmd_code", "GET_USER_ID_LIST")
      .is("induk_id", null)
      .order("created_at", { ascending: false })
      .limit(1),
    db.from("mesin_users").select("pin, nama").limit(1000),
    db
      .from("mesin_commands")
      .select("id, status, kode_balasan, created_at, hasil")
      .eq("cmd_code", "GET_LOG_DATA")
      .is("induk_id", null)
      // Manual pulls only: automatic ones (0077) have no requester.
      .not("diminta_oleh", "is", null)
      .order("created_at", { ascending: false })
      .limit(1),
    // Bridge heartbeat (0066); missing table = unknown, as with an older bridge.
    db.from("mesin_bridge_status").select("bridge_at, mesin_at, bridge_ip, port, mesin_ip").eq("id", "utama").maybeSingle(),
    db
      .from("mesin_commands")
      .select("status, created_at, selesai_at")
      .eq("cmd_code", "GET_LOG_DATA")
      .is("diminta_oleh", null)
      .is("induk_id", null)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  const lastAuto = (autoRes.data?.[0] ?? null) as { status: string; created_at: string; selesai_at: string | null } | null;
  const health = bridgeHealth(statusRes.error ? null : ((statusRes.data ?? null) as BridgeStatusRow | null));
  const logJob = await loadLogJob(db, (logRootRes.data?.[0] ?? null) as LogRow | null);
  const todayWib = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const notMigrated = !!empRes.error;
  const employees = ((empRes.data ?? []) as { id: string; nama: string; pin_mesin: string | null }[]).map((e) => ({
    id: e.id,
    nama: e.nama,
    pin: e.pin_mesin,
  }));
  const tokenSet = (process.env.MESIN_ABSENSI_TOKEN ?? "").length >= 24;
  const last = (lastLan.data?.[0] ?? null) as { created_at: string; sn: string | null } | null;
  const job = await loadPullJob(db, (jobRes.data?.[0] ?? null) as JobRow | null);
  const machineUsers = ((usersRes.data ?? []) as MachineUser[]).sort(
    (a, b) => a.pin.length - b.pin.length || a.pin.localeCompare(b.pin),
  );
  const orphanPins = [...new Set(((pendingLan.data ?? []) as { pin: string }[]).map((p) => p.pin))];

  return (
    <div className="space-y-8">
      <Link href="/pengaturan" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-text">
        <ChevronLeft className="size-4" aria-hidden="true" /> Pengaturan
      </Link>
      <PageHeader
        eyebrow="Sistem"
        title="Mesin absensi"
        description="Masukkan absen dari mesin fingerprint (Fingerspot Revo) — lewat file dari flashdisk atau otomatis lewat jaringan kantor. Jam masuk = scan pertama; jam pulang = scan pertama sejak 1 jam sebelum jadwal pulang, scan berikutnya tidak menggeser jam pulang (tetap tercatat di log)."
      />

      {notMigrated && (
        <Alert variant="destructive">
          <AlertDescription>
            Database belum siap untuk mesin absensi. Jalankan migrasi <span className="font-mono">0061_machine_attendance.sql</span> dulu.
          </AlertDescription>
        </Alert>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">1. Impor file dari mesin</h2>
        <MesinImport preview={previewMachineFile} run={importMachineFile} setPin={setEmployeePin} employees={employees} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">2. PIN pegawai di mesin</h2>
        <p className="text-sm text-muted-foreground">
          Isi dengan nomor ID / PIN pegawai yang terdaftar di mesin (kolom EnNo). Absen hanya masuk untuk pegawai yang PIN-nya diisi.
          Absen yang dikoreksi HR tidak pernah ditimpa data mesin.
        </p>
        <MachineUsers job={job} users={machineUsers} employees={employees} request={requestMachineUsers} setPin={setEmployeePin} />
        <PinTable employees={employees} setPin={setEmployeePin} />
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Network className="size-5" aria-hidden="true" /> 3. Tarik otomatis lewat jaringan kantor
        </h2>
        <BridgeAlert health={health} />
        <MachineLogs job={logJob} defaultDari={`${todayWib.slice(0, 4)}-01-01`} defaultSampai={todayWib} request={requestMachineLogs} />
        <div className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            Token jembatan:{" "}
            {tokenSet ? <Badge variant="success">Aktif</Badge> : <Badge variant="neutral">Belum diatur</Badge>}
            {last ? (
              <span className="text-muted-foreground">
                · Data terakhir diterima {waktuFmt.format(new Date(last.created_at))}
                {last.sn ? ` dari mesin ${last.sn}` : ""}
              </span>
            ) : (
              <span className="text-muted-foreground">· Belum ada data dari jaringan</span>
            )}
          </p>
          <BridgeLine health={health} />
          <p className="text-muted-foreground">
            Tarik otomatis: tiap jam (menit ke-15) aplikasi meminta absen kemarin dan hari ini dari mesin, sebagai cadangan bila ada
            scan yang terlewat.{" "}
            {lastAuto
              ? `Terakhir ${waktuFmt.format(new Date(lastAuto.selesai_at ?? lastAuto.created_at))} (${
                  lastAuto.status === "selesai" ? "berhasil" : lastAuto.status === "gagal" ? "gagal" : "diproses"
                }).`
              : "Belum pernah berjalan."}
          </p>
          {orphanPins.length > 0 && (
            <p className="text-warning-foreground">
              Ada scan tersimpan dari PIN yang belum dipasangkan: <span className="font-mono">{orphanPins.join(", ")}</span>. Isi PIN-nya
              di tabel di atas; scan tersebut langsung dimasukkan ke absensi.
            </p>
          )}
          <p className="text-muted-foreground">
            Aplikasi berjalan di internet, jadi tidak bisa menjangkau mesin di jaringan kantor secara langsung. Program kecil
            <span className="font-mono"> mesin-bridge</span> di satu PC kantor (satu jaringan / Wi-Fi dengan mesin) membaca scan dari
            mesin lalu mengirimnya ke sini. Panduan pemasangan ada di <span className="font-mono">scripts/mesin-bridge/README.md</span>.
          </p>
        </div>
        <WindowsBridgeCard superAdmin={me.role === "super_admin"} tokenSet={tokenSet} />
      </section>
    </div>
  );
}

const serverIp = (h: { ip: string | null; port: number | null }) => `${h.ip ?? "IP laptop/PC jembatan"}:${h.port ?? 8014}`;

/** Warns above the pull button when the machine can't be reached through the bridge. */
function BridgeAlert({ health }: { health: BridgeHealth }) {
  if (health.state === "bridge_mati") {
    return (
      <Alert variant="warning">
        <Unplug aria-hidden="true" />
        <AlertDescription>
          Program jembatan tidak melapor sejak <b>{waktuFmt.format(new Date(health.sejak))}</b>. Pastikan laptop/PC jembatan menyala
          dan terhubung ke internet — tanpa itu, scan dan tarik absen tidak berjalan.
        </AlertDescription>
      </Alert>
    );
  }
  if (health.state === "mesin_putus") {
    return (
      <Alert variant="warning">
        <Unplug aria-hidden="true" />
        <AlertDescription>
          <span>
            Mesin tidak terhubung ke jembatan{health.sejak ? <> sejak <b>{waktuFmt.format(new Date(health.sejak))}</b></> : ""}. Tarik
            absen akan menunggu sampai mesin terhubung lagi.
          </span>{" "}
          <span>
            Di menu jaringan mesin, pastikan Server IP:Port = <b className="font-mono">{serverIp(health)}</b>. IP ini bisa berganti bila
            laptop/PC jembatan pindah jaringan atau restart.
          </span>
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}

function BridgeLine({ health }: { health: BridgeHealth }) {
  if (health.state === "tidak_diketahui") return null;
  return (
    <p className="flex flex-wrap items-center gap-2">
      Koneksi mesin:{" "}
      {health.state === "terhubung" ? (
        <>
          <Badge variant="success">Terhubung</Badge>
          <span className="text-muted-foreground">
            · terakhir {waktuFmt.format(new Date(health.mesinAt))} · Server IP di mesin <span className="font-mono">{serverIp(health)}</span>
          </span>
        </>
      ) : (
        <Badge variant="warning">{health.state === "bridge_mati" ? "Jembatan mati" : "Mesin terputus"}</Badge>
      )}
    </p>
  );
}

type JobRow = { id: string; status: string; kode_balasan: string | null; created_at: string };

/** The latest "Tarik data pegawai" request, folded with its per-PIN follow-ups. */
async function loadPullJob(db: Awaited<ReturnType<typeof createServerSupabaseClient>>, root: JobRow | null): Promise<PullJob | null> {
  if (!root) return null;
  const { data } = await db.from("mesin_commands").select("status").eq("induk_id", root.id).limit(2000);
  const kids = (data ?? []) as { status: string }[];
  const done = (st: string) => st === "selesai" || st === "gagal";
  const rinci = { total: kids.length, selesai: kids.filter((k) => done(k.status)).length };
  const expired = Date.now() - new Date(root.created_at).getTime() > COMMAND_TTL_MS;
  let tahap: PullJob["tahap"];
  if (root.status === "gagal") tahap = "gagal";
  else if (root.status === "selesai" && rinci.selesai === rinci.total) tahap = "selesai";
  else if (expired) tahap = root.status === "selesai" ? "selesai" : "kedaluwarsa";
  else tahap = root.status === "menunggu" ? "menunggu" : "dikirim";
  return { tahap, dibuat: root.created_at, kodeBalasan: root.kode_balasan, rinci };
}

type LogRow = { id: string; status: string; kode_balasan: string | null; created_at: string; hasil: unknown };

/** The latest "Tarik semua absen" request: its months (root + children) folded into one status. */
async function loadLogJob(db: Awaited<ReturnType<typeof createServerSupabaseClient>>, root: LogRow | null): Promise<LogJob | null> {
  if (!root) return null;
  const { data } = await db.from("mesin_commands").select("status, kode_balasan, hasil").eq("induk_id", root.id).limit(500);
  const rows = [root, ...((data ?? []) as Omit<LogRow, "id" | "created_at">[])];
  const done = rows.filter((r) => r.status === "selesai" || r.status === "gagal");
  let scan = 0;
  const times: string[] = [];
  for (const r of rows) {
    const h = (r.hasil ?? {}) as { jumlah_log?: unknown; dari?: unknown; sampai?: unknown };
    if (typeof h.jumlah_log === "number") scan += h.jumlah_log;
    if (typeof h.dari === "string") times.push(h.dari);
    if (typeof h.sampai === "string") times.push(h.sampai);
  }
  times.sort();
  const failed = rows.find((r) => r.status === "gagal");
  const expired = Date.now() - new Date(root.created_at).getTime() > COMMAND_TTL_MS;
  const tahap: LogJob["tahap"] =
    done.length === rows.length ? (scan === 0 && failed ? "gagal" : "selesai") : expired ? "kedaluwarsa" : "berjalan";
  return {
    tahap,
    dibuat: root.created_at,
    bulan: { total: rows.length, selesai: done.length },
    scan,
    dari: times[0] ?? null,
    sampai: times[times.length - 1] ?? null,
    kodeBalasan: failed?.kode_balasan ?? null,
  };
}

/** Moving the bridge to an always-on Windows PC with tapabsen-bridge.exe. */
function WindowsBridgeCard({ superAdmin, tokenSet }: { superAdmin: boolean; tokenSet: boolean }) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <MonitorDown className="size-4" aria-hidden="true" /> Pasang jembatan di PC Windows kantor
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
        <li>
          Salin <span className="font-mono">tapabsen-bridge.exe</span> ke PC yang menyala 24 jam (dibuat sekali dengan{" "}
          <span className="font-mono">npm run build:bridge-windows</span>).
        </li>
        <li>Di PC itu, buka halaman ini dan unduh konfigurasi di bawah (tersimpan di folder Downloads).</li>
        <li>
          Double-click <span className="font-mono">tapabsen-bridge.exe</span>, izinkan sebagai Administrator. Program memasang
          dirinya sebagai layanan dan menampilkan Server IP untuk diisi di mesin.
        </li>
        <li>Setelah scan masuk lewat PC baru, matikan jembatan lama, lalu hapus bridge.env dari folder Downloads.</li>
      </ol>
      {superAdmin ? (
        tokenSet ? (
          <Button asChild variant="outline" size="sm">
            <a href="/pengaturan/mesin-absensi/bridge-env" download>
              <Download className="size-4" aria-hidden="true" /> Unduh konfigurasi (bridge.env)
            </a>
          </Button>
        ) : (
          <p className="text-warning-foreground">Atur MESIN_ABSENSI_TOKEN di server dulu.</p>
        )
      ) : (
        <p className="text-muted-foreground">Konfigurasi berisi token rahasia, jadi hanya super admin yang dapat mengunduhnya.</p>
      )}
    </div>
  );
}

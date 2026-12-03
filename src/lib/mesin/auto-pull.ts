import type { SupabaseClient } from "@supabase/supabase-js";
import { COMMAND_TTL_MS, type LogWindow } from "./commands";

/**
 * Tarik otomatis (0077): every hour the app asks the machine, through the LAN
 * bridge, for its log of yesterday + today. Scans normally arrive in real time
 * (push), so this is the safety net for anything missed while the bridge, the
 * PC or the internet was down. Re-sending known scans is harmless: the server
 * ignores duplicates, never overrides HR corrections or final payroll months.
 *
 * Automatic requests have diminta_oleh = null, which keeps them out of the
 * manual "Tarik semua absen" status on the settings page.
 */
export const AUTO_PULL_DAYS = 2;
/** Don't queue for a bridge that hasn't reported in this long (it would just expire). */
export const BRIDGE_FRESH_MS = 15 * 60_000;

/**
 * Jakarta-calendar window: (days-1) days ago 00:00:00 to today 23:59:59.
 * Never across New Year: the Revo's binary records carry no year and the
 * bridge takes it from begin_time, so 1 Jan scans would land a year early.
 * On 1 Jan only today is pulled (31 Dec was covered by that day's runs).
 */
export function autoPullWindow(now: Date, days = AUTO_PULL_DAYS): LogWindow {
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d).replaceAll("-", "");
  const today = fmt(now);
  let from = fmt(new Date(now.getTime() - (days - 1) * 86_400_000));
  if (from.slice(0, 4) !== today.slice(0, 4)) from = today;
  return { begin_time: `${from}000000`, end_time: `${today}235959` };
}

export type AutoPullResult =
  | { ok: true; queued: true; window: LogWindow }
  | { ok: true; queued: false; reason: "no-token" | "bridge-offline" | "busy" }
  | { ok: false; error: string };

/** `service` must be the service-role client. */
export async function queueAutoLogPull(service: SupabaseClient, now = new Date()): Promise<AutoPullResult> {
  if ((process.env.MESIN_ABSENSI_TOKEN ?? "").length < 24) return { ok: true, queued: false, reason: "no-token" };

  const { data: status } = await service.from("mesin_bridge_status").select("bridge_at").eq("id", "utama").maybeSingle();
  const seen = status?.bridge_at ? Date.parse(status.bridge_at) : 0;
  if (!seen || now.getTime() - seen > BRIDGE_FRESH_MS) return { ok: true, queued: false, reason: "bridge-offline" };

  const { data: active, error: readErr } = await service
    .from("mesin_commands")
    .select("id")
    .eq("cmd_code", "GET_LOG_DATA")
    .in("status", ["menunggu", "diambil"])
    .gt("created_at", new Date(now.getTime() - COMMAND_TTL_MS).toISOString())
    .limit(1);
  if (readErr) return { ok: false, error: readErr.message };
  if (active?.length) return { ok: true, queued: false, reason: "busy" };

  const window = autoPullWindow(now);
  const { error } = await service.from("mesin_commands").insert({ cmd_code: "GET_LOG_DATA", params: window, diminta_oleh: null });
  if (error) return { ok: false, error: error.message };
  return { ok: true, queued: true, window };
}

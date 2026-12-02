import type { SupabaseClient } from "@supabase/supabase-js";
import { IDENTITY_BUCKET, IDENTITY_DOCS, shouldPurgeFiles, type IdentityRow } from "./identity";

/**
 * Daily (pg_cron, 0073): delete the KTP / NPWP / buku tabungan photos of
 * people nonaktif for over a year. The numbers stay (tax archive). Statuses
 * are left as they were: the data was verified, only the photo is gone.
 * `db` must be the service-role client.
 */
export async function purgeIdentityFiles(db: SupabaseClient, now = new Date()) {
  const { data: emps, error } = await db.from("employees").select("id, nonaktif_sejak").eq("status", "nonaktif");
  if (error) {
    console.error("purgeIdentityFiles: employees query failed", error);
    return { ok: false as const };
  }
  const due = (emps ?? []).filter((e) => shouldPurgeFiles(e.nonaktif_sejak, now)).map((e) => e.id as string);
  if (due.length === 0) return { ok: true as const, employees: 0, files: 0 };

  const { data: rows, error: rowsErr } = await db.from("employee_identity").select("*").in("employee_id", due);
  if (rowsErr) {
    console.error("purgeIdentityFiles: identity query failed", rowsErr);
    return { ok: false as const };
  }
  let files = 0;
  let employees = 0;
  for (const r of (rows ?? []) as IdentityRow[]) {
    const paths = IDENTITY_DOCS.map((d) => r[`${d}_file`]).filter((p): p is string => !!p);
    if (paths.length === 0) continue;
    const { error: rmErr } = await db.storage.from(IDENTITY_BUCKET).remove(paths);
    if (rmErr) {
      console.error("purgeIdentityFiles: remove failed", r.employee_id, rmErr);
      continue;
    }
    const { error: upErr } = await db
      .from("employee_identity")
      .update({ ktp_file: null, npwp_file: null, rekening_file: null })
      .eq("employee_id", r.employee_id);
    if (upErr) console.error("purgeIdentityFiles: update failed", r.employee_id, upErr);
    files += paths.length;
    employees += 1;
  }
  return { ok: true as const, employees, files };
}

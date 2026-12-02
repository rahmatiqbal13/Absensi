"use server";

import { redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/auth/session";
import { currentSessionId, issueMfaCode, verifyMfaCode } from "@/lib/auth/mfa";
import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { clientIp, withinRateLimit } from "@/lib/security/rate-limit";

type Result = { ok: true } | { ok: false; error: string };

async function context() {
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me || !me.email || (me.role !== "hr_admin" && me.role !== "super_admin")) return null;
  const sessionId = await currentSessionId(db);
  if (!sessionId) return null;
  return { me, sessionId };
}

async function audit(actorId: string, aksi: string, detail: Record<string, unknown> = {}) {
  const { error } = await createServiceRoleSupabaseClient()
    .from("audit_logs")
    .insert({ actor_id: actorId, target_employee_id: actorId, aksi, detail: { ...detail, ip: await clientIp() }, is_self_action: true });
  if (error) console.error(`${aksi}: audit insert failed`, error);
}

/** Emails a fresh code for this login. At most 5 per 15 minutes per account. */
export async function sendLoginCode(): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: "Sesi tidak valid. Silakan masuk lagi." };
  const service = createServiceRoleSupabaseClient();
  const allowed = await withinRateLimit(service, [{ key: `mfa:send:${ctx.me.id}`, max: 5, windowSeconds: 15 * 60 }]);
  if (!allowed) return { ok: false, error: "Terlalu sering meminta kode. Tunggu beberapa menit." };
  return issueMfaCode(service, { id: ctx.me.id, email: ctx.me.email, nama: ctx.me.nama }, ctx.sessionId);
}

export async function submitLoginCode(next: string | null, formData: FormData): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: "Sesi tidak valid. Silakan masuk lagi." };
  const service = createServiceRoleSupabaseClient();
  // Brute force guard across codes (each code also allows only 5 tries).
  const allowed = await withinRateLimit(service, [{ key: `mfa:verify:${ctx.me.id}`, max: 15, windowSeconds: 15 * 60 }]);
  if (!allowed) return { ok: false, error: "Terlalu banyak percobaan. Tunggu 15 menit." };

  const r = await verifyMfaCode(service, ctx.me.id, ctx.sessionId, String(formData.get("kode") ?? ""));
  if (!r.ok) {
    if (r.locked) await audit(ctx.me.id, "mfa_failed", {});
    return r;
  }
  await audit(ctx.me.id, "mfa_verified");
  // Only same-site paths: never an open redirect.
  const safe = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  redirect(safe);
}

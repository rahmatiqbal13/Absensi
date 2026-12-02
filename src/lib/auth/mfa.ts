/**
 * Verifikasi dua langkah lewat email for HR admin / super admin (0076).
 * A code is bound to one login session (the JWT's session_id); entering it
 * writes mfa_sessions, which the database's role helpers check. All tables
 * here are service-role only.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeHtml, sendEmail } from "@/lib/email/send";

export const MFA_CODE_TTL_MIN = 10;
export const MFA_MAX_ATTEMPTS = 5;
export const MFA_SESSION_HOURS = 12;

export type MfaStatus = { required: boolean; verified: boolean };

/** Session id of the signed-in user's current login (from the verified JWT claims). */
export async function currentSessionId(db: SupabaseClient): Promise<string | null> {
  const { data } = await db.auth.getClaims();
  const sid = (data?.claims as { session_id?: unknown } | undefined)?.session_id;
  return typeof sid === "string" && /^[0-9a-f-]{36}$/i.test(sid) ? sid : null;
}

export function hashCode(code: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${code}`).digest("hex");
}

export function newCode(): { code: string; salt: string; hash: string } {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const salt = randomBytes(16).toString("hex");
  return { code, salt, hash: hashCode(code, salt) };
}

export function codeMatches(input: string, salt: string, hash: string): boolean {
  if (!/^\d{6}$/.test(input)) return false;
  const a = Buffer.from(hashCode(input, salt), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** "r•••••@gmail.com" for the page, so a shoulder-surfer doesn't learn the address. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user.slice(0, 1)}${"•".repeat(Math.max(2, Math.min(6, user.length - 1)))}@${domain}`;
}

/** Creates a code for this session (replacing earlier ones) and emails it. */
export async function issueMfaCode(
  service: SupabaseClient,
  user: { id: string; email: string; nama: string },
  sessionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { code, salt, hash } = newCode();
  await service.from("mfa_codes").delete().eq("session_id", sessionId);
  const { error } = await service.from("mfa_codes").insert({
    user_id: user.id,
    session_id: sessionId,
    code_hash: hash,
    salt,
    expires_at: new Date(Date.now() + MFA_CODE_TTL_MIN * 60_000).toISOString(),
  });
  if (error) {
    console.error("issueMfaCode: insert failed", error);
    return { ok: false, error: "Gagal membuat kode. Sudahkah migrasi 0076 dijalankan?" };
  }
  const sent = await sendEmail({
    to: user.email,
    subject: `Kode verifikasi login: ${code}`,
    text:
      `Halo ${user.nama},\n\nKode verifikasi login Anda: ${code}\n\nBerlaku ${MFA_CODE_TTL_MIN} menit. ` +
      "Jangan berikan kode ini kepada siapa pun, termasuk yang mengaku dari HR atau IT.\n\n" +
      "Bila Anda tidak sedang login, segera ganti kata sandi Anda.",
    html:
      `<p>Halo ${escapeHtml(user.nama)},</p><p>Kode verifikasi login Anda:</p>` +
      `<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>` +
      `<p>Berlaku ${MFA_CODE_TTL_MIN} menit. Jangan berikan kode ini kepada siapa pun, termasuk yang mengaku dari HR atau IT.</p>` +
      "<p>Bila Anda tidak sedang login, segera ganti kata sandi Anda.</p>",
  });
  if (!sent.sent) {
    await service.from("mfa_codes").delete().eq("session_id", sessionId);
    return { ok: false, error: "Email kode tidak terkirim. Hubungi admin (pengiriman email belum dikonfigurasi?)." };
  }
  return { ok: true };
}

/** Checks the code; on success marks the session verified for MFA_SESSION_HOURS. */
export async function verifyMfaCode(
  service: SupabaseClient,
  userId: string,
  sessionId: string,
  input: string,
): Promise<{ ok: true } | { ok: false; error: string; locked?: boolean }> {
  const { data: row } = await service
    .from("mfa_codes")
    .select("id, code_hash, salt, attempts, expires_at")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row || Date.parse(row.expires_at) <= Date.now()) return { ok: false, error: "Kode kedaluwarsa. Kirim kode baru." };
  if (row.attempts >= MFA_MAX_ATTEMPTS) return { ok: false, error: "Terlalu banyak percobaan. Kirim kode baru.", locked: true };

  if (!codeMatches(input.trim(), row.salt, row.code_hash)) {
    await service.from("mfa_codes").update({ attempts: row.attempts + 1 }).eq("id", row.id);
    const left = MFA_MAX_ATTEMPTS - row.attempts - 1;
    return left > 0
      ? { ok: false, error: `Kode salah. Sisa ${left} percobaan.` }
      : { ok: false, error: "Terlalu banyak percobaan. Kirim kode baru.", locked: true };
  }

  await service.from("mfa_codes").delete().eq("session_id", sessionId);
  // Housekeeping: this user's expired verifications.
  await service.from("mfa_sessions").delete().eq("user_id", userId).lt("expires_at", new Date().toISOString());
  const { error } = await service.from("mfa_sessions").upsert({
    session_id: sessionId,
    user_id: userId,
    verified_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + MFA_SESSION_HOURS * 3_600_000).toISOString(),
  });
  if (error) {
    console.error("verifyMfaCode: session insert failed", error);
    return { ok: false, error: "Gagal menyimpan verifikasi. Coba lagi." };
  }
  return { ok: true };
}

export { mfaExempt } from "./mfa-paths";

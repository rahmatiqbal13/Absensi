"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/auth/session";
import { normalizeHex } from "@/lib/branding/accent";
import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { currentSessionId, verifyMfaCode } from "@/lib/auth/mfa";
import { HR_MFA_AVAILABLE } from "@/lib/auth/mfa-paths";
import { CONTRACT_SETTINGS_COLUMNS } from "@/lib/employees/contract-settings";
import { parseKlausul } from "@/lib/employees/contract-clauses";

type Result = { ok: true } | { ok: false; error: string };

const ACCEPTED = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const MAX_BYTES = 512 * 1024;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

async function gate() {
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me || me.role !== "super_admin") {
    return { db, me: null, denied: { ok: false as const, error: "Tidak diizinkan." } };
  }
  return { db, me, denied: null };
}

export async function saveAppSettings(formData: FormData): Promise<Result> {
  const { db, me, denied } = await gate();
  if (denied) return denied;

  const namaInstansi = String(formData.get("nama_instansi") ?? "").trim();
  const namaSingkat = String(formData.get("nama_singkat") ?? "").trim();
  const warnaAksen = String(formData.get("warna_aksen") ?? "").trim();
  const tagline = String(formData.get("tagline") ?? "").trim() || null;
  const alamat = String(formData.get("alamat") ?? "").trim() || null;
  const telepon = String(formData.get("telepon") ?? "").trim() || null;
  const email = String(formData.get("email") ?? "").trim() || null;

  if (!namaInstansi) return { ok: false, error: "Nama instansi wajib diisi." };
  if (!namaSingkat) return { ok: false, error: "Nama singkat wajib diisi." };
  if (!HEX_RE.test(warnaAksen)) return { ok: false, error: "Format warna aksen harus #RRGGBB." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { ok: false, error: "Format email tidak valid." };
  }

  const { data, error } = await db
    .from("app_settings")
    .update({
      nama_instansi: namaInstansi,
      nama_singkat: namaSingkat,
      tagline,
      alamat,
      telepon,
      email,
      warna_aksen: normalizeHex(warnaAksen),
      updated_at: new Date().toISOString(),
      updated_by: me!.id,
    })
    .eq("id", 1)
    .select("id");
  if (error) {
    console.error("saveAppSettings: update failed", error);
    return { ok: false, error: "Gagal menyimpan pengaturan instansi." };
  }
  if (!data || data.length === 0) {
    return { ok: false, error: "Gagal menyimpan — Anda tidak berhak atau data tidak ditemukan." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function uploadLogo(formData: FormData): Promise<Result> {
  const { db, denied } = await gate();
  if (denied) return denied;

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Pilih berkas logo." };
  }
  if (!ACCEPTED.includes(file.type)) {
    return { ok: false, error: "Logo harus PNG, JPG, WEBP, atau SVG." };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, error: "Ukuran logo maksimal 512 KB." };
  }

  const ext = file.type === "image/svg+xml" ? "svg" : file.type.split("/")[1];
  const path = `logo-${Date.now()}.${ext}`;

  const { error: upErr } = await db.storage.from("branding").upload(path, file, { upsert: true });
  if (upErr) {
    console.error("uploadLogo: upload failed", upErr);
    return { ok: false, error: "Gagal mengunggah logo." };
  }

  const { data: current } = await db.from("app_settings").select("logo_url").eq("id", 1).maybeSingle();
  const oldPath = current?.logo_url;

  const { data: updRows, error: updErr } = await db
    .from("app_settings")
    .update({ logo_url: path })
    .eq("id", 1)
    .select("id");
  if (updErr) {
    console.error("uploadLogo: settings update failed", updErr);
    return { ok: false, error: "Gagal menyimpan logo." };
  }
  if (!updRows || updRows.length === 0) {
    return { ok: false, error: "Gagal menyimpan — Anda tidak berhak atau data tidak ditemukan." };
  }
  if (oldPath && oldPath !== path) {
    const { error: rmErr } = await db.storage.from("branding").remove([oldPath]);
    if (rmErr) console.error("uploadLogo: old logo cleanup failed", rmErr);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeLogo(): Promise<Result> {
  const { db, denied } = await gate();
  if (denied) return denied;

  const { data: current } = await db.from("app_settings").select("logo_url").eq("id", 1).maybeSingle();
  const oldPath = current?.logo_url;

  const { data: rmRows, error } = await db
    .from("app_settings")
    .update({ logo_url: null })
    .eq("id", 1)
    .select("id");
  if (error) {
    console.error("removeLogo: update failed", error);
    return { ok: false, error: "Gagal menghapus logo." };
  }
  if (!rmRows || rmRows.length === 0) {
    return { ok: false, error: "Gagal menghapus — Anda tidak berhak atau data tidak ditemukan." };
  }
  if (oldPath) {
    const { error: rmErr } = await db.storage.from("branding").remove([oldPath]);
    if (rmErr) console.error("removeLogo: file cleanup failed", rmErr);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const CONTRACT_MAX: Record<keyof typeof CONTRACT_SETTINGS_COLUMNS, number> = {
  penandatanganNama: 150,
  penandatanganNip: 30,
  penandatanganJabatan: 200,
  unitKerja: 150,
  singkatanInstansi: 50,
  tempat: 300,
  kota: 60,
  ketentuanIstirahat: 600,
};

/** PIHAK PERTAMA and the fixed lines of the generated surat perjanjian kerja (0071). */
export async function saveContractSettings(formData: FormData): Promise<Result> {
  const { db, denied } = await gate();
  if (denied) return denied;

  const update: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(CONTRACT_SETTINGS_COLUMNS) as [keyof typeof CONTRACT_SETTINGS_COLUMNS, string][]) {
    const v = String(formData.get(col) ?? "").trim();
    if (v.length > CONTRACT_MAX[key]) return { ok: false, error: "Salah satu isian terlalu panjang." };
    update[col] = v || null;
  }
  if (formData.has("kontrak_klausul_standar")) {
    const k = parseKlausul(formData.get("kontrak_klausul_standar"));
    if (!k.ok) return k;
    update.kontrak_klausul_standar = k.value;
  }
  const { data, error } = await db.from("app_settings").update(update).eq("id", 1).select("id");
  if (error) {
    console.error("saveContractSettings: update failed", error);
    return { ok: false, error: "Gagal menyimpan pengaturan kontrak. Sudahkah migrasi 0071 dijalankan?" };
  }
  if (!data || data.length === 0) {
    return { ok: false, error: "Gagal menyimpan — Anda tidak berhak atau data tidak ditemukan." };
  }
  revalidatePath("/pengaturan/instansi");
  return { ok: true };
}

/**
 * Turns verifikasi dua langkah (0076) on — only after the super admin entered
 * a code from their own email, so delivery is proven before HR depends on it.
 * The same code verifies the current session, so nobody is locked out.
 */
export async function enableHrMfa(formData: FormData): Promise<Result> {
  const { db, me, denied } = await gate();
  if (denied) return denied;
  if (!HR_MFA_AVAILABLE) return { ok: false, error: "Verifikasi dua langkah sedang dijeda." };
  const sessionId = await currentSessionId(db);
  if (!sessionId) return { ok: false, error: "Sesi tidak valid. Silakan masuk lagi." };
  const service = createServiceRoleSupabaseClient();
  const r = await verifyMfaCode(service, me!.id, sessionId, String(formData.get("kode") ?? ""));
  if (!r.ok) return r;
  return setHrMfa(db, me!.id, true);
}

export async function disableHrMfa(): Promise<Result> {
  const { db, me, denied } = await gate();
  if (denied) return denied;
  return setHrMfa(db, me!.id, false);
}

async function setHrMfa(db: Awaited<ReturnType<typeof createServerSupabaseClient>>, actorId: string, on: boolean): Promise<Result> {
  // Through RLS (app_settings_write → is_super_admin()), not the service role.
  const { data, error } = await db.from("app_settings").update({ mfa_hr_wajib: on }).eq("id", 1).select("id");
  if (error || !data?.length) {
    console.error("setHrMfa: update failed", error);
    return { ok: false, error: "Gagal menyimpan. Sudahkah migrasi 0076 dijalankan?" };
  }
  const { error: auditErr } = await createServiceRoleSupabaseClient()
    .from("audit_logs")
    .insert({ actor_id: actorId, target_employee_id: actorId, aksi: on ? "mfa_enabled" : "mfa_disabled", detail: {} });
  if (auditErr) console.error("setHrMfa: audit failed", auditErr);
  revalidatePath("/pengaturan/instansi");
  return { ok: true };
}

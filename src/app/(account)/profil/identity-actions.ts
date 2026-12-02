"use server";

import { revalidatePath } from "next/cache";
import { getCurrentEmployee } from "@/lib/auth/session";
import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { createNotifications } from "@/lib/notifications/create";
import { paths } from "@/lib/routing/paths";
import {
  DOC_LABEL,
  EMPTY_IDENTITY,
  IDENTITY_BUCKET,
  IDENTITY_DOCS,
  IDENTITY_MIME,
  MAX_IDENTITY_FILE_BYTES,
  SECRET_FIELDS,
  applyDocChange,
  identityFilePath,
  isIdentityPathFor,
  sniffMime,
  validateDocInput,
  verifyDoc,
  type IdentityDoc,
  type IdentityRow,
  type SecretField,
} from "@/lib/employees/identity";

/**
 * Identitas & rekening writes (0073). The table has no write policy: these
 * actions check who is asking, then write with the service role.
 * `targetId` null (or the caller's own id) = the employee's own data, even for
 * an HR user — HR's own bank account still needs another HR to verify it.
 */

type Result = { ok: true } | { ok: false; error: string };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isDoc = (d: unknown): d is IdentityDoc => (IDENTITY_DOCS as readonly unknown[]).includes(d);

async function access(targetId: string | null) {
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me) return null;
  if (!targetId || targetId === me.id) return { me, targetId: me.id, byHr: false };
  if (!UUID_RE.test(targetId)) return null;
  if (me.role !== "hr_admin" && me.role !== "super_admin") return null;
  return { me, targetId, byHr: true };
}

async function loadRow(employeeId: string): Promise<IdentityRow | null> {
  const { data, error } = await createServiceRoleSupabaseClient()
    .from("employee_identity")
    .select("*")
    .eq("employee_id", employeeId)
    .maybeSingle();
  if (error) {
    console.error("identity: load failed", error);
    return null;
  }
  return (data as IdentityRow | null) ?? EMPTY_IDENTITY(employeeId);
}

async function saveRow(row: IdentityRow): Promise<boolean> {
  const { error } = await createServiceRoleSupabaseClient()
    .from("employee_identity")
    .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "employee_id" });
  if (error) console.error("identity: save failed", error);
  return !error;
}

async function audit(actorId: string, targetId: string, aksi: string, detail: Record<string, unknown>) {
  const { error } = await createServiceRoleSupabaseClient()
    .from("audit_logs")
    .insert({ actor_id: actorId, target_employee_id: targetId, aksi, detail, is_self_action: actorId === targetId });
  if (error) console.error(`${aksi}: audit insert failed`, error);
}

/** Tell every other active HR user that an employee's document waits for verification. */
async function notifyHr(employeeId: string, doc: IdentityDoc) {
  const service = createServiceRoleSupabaseClient();
  const [{ data: emp }, { data: hr }] = await Promise.all([
    service.from("employees").select("nama, slug").eq("id", employeeId).maybeSingle(),
    service.from("employees").select("id").eq("status", "aktif").in("role", ["hr_admin", "super_admin"]),
  ]);
  if (!emp) return;
  const kunci = `${employeeId}:${doc}:${Date.now()}`;
  await createNotifications(
    service,
    (hr ?? [])
      .filter((h) => h.id !== employeeId)
      .map((h) => ({
        employee_id: h.id,
        jenis: "dokumen" as const,
        kunci,
        judul: `${DOC_LABEL[doc]} ${emp.nama} perlu diverifikasi`,
        isi:
          doc === "rekening"
            ? "Rekening baru belum dipakai untuk gaji sampai diverifikasi. Cocokkan dengan buku tabungan."
            : "Cocokkan dengan dokumen aslinya, lalu tandai terverifikasi.",
        link: paths.karyawan(emp.slug),
      })),
  );
}

function revalidate() {
  revalidatePath("/profil");
  revalidatePath("/karyawan/[slug]", "page");
}

async function commit(
  ctx: NonNullable<Awaited<ReturnType<typeof access>>>,
  prev: IdentityRow,
  next: IdentityRow,
  doc: IdentityDoc,
  aksi: string,
  detail: Record<string, unknown> = {},
): Promise<Result> {
  if (!(await saveRow(next))) return { ok: false, error: "Gagal menyimpan. Sudahkah migrasi 0073 dijalankan?" };
  await audit(ctx.me.id, ctx.targetId, aksi, { dokumen: doc, status: next[`${doc}_status`], ...detail });
  const becameWaiting = next[`${doc}_status`] === "menunggu" && JSON.stringify(prev) !== JSON.stringify(next);
  if (!ctx.byHr && becameWaiting) await notifyHr(ctx.targetId, doc);
  revalidate();
  return { ok: true };
}

export async function saveIdentityDoc(targetId: string | null, doc: IdentityDoc, formData: FormData): Promise<Result> {
  const ctx = await access(targetId);
  if (!ctx) return { ok: false, error: "Tidak diizinkan." };
  if (!isDoc(doc)) return { ok: false, error: "Dokumen tidak valid." };
  const prev = await loadRow(ctx.targetId);
  if (!prev) return { ok: false, error: "Gagal memuat data. Sudahkah migrasi 0073 dijalankan?" };
  // Full numbers never reach the browser, so their inputs start empty:
  // left empty = keep the stored number (clear with hapus=1).
  const raw: Record<string, unknown> = Object.fromEntries(formData);
  if (raw.hapus !== "1") {
    for (const f of SECRET_FIELDS) if (f in raw && !String(raw[f]).trim()) raw[f] = prev[f] ?? "";
  }
  const parsed = validateDocInput(doc, raw);
  if (!parsed.ok) return parsed;
  const next = applyDocChange(prev, doc, { values: parsed.value }, ctx.byHr);
  return commit(ctx, prev, next, doc, "identity_updated");
}

/** HR confirms the data matches the original. Not for one's own data. */
export async function verifyIdentityDoc(targetId: string, doc: IdentityDoc): Promise<Result> {
  const ctx = await access(targetId);
  if (!ctx?.byHr) return { ok: false, error: "Hanya HR yang dapat memverifikasi data karyawan lain." };
  if (!isDoc(doc)) return { ok: false, error: "Dokumen tidak valid." };
  const prev = await loadRow(ctx.targetId);
  if (!prev) return { ok: false, error: "Gagal memuat data." };
  const next = verifyDoc(prev, doc);
  if (next === prev) return { ok: false, error: "Belum ada data untuk diverifikasi." };
  return commit(ctx, prev, next, doc, "identity_verified");
}

/** Full number on request. Every reveal of someone else's data is audit-logged. */
export async function revealIdentityField(
  targetId: string | null,
  field: SecretField,
): Promise<{ ok: true; value: string | null } | { ok: false; error: string }> {
  const ctx = await access(targetId);
  if (!ctx) return { ok: false, error: "Tidak diizinkan." };
  if (!(SECRET_FIELDS as readonly string[]).includes(field)) return { ok: false, error: "Data tidak valid." };
  const row = await loadRow(ctx.targetId);
  if (!row) return { ok: false, error: "Gagal memuat data." };
  if (ctx.byHr) await audit(ctx.me.id, ctx.targetId, "identity_revealed", { field });
  return { ok: true, value: row[field] };
}

/** Step 1 of a photo upload: one-time signed URL, the browser uploads straight to storage. */
export async function prepareIdentityUpload(
  targetId: string | null,
  doc: IdentityDoc,
  mime: string,
): Promise<{ ok: true; path: string; token: string } | { ok: false; error: string }> {
  const ctx = await access(targetId);
  if (!ctx) return { ok: false, error: "Tidak diizinkan." };
  if (!isDoc(doc)) return { ok: false, error: "Dokumen tidak valid." };
  if (!(IDENTITY_MIME as readonly string[]).includes(mime)) return { ok: false, error: "Berkas harus JPG, PNG, WEBP, atau PDF." };
  const path = identityFilePath(ctx.targetId, doc, mime as (typeof IDENTITY_MIME)[number]);
  const { data, error } = await createServiceRoleSupabaseClient().storage.from(IDENTITY_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("prepareIdentityUpload failed", error);
    return { ok: false, error: "Gagal menyiapkan unggahan. Sudahkah migrasi 0073 dijalankan?" };
  }
  return { ok: true, path: data.path, token: data.token };
}

/** Step 2: check the uploaded object, attach it, drop the previous photo. */
export async function finalizeIdentityUpload(targetId: string | null, doc: IdentityDoc, path: string): Promise<Result> {
  const ctx = await access(targetId);
  if (!ctx) return { ok: false, error: "Tidak diizinkan." };
  if (!isDoc(doc) || !isIdentityPathFor(path, ctx.targetId, doc)) return { ok: false, error: "Berkas tidak valid." };

  const bucket = createServiceRoleSupabaseClient().storage.from(IDENTITY_BUCKET);
  const { data: blob, error: dlErr } = await bucket.download(path);
  if (dlErr || !blob) return { ok: false, error: "Berkas belum terunggah. Coba lagi." };
  const mime = sniffMime(new Uint8Array(await blob.slice(0, 12).arrayBuffer()));
  if (!mime || blob.size > MAX_IDENTITY_FILE_BYTES) {
    await bucket.remove([path]);
    return { ok: false, error: "Berkas harus JPG, PNG, WEBP, atau PDF, maksimal 5 MB." };
  }

  const prev = await loadRow(ctx.targetId);
  if (!prev) {
    await bucket.remove([path]);
    return { ok: false, error: "Gagal memuat data." };
  }
  const next = applyDocChange(prev, doc, { file: path }, ctx.byHr);
  const res = await commit(ctx, prev, next, doc, "identity_file_uploaded");
  if (!res.ok) {
    await bucket.remove([path]);
    return res;
  }
  const old = prev[`${doc}_file`];
  if (old && old !== path) {
    const { error } = await bucket.remove([old]);
    if (error) console.error("finalizeIdentityUpload: old file cleanup failed", error);
  }
  return res;
}

export async function removeIdentityFile(targetId: string | null, doc: IdentityDoc): Promise<Result> {
  const ctx = await access(targetId);
  if (!ctx) return { ok: false, error: "Tidak diizinkan." };
  if (!isDoc(doc)) return { ok: false, error: "Dokumen tidak valid." };
  const prev = await loadRow(ctx.targetId);
  const old = prev?.[`${doc}_file`];
  if (!prev || !old) return { ok: false, error: "Belum ada berkas." };
  const res = await commit(ctx, prev, applyDocChange(prev, doc, { file: null }, ctx.byHr), doc, "identity_file_removed");
  if (res.ok) {
    const { error } = await createServiceRoleSupabaseClient().storage.from(IDENTITY_BUCKET).remove([old]);
    if (error) console.error("removeIdentityFile: cleanup failed", error);
  }
  return res;
}

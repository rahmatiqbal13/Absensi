"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { routePatterns } from "@/lib/routing/paths";
import { STATUS_KONTRAK_FOR, sortContracts, validateContractInput, type Contract } from "@/lib/employees/contracts";
import {
  CONTRACT_DOCUMENT_BUCKET,
  MAX_CONTRACT_SCAN_BYTES,
  contractScanPath,
  isScanPathFor,
  looksLikePdf,
} from "@/lib/employees/contract-files";
import { validatePersonalData } from "@/lib/employees/personal-data";
import { parseGaji, parseKlausul } from "@/lib/employees/contract-clauses";
import { toJakartaDateOnly } from "@/lib/attendance/jakarta-date";

type Result = { ok: true } | { ok: false; error: string };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function hrOnly() {
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me || (me.role !== "hr_admin" && me.role !== "super_admin")) return { db, me: null };
  return { db, me };
}

/** Keeps employees.status_kontrak (shown on slips, used for interns) in step with the latest contract. */
async function syncStatusKontrak(db: Awaited<ReturnType<typeof createServerSupabaseClient>>, employeeId: string) {
  const { data } = await db
    .from("employee_contracts")
    .select("id, jenis, tanggal_mulai, tanggal_selesai, catatan")
    .eq("employee_id", employeeId);
  const latest = sortContracts((data ?? []) as Contract[])[0];
  if (!latest) return;
  const { error } = await db.from("employees").update({ status_kontrak: STATUS_KONTRAK_FOR[latest.jenis] }).eq("id", employeeId);
  if (error) console.error("syncStatusKontrak: update failed", error);
}

async function audit(actorId: string, employeeId: string, aksi: string, detail: Record<string, unknown>) {
  const { error } = await createServiceRoleSupabaseClient()
    .from("audit_logs")
    .insert({ actor_id: actorId, target_employee_id: employeeId, aksi, detail });
  if (error) console.error(`${aksi}: audit insert failed`, error);
}

export async function addContract(employeeId: string, formData: FormData): Promise<Result> {
  const { db, me } = await hrOnly();
  if (!me) return { ok: false, error: "Tidak diizinkan." };
  if (!UUID_RE.test(employeeId)) return { ok: false, error: "Karyawan tidak valid." };

  const parsed = validateContractInput({
    jenis: formData.get("jenis"),
    tanggalMulai: formData.get("tanggalMulai"),
    tanggalSelesai: formData.get("tanggalSelesai"),
    catatan: formData.get("catatan"),
  });
  if (!parsed.ok) return parsed;
  const v = parsed.value;
  const terms = parseTerms(formData);
  if (!terms.ok) return terms;

  const { error } = await db.from("employee_contracts").insert({
    ...terms.value,
    employee_id: employeeId,
    jenis: v.jenis,
    tanggal_mulai: v.tanggalMulai,
    tanggal_selesai: v.tanggalSelesai,
    catatan: v.catatan,
    created_by: me.id,
  });
  if (error) {
    console.error("addContract: insert failed", error);
    return { ok: false, error: "Gagal menyimpan kontrak." };
  }
  await syncStatusKontrak(db, employeeId);
  await audit(me.id, employeeId, "contract_added", {
    jenis: v.jenis,
    tanggal_mulai: v.tanggalMulai,
    tanggal_selesai: v.tanggalSelesai,
    klausul: "klausul_khusus" in terms.value ? (terms.value.klausul_khusus as unknown[]).length : 0,
    gaji_kontrak: terms.value.gaji_kontrak ?? null,
  });
  revalidatePath(routePatterns.karyawan, "page");
  revalidatePath("/karyawan");
  return { ok: true };
}

/** For a contract entered by mistake. */
export async function deleteContract(employeeId: string, contractId: string): Promise<Result> {
  const { db, me } = await hrOnly();
  if (!me) return { ok: false, error: "Tidak diizinkan." };
  if (!UUID_RE.test(employeeId) || !UUID_RE.test(contractId)) return { ok: false, error: "Data tidak valid." };

  const { data, error } = await db
    .from("employee_contracts")
    .delete()
    .eq("id", contractId)
    .eq("employee_id", employeeId)
    .select("*");
  if (error || !data?.length) {
    if (error) console.error("deleteContract: delete failed", error);
    return { ok: false, error: "Gagal menghapus kontrak." };
  }
  const deleted = data[0] as Contract;
  if (deleted.file_path) await removeScanFile(deleted.file_path, "deleteContract");
  await syncStatusKontrak(db, employeeId);
  await audit(me.id, employeeId, "contract_deleted", {
    jenis: deleted.jenis,
    tanggal_mulai: deleted.tanggal_mulai,
    tanggal_selesai: deleted.tanggal_selesai,
    nomor_surat: deleted.nomor_surat ?? null,
  });
  revalidatePath(routePatterns.karyawan, "page");
  revalidatePath("/karyawan");
  return { ok: true };
}

async function removeScanFile(path: string, where: string) {
  const { error } = await createServiceRoleSupabaseClient().storage.from(CONTRACT_DOCUMENT_BUCKET).remove([path]);
  if (error) console.error(`${where}: scan cleanup failed`, error);
}

function revalidateKaryawan() {
  revalidatePath(routePatterns.karyawan, "page");
  revalidatePath("/karyawan");
  revalidatePath("/profil");
}

/** Number given to the printed surat; clearing it puts the contract back to draft. */
export async function setNomorSurat(employeeId: string, contractId: string, formData: FormData): Promise<Result> {
  const { db, me } = await hrOnly();
  if (!me) return { ok: false, error: "Tidak diizinkan." };
  if (!UUID_RE.test(employeeId) || !UUID_RE.test(contractId)) return { ok: false, error: "Data tidak valid." };
  const nomor = String(formData.get("nomor_surat") ?? "").trim();
  if (nomor.length > 120) return { ok: false, error: "Nomor surat terlalu panjang." };

  const { data, error } = await db
    .from("employee_contracts")
    .update({ nomor_surat: nomor || null })
    .eq("id", contractId)
    .eq("employee_id", employeeId)
    .select("id");
  if (error || !data?.length) {
    console.error("setNomorSurat: update failed", error);
    return { ok: false, error: "Gagal menyimpan nomor surat." };
  }
  await audit(me.id, employeeId, "contract_number_set", { contract_id: contractId, nomor_surat: nomor || null });
  revalidateKaryawan();
  return { ok: true };
}

/**
 * Step 1 of uploading the signed scan: a one-time signed upload URL, so the
 * browser sends the PDF straight to storage (scans can exceed the server
 * action / Vercel body limit). The bucket itself only takes PDF ≤ 10 MB.
 */
export async function prepareSignedContractUpload(
  employeeId: string,
  contractId: string,
): Promise<{ ok: true; path: string; token: string } | { ok: false; error: string }> {
  const { db, me } = await hrOnly();
  if (!me) return { ok: false, error: "Tidak diizinkan." };
  if (!UUID_RE.test(employeeId) || !UUID_RE.test(contractId)) return { ok: false, error: "Data tidak valid." };
  const { data: row } = await db
    .from("employee_contracts")
    .select("id")
    .eq("id", contractId)
    .eq("employee_id", employeeId)
    .maybeSingle();
  if (!row) return { ok: false, error: "Kontrak tidak ditemukan." };

  const path = contractScanPath(employeeId, contractId);
  const { data, error } = await createServiceRoleSupabaseClient()
    .storage.from(CONTRACT_DOCUMENT_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    console.error("prepareSignedContractUpload: failed", error);
    return { ok: false, error: "Gagal menyiapkan unggahan. Sudahkah migrasi 0072 dijalankan?" };
  }
  return { ok: true, path: data.path, token: data.token };
}

/**
 * Step 2: check the uploaded object really is a PDF for this contract, then
 * attach it. The contract becomes "Ditandatangani"; a replaced scan is removed.
 */
export async function finalizeSignedContractUpload(
  employeeId: string,
  contractId: string,
  path: string,
  formData: FormData,
): Promise<Result> {
  const { db, me } = await hrOnly();
  if (!me) return { ok: false, error: "Tidak diizinkan." };
  if (!UUID_RE.test(employeeId) || !UUID_RE.test(contractId)) return { ok: false, error: "Data tidak valid." };
  if (!isScanPathFor(path, employeeId, contractId)) return { ok: false, error: "Berkas tidak valid." };

  const tanggal = String(formData.get("ditandatangani_pada") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || tanggal > toJakartaDateOnly(new Date())) {
    await removeScanFile(path, "finalizeSignedContractUpload");
    return { ok: false, error: "Tanggal tanda tangan tidak valid." };
  }

  const service = createServiceRoleSupabaseClient();
  const { data: blob, error: dlErr } = await service.storage.from(CONTRACT_DOCUMENT_BUCKET).download(path);
  if (dlErr || !blob) {
    console.error("finalizeSignedContractUpload: uploaded file missing", dlErr);
    return { ok: false, error: "Berkas belum terunggah. Coba lagi." };
  }
  if (blob.size > MAX_CONTRACT_SCAN_BYTES || !looksLikePdf(new Uint8Array(await blob.slice(0, 5).arrayBuffer()))) {
    await removeScanFile(path, "finalizeSignedContractUpload");
    return { ok: false, error: "Berkas harus PDF, maksimal 10 MB." };
  }

  const { data: before } = await db
    .from("employee_contracts")
    .select("*")
    .eq("id", contractId)
    .eq("employee_id", employeeId)
    .maybeSingle();
  if (!before) {
    await removeScanFile(path, "finalizeSignedContractUpload");
    return { ok: false, error: "Kontrak tidak ditemukan." };
  }
  const prev = before as Contract;

  const { data, error } = await db
    .from("employee_contracts")
    .update({
      file_path: path,
      ditandatangani_pada: tanggal,
      diunggah_pada: new Date().toISOString(),
      diunggah_oleh: me.id,
    })
    .eq("id", contractId)
    .eq("employee_id", employeeId)
    .select("id");
  if (error || !data?.length) {
    console.error("finalizeSignedContractUpload: update failed", error);
    await removeScanFile(path, "finalizeSignedContractUpload");
    return { ok: false, error: "Gagal menyimpan berkas kontrak." };
  }
  if (prev.file_path && prev.file_path !== path) await removeScanFile(prev.file_path, "finalizeSignedContractUpload");

  await audit(me.id, employeeId, "contract_signed_uploaded", {
    contract_id: contractId,
    nomor_surat: prev.nomor_surat ?? null,
    ditandatangani_pada: tanggal,
    menggantikan: !!prev.file_path,
  });
  revalidateKaryawan();
  return { ok: true };
}

/** For a wrong file: back to "Menunggu tanda tangan" (or draft without a nomor). */
export async function removeSignedContract(employeeId: string, contractId: string): Promise<Result> {
  const { db, me } = await hrOnly();
  if (!me) return { ok: false, error: "Tidak diizinkan." };
  if (!UUID_RE.test(employeeId) || !UUID_RE.test(contractId)) return { ok: false, error: "Data tidak valid." };

  const { data: before } = await db
    .from("employee_contracts")
    .select("*")
    .eq("id", contractId)
    .eq("employee_id", employeeId)
    .maybeSingle();
  const path = (before as Contract | null)?.file_path;
  if (!path) return { ok: false, error: "Belum ada berkas." };

  const { error } = await db
    .from("employee_contracts")
    .update({ file_path: null, ditandatangani_pada: null, diunggah_pada: null, diunggah_oleh: null })
    .eq("id", contractId)
    .eq("employee_id", employeeId);
  if (error) {
    console.error("removeSignedContract: update failed", error);
    return { ok: false, error: "Gagal menghapus berkas." };
  }
  await removeScanFile(path, "removeSignedContract");
  await audit(me.id, employeeId, "contract_signed_removed", { contract_id: contractId });
  revalidateKaryawan();
  return { ok: true };
}

/**
 * HR fills in / corrects data diri for the employee (e.g. a new hire who has
 * not logged in yet). A changed tanggal lahir clears nomor_pegawai so the
 * database (0056) rebuilds it from the corrected date.
 */
export async function updatePersonalDataByHr(employeeId: string, formData: FormData): Promise<Result> {
  const { db, me } = await hrOnly();
  if (!me) return { ok: false, error: "Tidak diizinkan." };
  if (!UUID_RE.test(employeeId)) return { ok: false, error: "Karyawan tidak valid." };
  const parsed = validatePersonalData(Object.fromEntries(formData), toJakartaDateOnly(new Date()));
  if (!parsed.ok) return parsed;

  const { data: before } = await db
    .from("employees")
    .select("tanggal_lahir, nomor_pegawai")
    .eq("id", employeeId)
    .maybeSingle();
  const birthChanged = (before?.tanggal_lahir ?? null) !== parsed.value.tanggal_lahir;
  const update = { ...parsed.value, ...(birthChanged && before?.nomor_pegawai ? { nomor_pegawai: null } : {}) };

  const { data, error } = await db.from("employees").update(update).eq("id", employeeId).select("nomor_pegawai");
  if (error || !data?.length) {
    console.error("updatePersonalDataByHr: update failed", error);
    return { ok: false, error: "Gagal menyimpan data diri." };
  }
  await audit(me.id, employeeId, "personal_data_updated_by_hr", {
    fields: Object.keys(parsed.value),
    nomor_pegawai: data[0].nomor_pegawai ?? null,
  });
  revalidateKaryawan();
  return { ok: true };
}

/**
 * Gaji kontrak + klausul khusus from a form (0074). Keys are only included
 * when the form carries them, so adding a contract still works before 0074.
 */
function parseTerms(formData: FormData):
  | { ok: true; value: { klausul_khusus?: unknown[]; gaji_kontrak?: number | null } }
  | { ok: false; error: string } {
  const value: { klausul_khusus?: unknown[]; gaji_kontrak?: number | null } = {};
  if (formData.has("klausul_khusus")) {
    const k = parseKlausul(formData.get("klausul_khusus"));
    if (!k.ok) return k;
    if (k.value.length) value.klausul_khusus = k.value;
  }
  if (formData.has("gaji_kontrak")) {
    const g = parseGaji(formData.get("gaji_kontrak"));
    if (!g.ok) return g;
    if (g.value != null) value.gaji_kontrak = g.value;
  }
  return { ok: true, value };
}

/** Change gaji kontrak / klausul khusus of a contract whose signed scan is not uploaded yet. */
export async function updateContractTerms(employeeId: string, contractId: string, formData: FormData): Promise<Result> {
  const { db, me } = await hrOnly();
  if (!me) return { ok: false, error: "Tidak diizinkan." };
  if (!UUID_RE.test(employeeId) || !UUID_RE.test(contractId)) return { ok: false, error: "Data tidak valid." };
  const k = parseKlausul(formData.get("klausul_khusus"));
  if (!k.ok) return k;
  const g = parseGaji(formData.get("gaji_kontrak"));
  if (!g.ok) return g;

  const { data: before } = await db
    .from("employee_contracts")
    .select("*")
    .eq("id", contractId)
    .eq("employee_id", employeeId)
    .maybeSingle();
  if (!before) return { ok: false, error: "Kontrak tidak ditemukan." };
  if ((before as Contract).file_path) {
    return { ok: false, error: "Kontrak sudah ditandatangani. Hapus scan di Arsip dulu bila ketentuannya memang berubah." };
  }

  const { error } = await db
    .from("employee_contracts")
    .update({ klausul_khusus: k.value, gaji_kontrak: g.value })
    .eq("id", contractId)
    .eq("employee_id", employeeId);
  if (error) {
    console.error("updateContractTerms: update failed", error);
    return { ok: false, error: "Gagal menyimpan. Sudahkah migrasi 0074 dijalankan?" };
  }
  await audit(me.id, employeeId, "contract_terms_updated", {
    contract_id: contractId,
    before: { klausul_khusus: (before as Contract).klausul_khusus ?? [], gaji_kontrak: (before as Contract).gaji_kontrak ?? null },
    after: { klausul_khusus: k.value, gaji_kontrak: g.value },
  });
  revalidateKaryawan();
  return { ok: true };
}

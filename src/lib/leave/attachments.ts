import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Request attachments (surat dokter, surat tugas…) — private bucket, migration
 * 0038. Leave files sit under `<employee_id>/`, dinas luar under `dinas/<employee_id>/` (0080).
 */
export const LEAVE_ATTACHMENT_BUCKET = "leave-attachments";

export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
const ATTACHMENT_EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** True when the form field holds an actual file (an empty file input sends a 0-byte File). */
export function hasFile(value: FormDataEntryValue | null): value is File {
  return value instanceof File && value.size > 0;
}

/**
 * Checks and uploads one attachment with the service-role client. Returns the
 * object path to store on the request, or a user-facing error.
 */
export async function uploadAttachment(
  service: SupabaseClient,
  folder: string,
  file: File,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const ext = ATTACHMENT_EXT[file.type];
  if (!ext) return { ok: false, error: "Lampiran harus PDF, JPG, PNG, atau WEBP." };
  if (file.size > MAX_ATTACHMENT_BYTES) return { ok: false, error: "Ukuran lampiran maksimal 3 MB." };
  const path = `${folder}/${Date.now()}-${randomBytes(6).toString("hex")}.${ext}`;
  const { error } = await service.storage
    .from(LEAVE_ATTACHMENT_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    console.error("uploadAttachment failed", error);
    return { ok: false, error: "Gagal mengunggah lampiran. Coba lagi." };
  }
  return { ok: true, path };
}

/** Removes an uploaded attachment whose request was not saved. Best effort. */
export async function removeAttachment(service: SupabaseClient, path: string): Promise<void> {
  const { error } = await service.storage.from(LEAVE_ATTACHMENT_BUCKET).remove([path]);
  if (error) console.error("removeAttachment: orphan cleanup failed", error);
}

/**
 * Short-lived read links for attachment paths. Call only with the service-role
 * client and only after checking the viewer may see those requests.
 */
export async function signLeaveAttachments(
  service: SupabaseClient,
  paths: (string | null | undefined)[],
  expiresInSec = 600,
): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  const { data, error } = await service.storage
    .from(LEAVE_ATTACHMENT_BUCKET)
    .createSignedUrls(unique, expiresInSec);
  if (error) {
    console.error("signLeaveAttachments failed", error);
    return out;
  }
  for (const row of data ?? []) {
    if (row.path && row.signedUrl) out.set(row.path, row.signedUrl);
  }
  return out;
}

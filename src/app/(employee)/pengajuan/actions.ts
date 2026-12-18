"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { requiresSuratTugas, validateWorkRequest } from "@/lib/requests/work-requests";
import { hasFile, removeAttachment, uploadAttachment } from "@/lib/leave/attachments";
import { cancelWorkRequest, submitWorkRequest } from "@/lib/requests/service";
import { toJakartaDateOnly } from "@/lib/attendance/jakarta-date";

type Result = { ok: true } | { ok: false; error: string };

export async function submitRequest(formData: FormData): Promise<Result> {
  const me = await getCurrentEmployee(await createServerSupabaseClient());
  if (!me) return { ok: false, error: "Sesi berakhir. Silakan login ulang." };
  const parsed = validateWorkRequest(Object.fromEntries(formData), toJakartaDateOnly(new Date()));
  if (!parsed.ok) return parsed;

  // Surat tugas (dinas luar only). Uploaded before the insert so the request
  // never exists without its file; removed again if the insert is refused.
  const file = formData.get("lampiran");
  const withFile = parsed.value.jenis === "dinas_luar" && hasFile(file);
  if (!withFile && requiresSuratTugas(parsed.value.jenis)) {
    return { ok: false, error: "Lampirkan surat tugas (PDF atau foto)." };
  }
  const service = createServiceRoleSupabaseClient();
  let lampiranPath: string | null = null;
  if (withFile) {
    const up = await uploadAttachment(service, `dinas/${me.id}`, file as File);
    if (!up.ok) return up;
    lampiranPath = up.path;
  }

  const r = await submitWorkRequest(service, me, parsed.value, lampiranPath);
  if (!r.ok && lampiranPath) await removeAttachment(service, lampiranPath);
  if (r.ok) revalidatePath("/pengajuan");
  return r;
}

export async function cancelRequest(id: string): Promise<Result> {
  const me = await getCurrentEmployee(await createServerSupabaseClient());
  if (!me) return { ok: false, error: "Sesi berakhir. Silakan login ulang." };
  const r = await cancelWorkRequest(createServiceRoleSupabaseClient(), me, id);
  if (r.ok) revalidatePath("/pengajuan");
  return r;
}

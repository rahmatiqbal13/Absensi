import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { isUuid } from "@/lib/routing/paths";
import { IDENTITY_BUCKET, IDENTITY_DOCS, type IdentityDoc } from "@/lib/employees/identity";

/**
 * Opens a KTP / NPWP / buku tabungan photo (0073): the employee's own, or any
 * for HR. Every HR view of someone else's document is audit-logged. Redirects
 * to a 2-minute signed URL.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ employeeId: string; doc: string }> }) {
  const { employeeId, doc } = await params;
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me) return new Response("Silakan masuk terlebih dahulu.", { status: 401 });
  if (!isUuid(employeeId) || !(IDENTITY_DOCS as readonly string[]).includes(doc)) {
    return new Response("Berkas tidak ditemukan.", { status: 404 });
  }
  const isHr = me.role === "hr_admin" || me.role === "super_admin";
  if (employeeId !== me.id && !isHr) return new Response("Tidak diizinkan.", { status: 403 });

  const service = createServiceRoleSupabaseClient();
  const { data } = await service.from("employee_identity").select("*").eq("employee_id", employeeId).maybeSingle();
  const path = (data as Record<string, string | null> | null)?.[`${doc as IdentityDoc}_file`];
  if (!path) return new Response("Berkas tidak ditemukan.", { status: 404 });

  if (employeeId !== me.id) {
    const { error } = await service
      .from("audit_logs")
      .insert({ actor_id: me.id, target_employee_id: employeeId, aksi: "identity_file_viewed", detail: { dokumen: doc } });
    if (error) {
      // No record, no view: the log is the point of this access path.
      console.error("identity file view: audit insert failed", error);
      return new Response("Gagal membuka berkas.", { status: 502 });
    }
  }

  const { data: signed, error } = await service.storage.from(IDENTITY_BUCKET).createSignedUrl(path, 120);
  if (error || !signed) return new Response("Gagal membuka berkas.", { status: 502 });
  return new Response(null, { status: 302, headers: { Location: signed.signedUrl, "Cache-Control": "private, no-store" } });
}

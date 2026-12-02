import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { isUuid } from "@/lib/routing/paths";
import { signContractScan } from "@/lib/employees/contract-files";

/**
 * Opens the signed surat perjanjian scan of a contract. RLS decides who may:
 * HR admin / super admin see every contract (0049), an employee only their
 * own (0050). The redirect target is a 5-minute signed URL.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me) return new Response("Silakan masuk terlebih dahulu.", { status: 401 });
  if (!isUuid(id)) return new Response("Berkas tidak ditemukan.", { status: 404 });

  const { data } = await db.from("employee_contracts").select("*").eq("id", id).maybeSingle();
  const path = (data as { file_path?: string | null } | null)?.file_path;
  if (!path) return new Response("Berkas tidak ditemukan.", { status: 404 });

  const url = await signContractScan(createServiceRoleSupabaseClient(), path);
  if (!url) return new Response("Gagal membuka berkas.", { status: 502 });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
}

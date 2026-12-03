import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { appUrl } from "@/lib/app-url";
import { buildBridgeEnv } from "@/lib/mesin/bridge-env";

/**
 * bridge.env for the Windows app (scripts/mesin-bridge/windows): app URL,
 * bridge token and the machine settings the current bridge reported. It holds
 * the token, so super admin only, never cached, and every download is logged.
 */
export async function GET(request: Request) {
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me || me.role !== "super_admin") return new Response("Hanya super admin.", { status: 403 });

  const token = process.env.MESIN_ABSENSI_TOKEN ?? "";
  if (token.length < 24) {
    return new Response("MESIN_ABSENSI_TOKEN belum diatur di server (min. 24 karakter).", { status: 409 });
  }

  const service = createServiceRoleSupabaseClient();
  const { data: status } = await service
    .from("mesin_bridge_status")
    .select("port, mesin_ip, sn")
    .eq("id", "utama")
    .maybeSingle();

  const { error } = await service.from("audit_logs").insert({
    actor_id: me.id,
    target_employee_id: me.id,
    aksi: "mesin_bridge_config_downloaded",
    detail: {},
    is_self_action: true,
  });
  if (error) {
    // No record, no token: this download is what the log is for.
    console.error("bridge-env: audit insert failed", error);
    return new Response("Gagal mencatat unduhan. Coba lagi.", { status: 502 });
  }

  const body = buildBridgeEnv({
    // The address the super admin is actually on: appUrl() may still be an old
    // *.vercel.app domain that redirects, and a redirect drops the bridge token.
    appUrl: new URL(request.url).origin.startsWith("http") ? new URL(request.url).origin : appUrl(),
    token,
    port: status?.port ?? null,
    mesinId: status?.sn ?? null,
    mesinIp: status?.mesin_ip ?? null,
    dibuat: new Date(),
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="bridge.env"',
      "Cache-Control": "private, no-store",
    },
  });
}

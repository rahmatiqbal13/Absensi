import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { purgeIdentityFiles } from "@/lib/employees/purge-identity-files";

// Daily purge of document photos of long-nonaktif employees (pg_cron, 0073).
// Called with `Authorization: Bearer $CRON_SECRET`; safe to repeat.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const res = await purgeIdentityFiles(createServiceRoleSupabaseClient());
  return NextResponse.json(res, { status: res.ok ? 200 : 502 });
}

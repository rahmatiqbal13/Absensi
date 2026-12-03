import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { bearerMatches } from "@/lib/security/bearer";
import { queueAutoLogPull } from "@/lib/mesin/auto-pull";

// Hourly automatic pull of yesterday + today from the attendance machine
// (pg_cron, migration 0077). Called with `Authorization: Bearer $CRON_SECRET`.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!bearerMatches(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const res = await queueAutoLogPull(createServiceRoleSupabaseClient());
  if (!res.ok) console.error("tarik-mesin: queue failed", res.error);
  return NextResponse.json(res, { status: res.ok ? 200 : 502 });
}

import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { sendAttendanceReminders } from "@/lib/attendance/send-reminders";
import { bearerMatches } from "@/lib/security/bearer";

// Attendance reminder pass (before jam masuk, at jam pulang, and "lupa absen"
// once late). Called every 15 minutes by pg_cron (migration 0047) with
// `Authorization: Bearer $CRON_SECRET`; safe to call more often — each kind of
// reminder reaches an employee at most once a day.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!bearerMatches(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const res = await sendAttendanceReminders(createServiceRoleSupabaseClient());
  return NextResponse.json(res, { status: res.ok ? 200 : 502 });
}

import { jakartaMinutesOfDay, scheduleMinutes } from "@/lib/payroll/minutes";
import { PULANG_WINDOW_MIN } from "@/lib/mesin/merge-day";

/**
 * A day whose only time is a clock-out. The machine cannot tell a clock-in
 * from a clock-out, so its import stores a day's single scan as jam_masuk; a
 * lone time inside the clock-out window (PULANG_WINDOW_MIN before the
 * scheduled jam pulang, or later) is really a clock-out. Shared by the daily
 * report, payroll deductions and the branch recap so they read the day alike:
 * no lateness for the missing clock-in, early leave measured from that time.
 */
export function loneClockOutIso(
  att: { jam_masuk: string | null; jam_pulang?: string | null },
  scheduledJamPulang: string | null | undefined,
): string | null {
  if (!att.jam_masuk) return att.jam_pulang ?? null; // only a clock-out recorded
  if (att.jam_pulang || !scheduledJamPulang) return null;
  return jakartaMinutesOfDay(att.jam_masuk) >= scheduleMinutes(scheduledJamPulang) - PULANG_WINDOW_MIN ? att.jam_masuk : null;
}

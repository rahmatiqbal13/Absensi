// src/lib/laporan/attendance-recap.ts
import { jakartaMinutesOfDay, scheduleMinutes } from "@/lib/payroll/minutes";
import { approvedOvertimeMinutes, restDayOvertimeMinutes, type ApprovedOvertime } from "@/lib/payroll/overtime";
import type { Roster } from "@/lib/schedule/roster";
import { loneClockOutIso } from "@/lib/attendance/single-clock";

export type RecapEmployee = { id: string; nama: string; slug?: string; tanggalMulaiKerja: string | null };
export type RecapAttendanceRow = { tanggal: string; status: string; jam_masuk: string | null; jam_pulang?: string | null };
export type RecapLeave = { employeeId: string; tanggalMulai: string; tanggalSelesai: string };
export type RecapSchedule = { jamMasuk: string; jamPulang: string; toleransiMenit: number; hariKerja: number[]; hitungLembur?: boolean };

export type RecapRow = {
  employeeId: string;
  /** URL slug (readable link to the per-employee report); falls back to the id. */
  employeeSlug?: string;
  nama: string;
  hadir: number;
  terlambat: number;
  pulangCepat: number;
  diLuarLokasi: number;
  alpa: number;
  cuti: number;
  lain: number;
  totalMenitTerlambat: number;
  /**
   * Approved lembur minutes: on workdays only when the schedule pays overtime;
   * on days off always (recorded, not paid yet).
   */
  menitLembur: number;
  hariKerjaEfektif: number;
};

// Every date string in [from, to] inclusive.
function datesInRange(from: string, to: string): string[] {
  const out: string[] = [];
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  for (let d = start.getTime(); d <= end.getTime(); d += 24 * 60 * 60 * 1000) {
    out.push(new Date(d).toISOString().slice(0, 10));
  }
  return out;
}

function leaveCovers(leaves: RecapLeave[], tanggal: string): boolean {
  return leaves.some((lv) => tanggal >= lv.tanggalMulai && tanggal <= lv.tanggalSelesai);
}

export function computeAttendanceRecap(input: {
  from: string;
  to: string;
  employees: RecapEmployee[];
  schedule: RecapSchedule;
  holidayDates: string[];
  attendancesByEmployee: Map<string, Map<string, RecapAttendanceRow>>;
  approvedLeavesByEmployee: Map<string, RecapLeave[]>;
  /** Approved lembur windows keyed "employeeId|YYYY-MM-DD" (0058). */
  approvedOvertime?: Map<string, ApprovedOvertime[]>;
  /** Shift roster per employee (0059). */
  rosters?: Map<string, Roster>;
}): RecapRow[] {
  const { from, to, employees, schedule, holidayDates, attendancesByEmployee, approvedLeavesByEmployee } = input;
  const holidays = new Set(holidayDates);
  const workingDow = new Set(schedule.hariKerja);
  const lateThreshold = scheduleMinutes(schedule.jamMasuk) + schedule.toleransiMenit;
  const allDates = datesInRange(from, to);

  return employees.map((emp) => {
    const attendance = attendancesByEmployee.get(emp.id) ?? new Map<string, RecapAttendanceRow>();
    const leaves = approvedLeavesByEmployee.get(emp.id) ?? [];

    const row: RecapRow = {
      employeeId: emp.id, employeeSlug: emp.slug, nama: emp.nama,
      hadir: 0, terlambat: 0, pulangCepat: 0, diLuarLokasi: 0, alpa: 0, cuti: 0, lain: 0,
      totalMenitTerlambat: 0, menitLembur: 0, hariKerjaEfektif: 0,
    };

    const roster = input.rosters?.get(emp.id);
    for (const tanggal of allDates) {
      const rostered = roster?.get(tanggal);
      const dayOff = roster?.has(tanggal)
        ? rostered === null // rostered libur
        : !workingDow.has(new Date(`${tanggal}T00:00:00Z`).getUTCDay()) || holidays.has(tanggal);
      if (dayOff) {
        // Approved lembur on a day off is recorded (not paid yet).
        const att = attendance.get(tanggal);
        if (att && att.status !== "alpa") {
          row.menitLembur += restDayOvertimeMinutes(
            att.jam_masuk ?? null,
            att.jam_pulang ?? null,
            input.approvedOvertime?.get(`${emp.id}|${tanggal}`),
          );
        }
        continue;
      }
      if (emp.tanggalMulaiKerja && tanggal < emp.tanggalMulaiKerja) continue;
      const dayLateThreshold = rostered ? scheduleMinutes(rostered.jamMasuk) + rostered.toleransiMenit : lateThreshold;
      const dayJamPulang = rostered ? rostered.jamPulang : schedule.jamPulang;

      row.hariKerjaEfektif += 1;

      if (leaveCovers(leaves, tanggal)) {
        row.cuti += 1;
        continue;
      }
      const att = attendance.get(tanggal);
      if (!att) {
        row.alpa += 1;
        continue;
      }
      if (schedule.hitungLembur && att.status !== "alpa") {
        row.menitLembur += approvedOvertimeMinutes(
          att.jam_pulang ?? null,
          dayJamPulang,
          input.approvedOvertime?.get(`${emp.id}|${tanggal}`),
        );
      }
      // Only a clock-out (often one machine scan stored as jam_masuk): present
      // but incomplete. Counted under "lain", never as hours of lateness.
      if (att.status !== "alpa" && att.status !== "di_luar_lokasi" && loneClockOutIso(att, dayJamPulang)) {
        row.lain += 1;
        continue;
      }
      switch (att.status) {
        case "tepat_waktu":
          row.hadir += 1;
          break;
        case "terlambat":
          row.terlambat += 1;
          if (att.jam_masuk) {
            row.totalMenitTerlambat += Math.max(0, jakartaMinutesOfDay(att.jam_masuk) - dayLateThreshold);
          }
          break;
        case "pulang_cepat":
          row.pulangCepat += 1;
          break;
        case "di_luar_lokasi":
          row.diLuarLokasi += 1;
          break;
        case "alpa":
          row.alpa += 1;
          break;
        default:
          row.lain += 1;
      }
    }

    return row;
  });
}

import { round2 } from "./round";
import { jakartaMinutesOfDay, scheduleMinutes } from "./minutes";
import { loneClockOutIso } from "@/lib/attendance/single-clock";

export type AttendanceRowLite = {
  status: string;
  jam_masuk: string | null;
  jam_pulang: string | null;
};

export type ScheduleLite = {
  jamMasuk: string;
  jamPulang: string;
  toleransiMenit: number;
  // Per-minute late / early-leave deductions are a fine (denda), which needs a
  // written basis in the PK/PP/PKB — so this is opt-in per branch. When false,
  // minutes are still recorded on the payslip but cost nothing.
  potongTerlambat: boolean;
};

export const ALPA_NOT_DEDUCTED_NOTE = "alpa tidak dipotong";
export const MASUK_TIDAK_TERCATAT_NOTE = "masuk tidak tercatat";

export type RincianHarianEntry = {
  tanggal: string;
  jenis: "kerja" | "alpa" | "cuti" | "luar_kantor";
  status: string | null;
  menit_terlambat: number;
  menit_pulang_cepat: number;
  potongan: number;
  catatan?: string;
  /** Paid workday overtime, minutes (only when the schedule pays overtime). */
  menit_lembur?: number;
};

export type LeaveCoverage = { covered: boolean; jenis?: string };

export function leaveCoversDate(
  approvedLeaves: { tanggalMulai: string; tanggalSelesai: string; jenis: string }[],
  tanggal: string,
): LeaveCoverage {
  for (const lv of approvedLeaves) {
    if (tanggal >= lv.tanggalMulai && tanggal <= lv.tanggalSelesai) {
      return { covered: true, jenis: lv.jenis };
    }
  }
  return { covered: false };
}

export function dayDeduction(params: {
  tanggal: string;
  attendanceRow: AttendanceRowLite | null;
  schedule: ScheduleLite;
  dailyWage: number;
  leave: LeaveCoverage;
  /**
   * Deduct a day's wage for alpa. Off by default (company pays full salary);
   * the day is still recorded as alpa on the payslip either way.
   */
  potongAlpa?: boolean;
}): RincianHarianEntry {
  const { tanggal, attendanceRow, schedule, dailyWage, leave, potongAlpa = false } = params;
  const alpa = (): RincianHarianEntry =>
    potongAlpa
      ? { ...entry, jenis: "alpa", status: "alpa", potongan: dailyWage }
      : { ...entry, jenis: "alpa", status: "alpa", potongan: 0, catatan: ALPA_NOT_DEDUCTED_NOTE };

  const entry: RincianHarianEntry = {
    tanggal,
    jenis: "kerja",
    status: attendanceRow?.status ?? null,
    menit_terlambat: 0,
    menit_pulang_cepat: 0,
    potongan: 0,
  };

  if (leave.covered) {
    return { ...entry, jenis: "cuti", status: null, catatan: `cuti_${leave.jenis}` };
  }
  if (attendanceRow === null) return alpa();
  if (attendanceRow.status === "di_luar_lokasi") {
    return { ...entry, jenis: "luar_kantor", potongan: 0 };
  }
  if (attendanceRow.status === "alpa") return alpa();

  const workMinutes = scheduleMinutes(schedule.jamPulang) - scheduleMinutes(schedule.jamMasuk);
  const lateThreshold = scheduleMinutes(schedule.jamMasuk) + schedule.toleransiMenit;
  const endScheduled = scheduleMinutes(schedule.jamPulang);

  // Only a clock-out (often a single machine scan stored as jam_masuk): no
  // lateness for the missing clock-in; early leave is measured from that time.
  const loneOut = loneClockOutIso(attendanceRow, schedule.jamPulang);
  const jamMasuk = loneOut ? null : attendanceRow.jam_masuk;
  const jamPulang = loneOut ?? attendanceRow.jam_pulang;

  let potonganMasuk = 0;
  if (!jamMasuk) {
    entry.catatan = MASUK_TIDAK_TERCATAT_NOTE;
  } else {
    entry.menit_terlambat = Math.max(0, jakartaMinutesOfDay(jamMasuk) - lateThreshold);
    potonganMasuk = workMinutes > 0 ? (dailyWage * entry.menit_terlambat) / workMinutes : 0;
  }

  let potonganPulang = 0;
  if (jamPulang === null) {
    entry.catatan = "pulang tidak tercatat";
  } else {
    entry.menit_pulang_cepat = Math.max(0, endScheduled - jakartaMinutesOfDay(jamPulang));
    potonganPulang = workMinutes > 0 ? (dailyWage * entry.menit_pulang_cepat) / workMinutes : 0;
  }

  if (workMinutes <= 0) {
    // A schedule row with jamPulang <= jamMasuk yields no positive work window,
    // so both proportional deductions silently become 0. Flag it on the payslip
    // rather than hiding a bad schedule as a clean day.
    entry.catatan = entry.catatan
      ? `${entry.catatan}; jadwal kerja tidak valid`
      : "jadwal kerja tidak valid";
  }

  entry.potongan = schedule.potongTerlambat
    ? round2(round2(potonganMasuk) + round2(potonganPulang))
    : 0;
  return entry;
}

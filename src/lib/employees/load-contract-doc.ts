import type { SupabaseClient } from "@supabase/supabase-js";
import { getAppSettings } from "@/lib/branding/get-app-settings";
import { loadSchedules, pickSchedule } from "@/lib/schedule/resolve";
import type { ContractDocInput } from "./contract-document";
import { loadContractSettings, loadKlausulStandar } from "./contract-settings";

export type ContractDocBase = Omit<ContractDocInput, "contract" | "tanggalTtd">;

/**
 * Everything the surat perjanjian kerja needs about one employee except the
 * contract and signing date. Caller must already be HR (RLS also limits it).
 */
export async function loadContractDocBase(db: SupabaseClient, employeeId: string): Promise<ContractDocBase | null> {
  const [{ data: e, error }, settings, org, klausulStandar] = await Promise.all([
    db
      .from("employees")
      .select(
        "nama, jabatan, gaji_pokok, branch_id, department_id, work_schedule_id, tempat_lahir, tanggal_lahir, jenis_kelamin, alamat_ktp, pendidikan_terakhir, jurusan, gelar_depan, gelar_belakang",
      )
      .eq("id", employeeId)
      .maybeSingle(),
    loadContractSettings(db),
    getAppSettings(),
    loadKlausulStandar(db),
  ]);
  if (error) console.error("loadContractDocBase: employee lookup failed", error);
  if (!e) return null;

  const { data: rows, error: schedErr } = await loadSchedules<{ jam_masuk: string; jam_pulang: string; hari_kerja: number[] }>(
    db,
    "jam_masuk, jam_pulang, hari_kerja",
    [e.branch_id],
  );
  if (schedErr) console.error("loadContractDocBase: schedule lookup failed", schedErr);
  const s = pickSchedule(rows, e.branch_id, e.department_id, e.work_schedule_id);

  return {
    instansi: { nama: org.namaInstansi, alamat: org.alamat, telepon: org.telepon, email: org.email },
    settings,
    klausulStandar,
    employee: {
      nama: e.nama,
      gelarDepan: e.gelar_depan,
      gelarBelakang: e.gelar_belakang,
      jabatan: e.jabatan,
      tempatLahir: e.tempat_lahir,
      tanggalLahir: e.tanggal_lahir,
      pendidikan: e.pendidikan_terakhir,
      jurusan: e.jurusan,
      alamat: e.alamat_ktp,
      jenisKelamin: e.jenis_kelamin,
      gajiPokok: Number(e.gaji_pokok ?? 0),
    },
    schedule: s ? { jamMasuk: s.jam_masuk, jamPulang: s.jam_pulang, hariKerja: s.hari_kerja ?? [] } : null,
  };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContractSettings } from "./contract-document";
import { klausulFromDb, type Klausul } from "./contract-clauses";

/** app_settings columns (0071) → ContractSettings. */
export const CONTRACT_SETTINGS_COLUMNS = {
  penandatanganNama: "kontrak_penandatangan_nama",
  penandatanganNip: "kontrak_penandatangan_nip",
  penandatanganJabatan: "kontrak_penandatangan_jabatan",
  unitKerja: "kontrak_unit_kerja",
  singkatanInstansi: "kontrak_singkatan_instansi",
  tempat: "kontrak_tempat",
  kota: "kontrak_kota",
  ketentuanIstirahat: "kontrak_ketentuan_istirahat",
} as const satisfies Record<keyof ContractSettings, string>;

export const EMPTY_CONTRACT_SETTINGS: ContractSettings = {
  penandatanganNama: null,
  penandatanganNip: null,
  penandatanganJabatan: null,
  unitKerja: null,
  singkatanInstansi: null,
  tempat: null,
  kota: null,
  ketentuanIstirahat: null,
};

/** Before migration 0071 (or on any read error) every field is empty. */
export async function loadContractSettings(db: SupabaseClient): Promise<ContractSettings> {
  const { data, error } = await db
    .from("app_settings")
    .select(Object.values(CONTRACT_SETTINGS_COLUMNS).join(", "))
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("loadContractSettings: query failed", error);
    return EMPTY_CONTRACT_SETTINGS;
  }
  const row = data as unknown as Record<string, string | null>;
  return Object.fromEntries(
    Object.entries(CONTRACT_SETTINGS_COLUMNS).map(([k, col]) => [k, row[col] ?? null]),
  ) as ContractSettings;
}

/** Pasal added to every surat (0074). Empty before the migration or on error. */
export async function loadKlausulStandar(db: SupabaseClient): Promise<Klausul[]> {
  const { data, error } = await db.from("app_settings").select("kontrak_klausul_standar").eq("id", 1).maybeSingle();
  if (error) {
    console.error("loadKlausulStandar: query failed", error);
    return [];
  }
  return klausulFromDb((data as { kontrak_klausul_standar?: unknown } | null)?.kontrak_klausul_standar);
}

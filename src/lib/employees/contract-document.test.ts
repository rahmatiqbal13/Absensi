import { describe, expect, it } from "vitest";
import {
  DEFAULT_KETENTUAN_ISTIRAHAT,
  buildContractDoc,
  missingContractData,
  rentangHari,
  rupiahTerbilang,
  tanggalAngka,
  tanggalPanjang,
  tanggalTerbilang,
  type ContractDocInput,
} from "./contract-document";

const input: ContractDocInput = {
  instansi: { nama: "Universitas Negeri Surabaya", alamat: "Jl. Kampus Unesa Lidah Wetan Surabaya, 60213", telepon: null, email: "sportscenter@unesa.ac.id" },
  settings: {
    penandatanganNama: "Dr. Mochamad Purnomo, S.Pd., M.Kes.",
    penandatanganNip: "198101222005011004",
    penandatanganJabatan: "Direktur Unesa Science Universitas Negeri Surabaya",
    unitKerja: "Direktorat Unesa Science Center",
    singkatanInstansi: "Unesa",
    tempat: "Kantor Direktorat Unesa Science Center Universitas Negeri Surabaya (Unesa) Kampus Lidah Wetan",
    kota: "Surabaya",
    ketentuanIstirahat: DEFAULT_KETENTUAN_ISTIRAHAT,
  },
  employee: {
    nama: "Rahmat Iqbal Rizaldi Pratama",
    gelarDepan: null,
    gelarBelakang: "S.Kom.",
    jabatan: "Manager SSFC",
    tempatLahir: "Surabaya",
    tanggalLahir: "1995-05-01",
    pendidikan: "S1",
    jurusan: "Sistem Informasi",
    alamat: "Lidah Wetan Gang 1 No. 27",
    jenisKelamin: "L",
    gajiPokok: 3_000_000,
  },
  contract: { tanggalMulai: "2026-01-01", tanggalSelesai: "2026-12-31" },
  schedule: { jamMasuk: "08:00:00", jamPulang: "16:00:00", hariKerja: [1, 2, 3, 4, 5] },
  tanggalTtd: "2026-01-06",
};

describe("date and money wording", () => {
  it("matches the printed contract", () => {
    expect(tanggalTerbilang("2026-01-06")).toBe("Selasa Tanggal Enam Bulan Januari Tahun Dua Ribu Dua Puluh Enam");
    expect(tanggalPanjang("2026-01-01")).toBe("01 Januari 2026");
    expect(tanggalAngka("1995-05-01")).toBe("01-05-1995");
    expect(rupiahTerbilang(3_000_000)).toBe("Rp 3.000.000 (Tiga Juta Rupiah)");
  });

  it("describes work days", () => {
    expect(rentangHari([1, 2, 3, 4, 5])).toBe("hari Senin s/d hari Jumat");
    expect(rentangHari([6, 1, 2, 3, 4, 5])).toBe("hari Senin s/d hari Sabtu");
    expect(rentangHari([1, 3, 5])).toBe("hari Senin, Rabu dan Jumat");
    expect(rentangHari([0, 1])).toBe("hari Senin dan Minggu");
  });
});

describe("buildContractDoc", () => {
  const doc = buildContractDoc(input);
  const all = JSON.stringify(doc);

  it("fills both parties", () => {
    expect(doc.pihakKedua.rows).toEqual([
      ["Nama", "Rahmat Iqbal Rizaldi Pratama, S.Kom."],
      ["Tempat/Tgl Lahir", "Surabaya, 01-05-1995"],
      ["Pendidikan", "S1 – Sistem Informasi"],
      ["Alamat", "Lidah Wetan Gang 1 No. 27"],
      ["Jenis Kelamin", "Laki-Laki"],
    ]);
    expect(doc.pihakPertama.rows[1]).toEqual(["NIP", "198101222005011004"]);
    expect(doc.pembuka).toContain("Selasa Tanggal Enam Bulan Januari");
  });

  it("fills the pasal from contract, salary and schedule", () => {
    expect(all).toContain("sebagai Tenaga Manager SSFC Pada Direktorat Unesa Science Center");
    expect(all).toContain("terhitung mulai tanggal 01 Januari 2026 s/d 31 Desember 2026");
    expect(all).toContain("adalah 5 (lima) hari kerja dalam 1 (satu) minggu");
    expect(all).toContain("pada hari Senin s/d hari Jumat adalah pukul 08.00 wib dan jam pulang kerja adalah pukul 16.00 wib");
    expect(all).toContain("Rp 3.000.000 (Tiga Juta Rupiah)");
    expect(all).toContain("Pengadilan Negeri Surabaya");
    expect(doc.ttd.tempatTanggal).toBe("Surabaya, 06 Januari 2026");
    expect(doc.pasal.map((p) => p.nomor)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("leaves the nomor surat blank and marks missing data with dots", () => {
    expect(doc.nomorPlaceholder).toMatch(/^Nomor : …+$/);
    const bare = buildContractDoc({ ...input, schedule: null, employee: { ...input.employee, alamat: null } });
    expect(bare.pihakKedua.rows[3][1]).toMatch(/^…+$/);
    expect(missingContractData({ ...input, schedule: null, employee: { ...input.employee, alamat: null } })).toEqual([
      "Alamat KTP karyawan",
      "Jadwal kerja (Pengaturan › Jadwal)",
    ]);
    expect(missingContractData(input)).toEqual([]);
  });
});

describe("klausul & gaji kontrak (0074)", () => {
  it("inserts standard then contract clauses before Masa Berlaku and renumbers", () => {
    const doc = buildContractDoc({
      ...input,
      klausulStandar: [{ judul: "Kerahasiaan", ayat: ["PIHAK KEDUA wajib menjaga kerahasiaan."] }],
      contract: {
        ...input.contract,
        gaji: 3_500_000,
        klausulKhusus: [{ judul: "Penempatan", ayat: ["Ditempatkan di SSFC.", "Dapat dipindahkan."] }],
      },
    });
    expect(doc.pasal.map((p) => `${p.nomor} ${p.judul}`).slice(6)).toEqual([
      "7 Penilaian, Evaluasi dan Mutasi",
      "8 Kerahasiaan",
      "9 Penempatan",
      "10 Masa Berlaku Perjanjian",
      "11 Penyelesaian Perselisihan",
    ]);
    expect(doc.pasal[7].bebas).toBe(true);
    expect(doc.pasal[8].bebas).toBe(false);
    expect(JSON.stringify(doc)).toContain("Rp 3.500.000 (Tiga Juta Lima Ratus Ribu Rupiah)");
  });
});

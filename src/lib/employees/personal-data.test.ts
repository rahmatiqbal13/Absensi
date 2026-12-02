import { describe, it, expect } from "vitest";
import { formatNomorPegawai, formatPendidikan, namaBergelar, validatePersonalData } from "./personal-data";

const TODAY = "2026-11-18";

describe("validatePersonalData", () => {
  it("accepts a full, valid form and trims text", () => {
    expect(
      validatePersonalData(
        { tempat_lahir: " Surabaya ", tanggal_lahir: "1995-04-12", jenis_kelamin: "L", agama: "Islam", alamat_ktp: "Jl. A", alamat_domisili: "", pendidikan_terakhir: "S1", jurusan: " Sistem Informasi ", gelar_belakang: "S.Kom." },
        TODAY,
      ),
    ).toEqual({
      ok: true,
      value: { tempat_lahir: "Surabaya", tanggal_lahir: "1995-04-12", jenis_kelamin: "L", agama: "Islam", alamat_ktp: "Jl. A", alamat_domisili: null, pendidikan_terakhir: "S1", jurusan: "Sistem Informasi", gelar_depan: null, gelar_belakang: "S.Kom." },
    });
  });
  it("allows leaving everything empty", () => {
    expect(validatePersonalData({}, TODAY).ok).toBe(true);
  });
  it("rejects a birth date in the future or implausibly old", () => {
    expect(validatePersonalData({ tanggal_lahir: "2027-01-01" }, TODAY).ok).toBe(false);
    expect(validatePersonalData({ tanggal_lahir: "1900-01-01" }, TODAY).ok).toBe(false);
  });
  it("only accepts listed options", () => {
    expect(validatePersonalData({ jenis_kelamin: "X" }, TODAY).ok).toBe(false);
    expect(validatePersonalData({ agama: "Jedi" }, TODAY).ok).toBe(false);
    expect(validatePersonalData({ pendidikan_terakhir: "S4" }, TODAY).ok).toBe(false);
  });
});

describe("formatNomorPegawai", () => {
  it("groups the 17 digits like a NIP", () => {
    expect(formatNomorPegawai("19950412202307001")).toBe("19950412 202307 001");
    expect(formatNomorPegawai(null)).toBeNull();
  });
});

describe("namaBergelar / formatPendidikan", () => {
  it("joins gelar around the name", () => {
    expect(namaBergelar("Mochamad Purnomo", "Dr.", "S.Pd., M.Kes.")).toBe("Dr. Mochamad Purnomo, S.Pd., M.Kes.");
    expect(namaBergelar("Rahmat", null, ", S.Kom.")).toBe("Rahmat, S.Kom.");
    expect(namaBergelar(" Rahmat ", "", "")).toBe("Rahmat");
  });
  it("formats level and programme", () => {
    expect(formatPendidikan("S1", "Sistem Informasi")).toBe("S1 – Sistem Informasi");
    expect(formatPendidikan("SMA/SMK", null)).toBe("SMA/SMK");
    expect(formatPendidikan(null, null)).toBeNull();
  });
});

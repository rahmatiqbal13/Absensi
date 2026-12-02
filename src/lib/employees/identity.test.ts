import { describe, expect, it } from "vitest";
import {
  EMPTY_IDENTITY,
  applyDocChange,
  identityFilePath,
  isIdentityPathFor,
  maskNumber,
  shouldPurgeFiles,
  sniffMime,
  toIdentityView,
  validateDocInput,
  verifyDoc,
} from "./identity";

const E = "11111111-1111-1111-1111-111111111111";
const base = EMPTY_IDENTITY(E);
const rek = { doc: "rekening" as const, bank_nama: "BNI", bank_no_rekening: "0123456789", bank_atas_nama: "Budi" };

describe("validateDocInput", () => {
  it("normalises and checks numbers", () => {
    expect(validateDocInput("ktp", { nik: "3578 0101 0195 0004" })).toEqual({ ok: true, value: { doc: "ktp", nik: "3578010101950004" } });
    expect(validateDocInput("ktp", { nik: "123" }).ok).toBe(false);
    expect(validateDocInput("npwp", { npwp: "01.234.567.8-901.000" })).toEqual({
      ok: true,
      value: { doc: "npwp", npwp: "012345678901000", npwp_sama_nik: false },
    });
    expect(validateDocInput("npwp", { npwp_sama_nik: "on", npwp: "x" })).toEqual({
      ok: true,
      value: { doc: "npwp", npwp: null, npwp_sama_nik: true },
    });
    expect(validateDocInput("rekening", { bank_nama: "BNI", bank_no_rekening: "123-456-789" }).ok).toBe(false);
    expect(validateDocInput("rekening", { bank_nama: "BNI", bank_no_rekening: "123-456-789", bank_atas_nama: " Budi " })).toEqual({
      ok: true,
      value: { ...rek, bank_no_rekening: "123456789" },
    });
  });
});

describe("status rules", () => {
  it("an employee's change waits for HR; payroll keeps the verified account", () => {
    const verified = applyDocChange(base, "rekening", { values: rek }, true);
    expect(verified.rekening_status).toBe("terverifikasi");
    expect(verified.rekening_terverifikasi).toEqual({ bank_nama: "BNI", bank_no_rekening: "0123456789", bank_atas_nama: "Budi" });

    const changed = applyDocChange(verified, "rekening", { values: { ...rek, bank_no_rekening: "999999999" } }, false);
    expect(changed.rekening_status).toBe("menunggu");
    expect(changed.rekening_terverifikasi?.bank_no_rekening).toBe("0123456789");
    expect(toIdentityView(changed).rekening.terverifikasiBerbeda?.noRekening).toBe("•••• 6789");

    const approved = verifyDoc(changed, "rekening");
    expect(approved.rekening_terverifikasi?.bank_no_rekening).toBe("999999999");
  });

  it("an unchanged save keeps the status; a photo alone is 'menunggu'; clearing everything is 'kosong'", () => {
    const v = applyDocChange(base, "ktp", { values: { doc: "ktp", nik: "3578010101950004" } }, true);
    expect(applyDocChange(v, "ktp", { values: { doc: "ktp", nik: "3578010101950004" } }, false).ktp_status).toBe("terverifikasi");
    expect(applyDocChange(base, "npwp", { file: `${E}/npwp-1.jpg` }, true).npwp_status).toBe("menunggu");
    expect(applyDocChange(v, "ktp", { values: { doc: "ktp", nik: null } }, false).ktp_status).toBe("kosong");
  });
});

describe("view and files", () => {
  it("never exposes full numbers", () => {
    const r = applyDocChange(base, "ktp", { values: { doc: "ktp", nik: "3578010101950004" } }, false);
    expect(JSON.stringify(toIdentityView(r))).not.toContain("3578010101950004");
    expect(maskNumber("3578010101950004")).toBe("3578 •••• •••• 0004");
  });
  it("checks paths, sniffs types, purges after a year", () => {
    expect(isIdentityPathFor(identityFilePath(E, "ktp", "image/jpeg", 5), E, "ktp")).toBe(true);
    expect(isIdentityPathFor(identityFilePath(E, "ktp", "image/jpeg", 5), E, "npwp")).toBe(false);
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMime(new TextEncoder().encode("%PDF-1.4"))).toBe("application/pdf");
    expect(sniffMime(new TextEncoder().encode("<svg"))).toBeNull();
    const now = new Date("2027-01-02T00:00:00Z");
    expect(shouldPurgeFiles("2026-01-01T00:00:00Z", now)).toBe(true);
    expect(shouldPurgeFiles("2026-06-01T00:00:00Z", now)).toBe(false);
    expect(shouldPurgeFiles(null, now)).toBe(false);
  });
});

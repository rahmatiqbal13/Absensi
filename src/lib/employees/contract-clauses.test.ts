import { describe, expect, it } from "vitest";
import { klausulFromDb, parseGaji, parseKlausul, textToAyat } from "./contract-clauses";

describe("parseKlausul", () => {
  it("cleans, drops blanks and validates", () => {
    expect(parseKlausul(JSON.stringify([{ judul: " Kerahasiaan ", ayat: [" a ", ""] }, { judul: "", ayat: [] }]))).toEqual({
      ok: true,
      value: [{ judul: "Kerahasiaan", ayat: ["a"] }],
    });
    expect(parseKlausul("")).toEqual({ ok: true, value: [] });
    expect(parseKlausul(JSON.stringify([{ judul: "", ayat: ["isi"] }])).ok).toBe(false);
    expect(parseKlausul(JSON.stringify([{ judul: "X", ayat: [] }])).ok).toBe(false);
    expect(parseKlausul("{oops").ok).toBe(false);
    expect(klausulFromDb({ not: "array" })).toEqual([]);
  });
  it("parses editor text and money", () => {
    expect(textToAyat("satu\n\n dua \n")).toEqual(["satu", "dua"]);
    expect(parseGaji("Rp 3.500.000")).toEqual({ ok: true, value: 3_500_000 });
    expect(parseGaji("")).toEqual({ ok: true, value: null });
    expect(parseGaji("0").ok).toBe(false);
  });
});

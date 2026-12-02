/**
 * Extra pasal in a surat perjanjian (0074): per contract (klausul_khusus) and
 * for every contract (app_settings.kontrak_klausul_standar). Each is a title
 * plus one or more ayat; one ayat prints unnumbered, several print 1., 2., …
 */
export type Klausul = { judul: string; ayat: string[] };

export const MAX_KLAUSUL = 10;
const MAX_AYAT = 15;
const MAX_JUDUL = 100;
const MAX_AYAT_LEN = 1500;

/** Parses the JSON the clause editor posts. Blank pasal are dropped. */
export function parseKlausul(raw: unknown): { ok: true; value: Klausul[] } | { ok: false; error: string } {
  let data: unknown = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) return { ok: true, value: [] };
    try {
      data = JSON.parse(raw);
    } catch {
      return { ok: false, error: "Format klausul tidak valid." };
    }
  }
  if (data == null) return { ok: true, value: [] };
  if (!Array.isArray(data)) return { ok: false, error: "Format klausul tidak valid." };

  const out: Klausul[] = [];
  for (const item of data) {
    const judul = String((item as Klausul)?.judul ?? "").trim().replace(/\s+/g, " ");
    const ayatRaw = (item as Klausul)?.ayat;
    const ayat = (Array.isArray(ayatRaw) ? ayatRaw : [])
      .map((a) => String(a ?? "").trim().replace(/\s+/g, " "))
      .filter(Boolean);
    if (!judul && ayat.length === 0) continue;
    if (!judul) return { ok: false, error: "Setiap klausul perlu judul pasal." };
    if (ayat.length === 0) return { ok: false, error: `Klausul "${judul}" belum ada isinya.` };
    if (judul.length > MAX_JUDUL) return { ok: false, error: "Judul pasal maksimal 100 karakter." };
    if (ayat.length > MAX_AYAT) return { ok: false, error: `Klausul "${judul}" maksimal ${MAX_AYAT} ayat.` };
    if (ayat.some((a) => a.length > MAX_AYAT_LEN)) return { ok: false, error: `Ayat pada "${judul}" terlalu panjang.` };
    out.push({ judul, ayat });
  }
  if (out.length > MAX_KLAUSUL) return { ok: false, error: `Maksimal ${MAX_KLAUSUL} klausul.` };
  return { ok: true, value: out };
}

/** Stored jsonb → clauses, ignoring anything malformed (never breaks the surat). */
export function klausulFromDb(v: unknown): Klausul[] {
  const r = parseKlausul(v);
  return r.ok ? r.value : [];
}

/** Editor text (one ayat per line) ↔ ayat list. */
export const ayatToText = (ayat: string[]) => ayat.join("\n");
export const textToAyat = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);

/** "Rp 3.500.000" input → number; empty → null. */
export function parseGaji(raw: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  const s = String(raw ?? "").replace(/[^\d]/g, "");
  if (!s) return { ok: true, value: null };
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n <= 0 || n > 999_999_999_999) return { ok: false, error: "Gaji kontrak tidak valid." };
  return { ok: true, value: n };
}

/**
 * Identitas & rekening (migration 0073): NIK, NPWP and the payroll bank
 * account, each with an optional document photo. Pure rules here; the server
 * actions (identity-actions.ts) load, check access and write.
 *
 * Who writes decides the status:
 *  - the employee (also an HR user editing their OWN data) → 'menunggu', HR
 *    has to check it against the original;
 *  - HR editing someone else → 'terverifikasi' (typed from the originals).
 * Payroll only ever uses rekening_terverifikasi, so an account change made by
 * the employee (or by someone who took over their login) waits for HR.
 */

export const IDENTITY_DOCS = ["ktp", "npwp", "rekening"] as const;
export type IdentityDoc = (typeof IDENTITY_DOCS)[number];
export type DocStatus = "kosong" | "menunggu" | "terverifikasi";

export const DOC_LABEL: Record<IdentityDoc, string> = {
  ktp: "KTP",
  npwp: "NPWP",
  rekening: "Rekening bank",
};
export const DOC_FILE_HINT: Record<IdentityDoc, string> = {
  ktp: "Foto KTP (sisi depan)",
  npwp: "Foto kartu NPWP",
  rekening: "Foto halaman depan buku tabungan",
};
export const DOC_STATUS_LABEL: Record<DocStatus, string> = {
  kosong: "Belum ada",
  menunggu: "Menunggu verifikasi",
  terverifikasi: "Terverifikasi",
};

export type IdentityRow = {
  employee_id: string;
  nik: string | null;
  ktp_file: string | null;
  ktp_status: DocStatus;
  npwp: string | null;
  npwp_sama_nik: boolean;
  npwp_file: string | null;
  npwp_status: DocStatus;
  bank_nama: string | null;
  bank_no_rekening: string | null;
  bank_atas_nama: string | null;
  rekening_file: string | null;
  rekening_status: DocStatus;
  rekening_terverifikasi: { bank_nama: string; bank_no_rekening: string; bank_atas_nama: string } | null;
  updated_at?: string;
};

export const EMPTY_IDENTITY = (employeeId: string): IdentityRow => ({
  employee_id: employeeId,
  nik: null,
  ktp_file: null,
  ktp_status: "kosong",
  npwp: null,
  npwp_sama_nik: false,
  npwp_file: null,
  npwp_status: "kosong",
  bank_nama: null,
  bank_no_rekening: null,
  bank_atas_nama: null,
  rekening_file: null,
  rekening_status: "kosong",
  rekening_terverifikasi: null,
});

/** Fields that may be revealed in full (each reveal by HR is audit-logged). */
export const SECRET_FIELDS = ["nik", "npwp", "bank_no_rekening"] as const;
export type SecretField = (typeof SECRET_FIELDS)[number];

const digits = (v: unknown) => String(v ?? "").replace(/[\s.\-]/g, "");
const text = (v: unknown, max: number) => {
  const s = String(v ?? "").trim().replace(/\s+/g, " ");
  return s ? s.slice(0, max) : null;
};

/** "3578010101950004" → "3578 •••• •••• 0004"; short numbers keep only the last 4. */
export function maskNumber(n: string | null | undefined): string | null {
  if (!n) return null;
  if (n.length >= 12) return `${n.slice(0, 4)} •••• •••• ${n.slice(-4)}`;
  return `•••• ${n.slice(-4)}`;
}

export type DocValues =
  | { doc: "ktp"; nik: string | null }
  | { doc: "npwp"; npwp: string | null; npwp_sama_nik: boolean }
  | { doc: "rekening"; bank_nama: string | null; bank_no_rekening: string | null; bank_atas_nama: string | null };

export function validateDocInput(
  doc: IdentityDoc,
  raw: Record<string, unknown>,
): { ok: true; value: DocValues } | { ok: false; error: string } {
  if (doc === "ktp") {
    const nik = digits(raw.nik);
    if (nik && !/^\d{16}$/.test(nik)) return { ok: false, error: "NIK harus 16 digit angka." };
    return { ok: true, value: { doc, nik: nik || null } };
  }
  if (doc === "npwp") {
    const sama = raw.npwp_sama_nik === "on" || raw.npwp_sama_nik === "true" || raw.npwp_sama_nik === true;
    if (sama) return { ok: true, value: { doc, npwp: null, npwp_sama_nik: true } };
    const npwp = digits(raw.npwp);
    if (npwp && !/^\d{15,16}$/.test(npwp)) return { ok: false, error: "NPWP harus 15 atau 16 digit angka." };
    return { ok: true, value: { doc, npwp: npwp || null, npwp_sama_nik: false } };
  }
  const bank_nama = text(raw.bank_nama, 60);
  const bank_no_rekening = digits(raw.bank_no_rekening) || null;
  const bank_atas_nama = text(raw.bank_atas_nama, 100);
  if (bank_no_rekening && !/^\d{5,20}$/.test(bank_no_rekening)) return { ok: false, error: "Nomor rekening harus 5–20 digit angka." };
  const filled = [bank_nama, bank_no_rekening, bank_atas_nama].filter(Boolean).length;
  if (filled > 0 && filled < 3) return { ok: false, error: "Isi nama bank, nomor rekening, dan atas nama sekaligus." };
  return { ok: true, value: { doc, bank_nama, bank_no_rekening, bank_atas_nama } };
}

/** Whether the document has its key data (a number, or "NPWP = NIK"). */
export function docHasData(row: IdentityRow, doc: IdentityDoc): boolean {
  if (doc === "ktp") return !!row.nik;
  if (doc === "npwp") return row.npwp_sama_nik || !!row.npwp;
  return !!row.bank_no_rekening;
}

const verifiedRekening = (r: Pick<IdentityRow, "bank_nama" | "bank_no_rekening" | "bank_atas_nama">) =>
  r.bank_no_rekening && r.bank_nama && r.bank_atas_nama
    ? { bank_nama: r.bank_nama, bank_no_rekening: r.bank_no_rekening, bank_atas_nama: r.bank_atas_nama }
    : null;

/**
 * The row after a write to one document: new values and/or a new file path
 * (null removes the file). `byHr` = HR editing someone else. A write that
 * changes nothing leaves the status alone.
 */
export function applyDocChange(
  prev: IdentityRow,
  doc: IdentityDoc,
  change: { values?: DocValues; file?: string | null },
  byHr: boolean,
): IdentityRow {
  const next: IdentityRow = { ...prev };
  if (change.values) {
    if (change.values.doc !== doc) throw new Error("applyDocChange: values for another document");
    const { doc: _doc, ...v } = change.values;
    Object.assign(next, v);
  }
  if (change.file !== undefined) next[`${doc}_file`] = change.file;
  if (JSON.stringify(pickDoc(prev, doc)) === JSON.stringify(pickDoc(next, doc))) return next;

  const hasData = docHasData(next, doc);
  const status: DocStatus = !hasData && !next[`${doc}_file`] ? "kosong" : byHr && hasData ? "terverifikasi" : "menunggu";
  next[`${doc}_status`] = status;
  if (doc === "rekening" && status === "terverifikasi") next.rekening_terverifikasi = verifiedRekening(next);
  return next;
}

function pickDoc(r: IdentityRow, doc: IdentityDoc) {
  if (doc === "ktp") return [r.nik, r.ktp_file];
  if (doc === "npwp") return [r.npwp, r.npwp_sama_nik, r.npwp_file];
  return [r.bank_nama, r.bank_no_rekening, r.bank_atas_nama, r.rekening_file];
}

/** HR confirms the document matches the original. Rekening becomes the one payroll uses. */
export function verifyDoc(prev: IdentityRow, doc: IdentityDoc): IdentityRow {
  if (!docHasData(prev, doc)) return prev;
  const next: IdentityRow = { ...prev, [`${doc}_status`]: "terverifikasi" };
  if (doc === "rekening") next.rekening_terverifikasi = verifiedRekening(prev);
  return next;
}

/** What the browser gets: masked numbers, statuses, whether a photo exists. Never full numbers or paths. */
export type IdentityView = {
  ktp: { status: DocStatus; nik: string | null; hasFile: boolean };
  npwp: { status: DocStatus; npwp: string | null; samaNik: boolean; hasFile: boolean };
  rekening: {
    status: DocStatus;
    bankNama: string | null;
    noRekening: string | null;
    atasNama: string | null;
    hasFile: boolean;
    /** The verified account payroll uses, when it differs from the one on file. */
    terverifikasiBerbeda: { bankNama: string; noRekening: string; atasNama: string } | null;
  };
};

export function toIdentityView(r: IdentityRow): IdentityView {
  const tv = r.rekening_terverifikasi;
  const differs = tv && tv.bank_no_rekening !== r.bank_no_rekening;
  return {
    ktp: { status: r.ktp_status, nik: maskNumber(r.nik), hasFile: !!r.ktp_file },
    npwp: { status: r.npwp_status, npwp: maskNumber(r.npwp), samaNik: r.npwp_sama_nik, hasFile: !!r.npwp_file },
    rekening: {
      status: r.rekening_status,
      bankNama: r.bank_nama,
      noRekening: maskNumber(r.bank_no_rekening),
      atasNama: r.bank_atas_nama,
      hasFile: !!r.rekening_file,
      terverifikasiBerbeda: differs
        ? { bankNama: tv.bank_nama, noRekening: maskNumber(tv.bank_no_rekening)!, atasNama: tv.bank_atas_nama }
        : null,
    },
  };
}

// ---- files ----

export const IDENTITY_BUCKET = "identity-documents";
export const MAX_IDENTITY_FILE_BYTES = 5 * 1024 * 1024;
export const IDENTITY_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
const EXT: Record<(typeof IDENTITY_MIME)[number], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export function identityFilePath(employeeId: string, doc: IdentityDoc, mime: (typeof IDENTITY_MIME)[number], now = Date.now()) {
  return `${employeeId}/${doc}-${now}.${EXT[mime]}`;
}

export function isIdentityPathFor(path: string, employeeId: string, doc: IdentityDoc): boolean {
  return new RegExp(`^${employeeId}/${doc}-\\d+\\.(jpg|png|webp|pdf)$`).test(path);
}

/** Real type from the first bytes (the declared type is client-controlled). */
export function sniffMime(head: Uint8Array): (typeof IDENTITY_MIME)[number] | null {
  const s = (a: number, b: number) => String.fromCharCode(...head.slice(a, b));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head[0] === 0x89 && s(1, 4) === "PNG") return "image/png";
  if (s(0, 4) === "RIFF" && s(8, 12) === "WEBP") return "image/webp";
  if (s(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

/** Document photos are deleted this long after someone became nonaktif. */
export const PURGE_AFTER_DAYS = 365;

export function shouldPurgeFiles(nonaktifSejak: string | null, now: Date): boolean {
  if (!nonaktifSejak) return false;
  return now.getTime() - Date.parse(nonaktifSejak) >= PURGE_AFTER_DAYS * 86_400_000;
}

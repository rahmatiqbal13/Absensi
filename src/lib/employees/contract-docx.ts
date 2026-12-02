/**
 * Lays out a ContractDoc (contract-document.ts) as a Word file, following the
 * printed PKWT: kop surat with logo, centred title block, numbered pasal with
 * hanging-indent ayat, and a two-column signature block with a meterai box.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  Header,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlignTable,
  WidthType,
  type ParagraphChild,
} from "docx";
import type { Ayat, ContractDoc } from "./contract-document";

const FONT = "Bookman Old Style";
const SIZE = 23; // half-points: 11.5pt
const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } as const;
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
// A4 width minus 2.5 cm + 2 cm margins, in twentieths of a point.
const CONTENT_W = 11906 - 1418 - 1134;
const IND = 400; // ayat hanging indent

const run = (text: string, opts: { bold?: boolean; size?: number; italics?: boolean; color?: string } = {}) =>
  new TextRun({ text, font: FONT, size: opts.size ?? SIZE, bold: opts.bold, italics: opts.italics, color: opts.color });

function p(
  children: ParagraphChild[] | string,
  opts: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; before?: number; after?: number; indent?: { left?: number; hanging?: number } } = {},
) {
  return new Paragraph({
    children: typeof children === "string" ? [run(children)] : children,
    alignment: opts.align ?? AlignmentType.JUSTIFIED,
    spacing: { before: opts.before ?? 0, after: opts.after ?? 0, line: 264 },
    indent: opts.indent,
    // Explicit stop where hanging text starts, so "1.<tab>" lines up in every viewer.
    tabStops: opts.indent?.hanging && opts.indent.left ? [{ type: TabStopType.LEFT, position: opts.indent.left }] : undefined,
  });
}

/** "1.  text" with the text hanging under itself. */
const numbered = (label: string, text: string, left: number) =>
  p([run(`${label}\t${text}`)], { indent: { left, hanging: IND } });

function ayatParagraphs(ayat: Ayat, label: string | null, left: number): Paragraph[] {
  const text = typeof ayat === "string" ? ayat : ayat.text;
  const head = label ? numbered(label, text, left) : p(text, { indent: { left: left - IND } });
  if (typeof ayat === "string") return [head];
  const points = ayat.points.map((pt, i) => numbered(`${String.fromCharCode(97 + i)}.`, pt, left + (label ? IND : 0)));
  return [head, ...points];
}

function cell(children: Paragraph[], width: number, opts: { valign?: (typeof VerticalAlignTable)[keyof typeof VerticalAlignTable] } = {}) {
  return new TableCell({ children, width: { size: width, type: WidthType.DXA }, borders: NO_BORDERS, verticalAlign: opts.valign });
}

/** Label : value rows under a numbered party ("1. Nama : …"). */
function partyTable(no: number, rows: [string, string][]) {
  const w = [IND, 2400, 300, CONTENT_W - IND - 2700];
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: w,
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: rows.map(
      ([k, v], i) =>
        new TableRow({
          children: [
            cell([p(i === 0 ? `${no}.` : "", { align: AlignmentType.LEFT })], w[0]),
            cell([p(k, { align: AlignmentType.LEFT })], w[1]),
            cell([p(":", { align: AlignmentType.LEFT })], w[2]),
            cell([p(v, { align: AlignmentType.LEFT })], w[3]),
          ],
        }),
    ),
  });
}

/** Pixel size of a PNG (from IHDR) or null; JPEG falls back to square. */
function pngSize(buf: Uint8Array): { w: number; h: number } | null {
  if (buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50) return null;
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return { w: v.getUint32(16), h: v.getUint32(20) };
}

export type ContractLogo = { data: Uint8Array; type: "png" | "jpg" } | null;

/** data: URL from fetchLogoDataUrl -> bytes Word can embed (PNG/JPEG only). */
export function logoFromDataUrl(dataUrl: string | null): ContractLogo {
  const m = dataUrl?.match(/^data:image\/(png|jpe?g);base64,(.+)$/);
  if (!m) return null;
  return { data: new Uint8Array(Buffer.from(m[2], "base64")), type: m[1] === "png" ? "png" : "jpg" };
}

function kop(doc: ContractDoc, logo: ContractLogo) {
  const H = 64; // logo height in px
  const size = logo && logo.type === "png" ? pngSize(logo.data) : null;
  const logoW = size ? Math.round((H * size.w) / size.h) : H;
  const w = [1500, 5000, CONTENT_W - 6500];
  const right = doc.kop.alamat.map((line) => p([run(line, { size: 16 })], { align: AlignmentType.RIGHT }));
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: w,
    layout: TableLayoutType.FIXED,
    borders: { ...NO_BORDERS, bottom: { style: BorderStyle.SINGLE, size: 12, color: "000000" } },
    rows: [
      new TableRow({
        children: [
          cell(
            [
              logo
                ? new Paragraph({ children: [new ImageRun({ type: logo.type, data: logo.data, transformation: { width: logoW, height: H } })] })
                : p(""),
            ],
            w[0],
            { valign: VerticalAlignTable.CENTER },
          ),
          cell(
            [
              p([run(doc.kop.instansi, { bold: true, size: 30 })], { align: AlignmentType.LEFT }),
              ...(doc.kop.unit ? [p([run(doc.kop.unit, { bold: true, size: 22 })], { align: AlignmentType.LEFT })] : []),
            ],
            w[1],
            { valign: VerticalAlignTable.CENTER },
          ),
          cell(right.length ? right : [p("")], w[2], { valign: VerticalAlignTable.CENTER }),
        ],
      }),
    ],
  });
}

function signatures(doc: ContractDoc) {
  const half = CONTENT_W / 2;
  const t = doc.ttd;
  const line = (s: string, bold = false) => p([run(s, { bold })], { align: AlignmentType.LEFT });
  const gap = (n: number) => Array.from({ length: n }, () => p(""));
  const meterai = p([run("Meterai 10.000", { size: 16, color: "888888", italics: true })], { align: AlignmentType.LEFT, before: 200, after: 200 });
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [half, half],
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          cell([p(""), line("PIHAK PERTAMA"), line(t.pertama.jabatan), ...gap(4), line(t.pertama.nama, true), line(t.pertama.nip)], half),
          cell([line(t.tempatTanggal), line("PIHAK KEDUA"), meterai, ...gap(2), line(t.kedua.nama, true), line(t.kedua.nip)], half),
        ],
      }),
    ],
  });
}

export async function renderContractDocx(doc: ContractDoc, logo: ContractLogo): Promise<Buffer> {
  const center = (s: string, bold = true) => p([run(s, { bold })], { align: AlignmentType.CENTER });
  const body: (Paragraph | Table)[] = [
    ...doc.judul.map((s) => center(s)),
    center(doc.nomorPlaceholder, false),
    p(doc.pembuka, { before: 240, after: 120 }),
    partyTable(1, doc.pihakPertama.rows),
    p(doc.pihakPertama.bertindak, { before: 120, after: 160, indent: { left: IND } }),
    partyTable(2, doc.pihakKedua.rows),
    p(doc.pihakKedua.bertindak, { before: 120, after: 160, indent: { left: IND } }),
    p(doc.kesepakatan, { after: 120 }),
  ];

  for (const ps of doc.pasal) {
    body.push(p([run(`Pasal ${ps.nomor}`, { bold: true })], { align: AlignmentType.CENTER, before: 240 }));
    body.push(p(ps.judul, { align: AlignmentType.CENTER, after: 120 }));
    if (ps.bebas) for (const a of ps.ayat) body.push(...ayatParagraphs(a, null, IND));
    else ps.ayat.forEach((a, i) => body.push(...ayatParagraphs(a, `${i + 1}.`, IND)));
  }

  body.push(p(doc.penutup, { before: 240, after: 360 }), signatures(doc));

  const document = new Document({
    creator: "tapabsen",
    title: doc.judul.join(" "),
    styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
    sections: [
      {
        properties: {
          page: { size: { width: 11906, height: 16838 }, margin: { top: 2381, bottom: 1134, left: 1418, right: 1134, header: 567 } },
        },
        headers: { default: new Header({ children: [kop(doc, logo), p("")] }) },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(document);
}

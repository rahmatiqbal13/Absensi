/**
 * Text of the surat perjanjian kerja (PKWT) generated from an employee's
 * contract. Pure: the route loads the data, this decides every sentence, and
 * contract-docx.ts lays it out. Everything is filled in except the nomor surat,
 * which stays as dots to be written in after numbering.
 */
import { terbilang } from "@/lib/format/terbilang";
import { JENIS_KELAMIN_LABEL, formatPendidikan, namaBergelar } from "@/lib/employees/personal-data";
import type { Klausul } from "./contract-clauses";

export type ContractSettings = {
  penandatanganNama: string | null;
  penandatanganNip: string | null;
  penandatanganJabatan: string | null;
  unitKerja: string | null;
  singkatanInstansi: string | null;
  tempat: string | null;
  kota: string | null;
  ketentuanIstirahat: string | null;
};

export const DEFAULT_KETENTUAN_ISTIRAHAT =
  "PIHAK PERTAMA menetapkan waktu istirahat pada hari Senin s/d hari Kamis adalah satu jam (pukul 12.00 wib - 13.00 wib), sedangkan hari Jumat pukul 11.30 wib – 13.00 wib.";

export type ContractDocInput = {
  instansi: { nama: string; alamat: string | null; telepon: string | null; email: string | null };
  settings: ContractSettings;
  employee: {
    nama: string;
    gelarDepan: string | null;
    gelarBelakang: string | null;
    jabatan: string;
    tempatLahir: string | null;
    tanggalLahir: string | null;
    pendidikan: string | null;
    jurusan: string | null;
    alamat: string | null;
    jenisKelamin: "L" | "P" | null;
    gajiPokok: number;
  };
  contract: {
    tanggalMulai: string;
    tanggalSelesai: string;
    /** 0074: extra pasal for this contract. */
    klausulKhusus?: Klausul[];
    /** 0074: salary agreed in this contract; null/absent = employee.gajiPokok. */
    gaji?: number | null;
  };
  /** 0074: pasal added to every surat (Pengaturan › Instansi). */
  klausulStandar?: Klausul[];
  /** The schedule that applies to the employee; null = none found. */
  schedule: { jamMasuk: string; jamPulang: string; hariKerja: number[] } | null;
  /** "YYYY-MM-DD" the agreement is signed. */
  tanggalTtd: string;
};

/** One ayat: plain text, or an intro followed by lettered points (a., b., …). */
export type Ayat = string | { text: string; points: string[] };
export type Pasal = { nomor: number; judul: string; /** Numbered ayat; a single unnumbered one when `bebas`. */ ayat: Ayat[]; bebas?: boolean };

export type ContractDoc = {
  kop: { instansi: string; unit: string; alamat: string[] };
  judul: string[];
  nomorPlaceholder: string;
  pembuka: string;
  pihakPertama: { rows: [string, string][]; bertindak: string };
  pihakKedua: { rows: [string, string][]; bertindak: string };
  kesepakatan: string;
  pasal: Pasal[];
  penutup: string;
  ttd: {
    tempatTanggal: string;
    pertama: { jabatan: string; nama: string; nip: string };
    kedua: { nama: string; nip: string };
  };
};

const BLANK = "……………………";
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
const or = (v: string | null | undefined, fallback = BLANK) => (v && v.trim() ? v.trim() : fallback);

/** "01 Januari 2026" */
export function tanggalPanjang(iso: string): string {
  const [y, m, d] = parts(iso);
  return `${String(d).padStart(2, "0")} ${BULAN[m - 1]} ${y}`;
}

/** "01-05-1995" */
export function tanggalAngka(iso: string): string {
  const [y, m, d] = parts(iso);
  return `${String(d).padStart(2, "0")}-${String(m).padStart(2, "0")}-${y}`;
}

/** "Selasa Tanggal Enam Bulan Januari Tahun Dua Ribu Dua Puluh Enam" */
export function tanggalTerbilang(iso: string): string {
  const [y, m, d] = parts(iso);
  const hari = HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${hari} Tanggal ${titleCase(terbilang(d))} Bulan ${BULAN[m - 1]} Tahun ${titleCase(terbilang(y))}`;
}

/** "Rp 3.000.000 (Tiga Juta Rupiah)" */
export function rupiahTerbilang(n: number): string {
  const v = Math.round(n);
  return `Rp ${new Intl.NumberFormat("id-ID").format(v)} (${titleCase(terbilang(v))} Rupiah)`;
}

/** "5 (lima)" */
const angka = (n: number) => `${n} (${terbilang(n)})`;
/** "08:00:00" -> "08.00 wib" */
const jam = (t: string) => `${t.slice(0, 5).replace(":", ".")} wib`;

/**
 * Work days as "hari Senin s/d hari Jumat" when consecutive (Monday-first
 * week), otherwise "hari Senin, Rabu dan Jumat". `days` uses getUTCDay (0 = Minggu).
 */
export function rentangHari(days: readonly number[]): string {
  const order = [...new Set(days)].map((d) => (d + 6) % 7).sort((a, b) => a - b); // Senin = 0
  const name = (i: number) => HARI[(i + 1) % 7];
  if (order.length === 0) return BLANK;
  if (order.length === 1) return `hari ${name(order[0])}`;
  const consecutive = order.every((d, i) => i === 0 || d === order[i - 1] + 1);
  if (consecutive) return `hari ${name(order[0])} s/d hari ${name(order[order.length - 1])}`;
  const names = order.map(name);
  return `hari ${names.slice(0, -1).join(", ")} dan ${names[names.length - 1]}`;
}

/** "Manager SSFC" -> "Tenaga Manager SSFC" (unless it already says Tenaga). */
const sebagaiTenaga = (jabatan: string) => (/^tenaga\b/i.test(jabatan.trim()) ? jabatan.trim() : `Tenaga ${jabatan.trim()}`);

/** Which data the letter needs but the app doesn't have yet (shown to HR before downloading). */
export function missingContractData(input: Pick<ContractDocInput, "settings" | "employee" | "schedule">): string[] {
  const { settings: s, employee: e } = input;
  const missing: string[] = [];
  if (!s.penandatanganNama || !s.penandatanganJabatan) missing.push("Penandatangan PIHAK PERTAMA (Pengaturan › Instansi)");
  if (!s.unitKerja || !s.singkatanInstansi || !s.kota) missing.push("Unit kerja / singkatan instansi / kota (Pengaturan › Instansi)");
  if (!e.tempatLahir || !e.tanggalLahir) missing.push("Tempat & tanggal lahir karyawan");
  if (!e.pendidikan) missing.push("Pendidikan terakhir karyawan");
  if (!e.alamat) missing.push("Alamat KTP karyawan");
  if (!e.jenisKelamin) missing.push("Jenis kelamin karyawan");
  if (!(e.gajiPokok > 0)) missing.push("Gaji pokok (atau gaji kontrak)");
  if (!input.schedule) missing.push("Jadwal kerja (Pengaturan › Jadwal)");
  return missing;
}

export function buildContractDoc(input: ContractDocInput): ContractDoc {
  const { instansi, settings: s, employee: e, contract: c, schedule } = input;
  const gaji = c.gaji && c.gaji > 0 ? c.gaji : e.gajiPokok;
  const U = or(s.singkatanInstansi, instansi.nama);
  const unit = or(s.unitKerja);
  const kota = or(s.kota);
  const mulai = tanggalPanjang(c.tanggalMulai);
  const selesai = tanggalPanjang(c.tanggalSelesai);

  const jumlahHari = schedule ? new Set(schedule.hariKerja).size : 0;
  const hariKerja = schedule ? angka(jumlahHari) : BLANK;
  const pasal3: Ayat[] = [
    `PIHAK PERTAMA menetapkan hari kerja untuk PIHAK KEDUA adalah ${hariKerja} hari kerja dalam 1 (satu) minggu.`,
    `PIHAK PERTAMA menetapkan hari kerja untuk PIHAK KEDUA, bahwa hari kerja efektif adalah ${schedule ? rentangHari(schedule.hariKerja) : BLANK}.`,
    schedule
      ? `PIHAK PERTAMA menetapkan jam masuk kerja pada ${rentangHari(schedule.hariKerja)} adalah pukul ${jam(schedule.jamMasuk)} dan jam pulang kerja adalah pukul ${jam(schedule.jamPulang)}.`
      : `PIHAK PERTAMA menetapkan jam masuk kerja adalah pukul ${BLANK} dan jam pulang kerja adalah pukul ${BLANK}.`,
    ...(s.ketentuanIstirahat?.trim() ? [s.ketentuanIstirahat.trim()] : []),
    `PIHAK PERTAMA menetapkan hari kerja untuk PIHAK KEDUA, libur Nasional yang jatuh pada ${hariKerja} hari kerja dalam 1 (satu) minggu adalah hari kerja libur.`,
  ];

  const base: Pasal[] = [
    {
      nomor: 1,
      judul: "Status dan Tugas",
      ayat: [
        `Terhitung mulai tanggal ${mulai} PIHAK PERTAMA memberi tugas/pekerjaan kepada PIHAK KEDUA dengan status Tenaga Kontrak sebagai ${sebagaiTenaga(e.jabatan)} Pada ${unit} dengan rumusan dan rincian pekerjaan sebagaimana lampiran yang merupakan bagian tidak terpisahkan dari perjanjian ini.`,
        `Pengangkatan sebagai Tenaga Kontrak sebagaimana dimaksud dalam ayat 1, bukan merupakan jaminan untuk diangkat baik sebagai Tenaga Kependidikan Tetap (TKT) Non PNS maupun pengangkatan sebagai Calon Pegawai Negeri Sipil (CPNS) ${U}.`,
      ],
    },
    {
      nomor: 2,
      judul: "Waktu Kontrak",
      ayat: [
        `PIHAK PERTAMA menetapkan batas waktu hubungan kerja sesuai dengan status PIHAK KEDUA terhitung mulai tanggal ${mulai} s/d ${selesai}`,
        `Selama masa kontrak kerja berlangsung, PIHAK PERTAMA dapat memutuskan hubungan kerja dengan PIHAK KEDUA, apabila PIHAK KEDUA dinyatakan tidak memenuhi persyaratan dari ${unit} ${U} dan ${unit} ${U} hanya membayar gaji terakhir berdasarkan jumlah hari kerja yang dijalankan.`,
      ],
    },
    { nomor: 3, judul: "Hari dan Jam Kerja", ayat: pasal3 },
    {
      nomor: 4,
      judul: "Jam Kerja Tambahan (Lembur)",
      bebas: true,
      ayat: [
        {
          text: "PIHAK PERTAMA menetapkan Jam Kerja Tambahan (Lembur) untuk PIHAK KEDUA dengan ketentuan sebagai berikut:",
          points: [
            "Lembur pada hari kerja efektif dibatasi maksimal 3 (tiga) jam dalam sehari;",
            `Lembur dilampiri surat tugas dari ${unit} ${U}, daftar kehadiran (finger print), dan disertai output kegiatan;`,
            `Ketentuan tarif lembur mengikuti ketentuan yang berlaku di ${U}.`,
          ],
        },
      ],
    },
    {
      nomor: 5,
      judul: "Hak dan Kewajiban",
      ayat: [
        `PIHAK PERTAMA memberikan imbalan berupa penghasilan gaji kepada PIHAK KEDUA menurut ketentuan ${U} dan berdasarkan kesepakatan PIHAK KEDUA sebesar ${gaji > 0 ? rupiahTerbilang(gaji) : `Rp ${BLANK}`}`,
        `PIHAK KEDUA berhak mendapatkan cuti, sesuai dengan ketentuan ${U}.`,
        `PIHAK KEDUA wajib mentaati segala ketentuan baik yang diatur dalam surat perjanjian ini maupun peraturan lain yang berlaku di ${U}.`,
        "PIHAK KEDUA bersedia untuk tidak melakukan hubungan kerja dengan pihak lain, selama perjanjian kerja ini berlangsung.",
      ],
    },
    {
      nomor: 6,
      judul: "Pemutusan Hubungan Kerja",
      ayat: [
        {
          text: "Pemutusan hubungan kerja dapat terjadi apabila :",
          points: [
            "PIHAK PERTAMA menilai PIHAK KEDUA tidak cakap/mampu melaksanakan tugas /pekerjaan;",
            "PIHAK KEDUA terlibat masalah pelanggaran disiplin, tata tertib, etika, moral, dan/atau tindak pidana;",
            "PIHAK KEDUA dengan alasan apapun mengundurkan diri pada masa kontrak atau sebelum masa kontrak berakhir;",
            "dalam waktu 5 (lima) hari berturut-turut tidak masuk kerja tanpa adanya alasan yang sah.",
          ],
        },
        "Apabila PIHAK KEDUA memutuskan hubungan kerja dengan PIHAK PERTAMA sebelum berakhirnya masa kontrak, maka PIHAK KEDUA diwajibkan memberitahukan secara tertulis kepada PIHAK PERTAMA berkaitan dengan hal tersebut paling lama 1 (satu) bulan sebelumnya.",
      ],
    },
    {
      nomor: 7,
      judul: "Penilaian, Evaluasi dan Mutasi",
      ayat: [
        {
          text: "PIHAK PERTAMA berhak untuk melakukan penilaian atau evaluasi yang akan dilakukan oleh atasan langsung terhadap pelaksanaan tugas serta kemampuan kerja PIHAK KEDUA selama berlangsungnya masa kontrak sebagai bahan untuk menentukan :",
          points: [
            "kemungkinan untuk perpanjangan kontrak;",
            "kemungkinan untuk berakhirnya masa kontrak tanpa perpanjangan;",
            "kemungkinan memutuskan kontrak sebelum masa kontrak berakhir.",
          ],
        },
        "Kinerja akan dievaluasi setiap 3 bulan sekali apabila ada peningkatan kinerja akan diberikan Penghargaan/reward",
        "Memberitahukan hasil penilaian atau evaluasi dilakukan secara tertulis oleh PIHAK PERTAMA kepada PIHAK KEDUA selambat-lambatnya 3 (tiga) hari sebelum berakhirnya masa kontrak.",
      ],
    },
    {
      nomor: 8,
      judul: "Masa Berlaku Perjanjian",
      bebas: true,
      ayat: [
        "Perjanjian ini mulai berlaku sejak tanggal ditandatangani dan akan berakhir setelah seluruh hak dan kewajiban para pihak berdasarkan Perjanjian ini dipenuhi.",
      ],
    },
    {
      nomor: 9,
      judul: "Penyelesaian Perselisihan",
      ayat: [
        "Apabila terjadi perselisihan atau perbedaan pendapat antara PIHAK PERTAMA dan PIHAK KEDUA dalam pelaksanaan Perjanjian ini, maka para pihak sepakat untuk menyelesaikannya terlebih dahulu melalui musyawarah untuk mufakat.",
        "Apabila penyelesaian secara musyawarah sebagaimana dimaksud pada ayat (1) tidak mencapai kesepakatan, maka para pihak sepakat untuk menyelesaikan perselisihan tersebut melalui mekanisme hukum yang berlaku sesuai dengan ketentuan peraturan perundang-undangan.",
        `Dalam hal penyelesaian melalui mekanisme hukum sebagaimana dimaksud pada ayat (2), para pihak sepakat memilih domisili hukum pada Pengadilan Negeri ${kota}.`,
      ],
    },
  ];

  // Standard then contract-specific clauses go before "Masa Berlaku Perjanjian"
  // (the two closing pasal stay last); then every pasal is renumbered.
  const extra = [...(input.klausulStandar ?? []), ...(c.klausulKhusus ?? [])].map(
    (k): Pasal => ({ nomor: 0, judul: k.judul, ayat: k.ayat, bebas: k.ayat.length === 1 }),
  );
  const at = base.findIndex((p) => p.judul === "Masa Berlaku Perjanjian");
  const pasal = [...base.slice(0, at), ...extra, ...base.slice(at)].map((p, i) => ({ ...p, nomor: i + 1 }));

  const namaKedua = namaBergelar(e.nama, e.gelarDepan, e.gelarBelakang);
  const ttl = [e.tempatLahir?.trim(), e.tanggalLahir ? tanggalAngka(e.tanggalLahir) : null].filter(Boolean).join(", ");
  const jabatanPertama = or(s.penandatanganJabatan);

  return {
    kop: {
      instansi: instansi.nama.toUpperCase(),
      unit: (s.unitKerja ?? "").toUpperCase(),
      alamat: [
        instansi.alamat,
        instansi.telepon ? `Telp. ${instansi.telepon}` : null,
        instansi.email ? `E. ${instansi.email}` : null,
      ].filter((x): x is string => !!x),
    },
    judul: ["PERJANJIAN KERJA PEGAWAI KONTRAK", unit.toUpperCase(), instansi.nama.toUpperCase()],
    nomorPlaceholder: "Nomor : ………………………………………",
    pembuka: `Pada hari ini ${tanggalTerbilang(input.tanggalTtd)} bertempat di ${or(s.tempat)}, telah dilakukan perjanjian antara:`,
    pihakPertama: {
      rows: [
        ["Nama", or(s.penandatanganNama)],
        ["NIP", or(s.penandatanganNip, "-")],
        ["Jabatan", jabatanPertama],
      ],
      bertindak: `Bertindak untuk dan atas nama ${U} yang selanjutnya disebut PIHAK PERTAMA`,
    },
    pihakKedua: {
      rows: [
        ["Nama", namaKedua],
        ["Tempat/Tgl Lahir", or(ttl)],
        ["Pendidikan", or(formatPendidikan(e.pendidikan, e.jurusan))],
        ["Alamat", or(e.alamat)],
        ["Jenis Kelamin", e.jenisKelamin ? titleCase(JENIS_KELAMIN_LABEL[e.jenisKelamin]) : BLANK],
      ],
      bertindak: "Bertindak untuk dan atas nama sendiri yang selanjutnya disebut PIHAK KEDUA",
    },
    kesepakatan: "Kedua belah pihak sepakat membuat perjanjian dengan ketentuan dan syarat-syarat sebagai berikut :",
    pasal,
    penutup: "Demikian perjanjian ini dibuat, bermaterai cukup dan ditandatangani oleh para pihak.",
    ttd: {
      tempatTanggal: `${kota}, ${tanggalPanjang(input.tanggalTtd)}`,
      pertama: { jabatan: jabatanPertama, nama: or(s.penandatanganNama), nip: `NIP ${or(s.penandatanganNip, "-")}` },
      kedua: { nama: namaKedua, nip: "NIP. -" },
    },
  };
}

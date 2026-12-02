import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { employeeIdBySlug, isUuid } from "@/lib/routing/paths";
import { fetchLogoDataUrl } from "@/lib/branding/fetch-logo";
import { getAppSettings } from "@/lib/branding/get-app-settings";
import { toJakartaDateOnly } from "@/lib/attendance/jakarta-date";
import { buildContractDoc } from "@/lib/employees/contract-document";
import { logoFromDataUrl, renderContractDocx } from "@/lib/employees/contract-docx";
import { loadContractDocBase } from "@/lib/employees/load-contract-doc";
import { klausulFromDb } from "@/lib/employees/contract-clauses";

// docx packs with JSZip (Node Buffer).
export const runtime = "nodejs";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Surat perjanjian kerja (.docx) for one PKWT contract, filled in from the
 * employee's data, the schedule and Pengaturan › Instansi. The nomor surat is
 * left blank. ?tanggal=YYYY-MM-DD sets the signing date (default today, WIB).
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me || (me.role !== "hr_admin" && me.role !== "super_admin")) return new Response("Tidak diizinkan.", { status: 403 });

  const found = await employeeIdBySlug(db, slug);
  if (!found || !isUuid(id)) return new Response("Kontrak tidak ditemukan.", { status: 404 });

  const { data: contract } = await db
    .from("employee_contracts")
    // "*": klausul_khusus / gaji_kontrak exist from 0074 on.
    .select("*")
    .eq("id", id)
    .eq("employee_id", found.id)
    .maybeSingle();
  if (!contract) return new Response("Kontrak tidak ditemukan.", { status: 404 });
  if (contract.jenis !== "pkwt" || !contract.tanggal_selesai) {
    return new Response("Surat perjanjian hanya tersedia untuk kontrak PKWT.", { status: 400 });
  }

  const tanggal = new URL(request.url).searchParams.get("tanggal");
  const tanggalTtd = tanggal && /^\d{4}-\d{2}-\d{2}$/.test(tanggal) && !Number.isNaN(Date.parse(tanggal)) ? tanggal : toJakartaDateOnly(new Date());

  const base = await loadContractDocBase(db, found.id);
  if (!base) return new Response("Karyawan tidak ditemukan.", { status: 404 });

  const doc = buildContractDoc({
    ...base,
    contract: {
      tanggalMulai: contract.tanggal_mulai,
      tanggalSelesai: contract.tanggal_selesai,
      klausulKhusus: klausulFromDb(contract.klausul_khusus),
      gaji: contract.gaji_kontrak == null ? null : Number(contract.gaji_kontrak),
    },
    tanggalTtd,
  });
  const logo = logoFromDataUrl(await fetchLogoDataUrl((await getAppSettings()).logoUrl));

  try {
    const buffer = await renderContractDocx(doc, logo);
    const filename = `Perjanjian-Kerja-${found.slug}-${contract.tanggal_mulai}.docx`;
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": DOCX,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("contract docx: render failed", err);
    return new Response("Gagal membuat dokumen.", { status: 500 });
  }
}

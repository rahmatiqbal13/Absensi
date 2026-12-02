import { ExternalLink, FileSignature } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CONTRACT_LABEL, formatTanggal, sortContracts, type Contract } from "@/lib/employees/contracts";

/** The employee's own contracts, with the signed surat when HR has uploaded it. */
export function MyContracts({ contracts }: { contracts: Contract[] }) {
  if (contracts.length === 0) return null;
  return (
    <section aria-labelledby="kontrak-saya" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <FileSignature className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2 id="kontrak-saya" className="text-base font-semibold">Kontrak kerja</h2>
      </div>
      <ul className="divide-y divide-border">
        {sortContracts(contracts).map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 space-y-0.5 text-sm">
              <p className="font-semibold">{CONTRACT_LABEL[c.jenis]}</p>
              <p className="text-muted-foreground">
                {formatTanggal(c.tanggal_mulai)} – {c.tanggal_selesai ? formatTanggal(c.tanggal_selesai) : "tanpa batas waktu"}
              </p>
              {c.nomor_surat && <p className="text-muted-foreground">No. {c.nomor_surat}</p>}
            </div>
            {c.file_path ? (
              <Button asChild variant="outline" size="sm" className="min-h-11">
                <a href={`/kontrak/${c.id}/berkas`} target="_blank" rel="noopener">
                  <ExternalLink className="size-4" aria-hidden="true" /> Lihat surat
                </a>
              </Button>
            ) : (
              <Badge variant="neutral">Surat belum diarsipkan</Badge>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Archive, ExternalLink, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { CONTRACT_DOCUMENT_BUCKET, MAX_CONTRACT_SCAN_BYTES } from "@/lib/employees/contract-files";
import {
  SURAT_STATUS_LABEL,
  formatTanggal,
  suratStatus,
  type Contract,
  type SuratStatus,
} from "@/lib/employees/contracts";

type Result = { ok: true } | { ok: false; error: string };

const STATUS_VARIANT: Record<SuratStatus, "neutral" | "warning" | "success"> = {
  draft: "neutral",
  menunggu_tanda_tangan: "warning",
  ditandatangani: "success",
};

export function SuratStatusBadge({ contract }: { contract: Contract }) {
  const st = suratStatus(contract);
  return <Badge variant={STATUS_VARIANT[st]}>{SURAT_STATUS_LABEL[st]}</Badge>;
}

export const scanHref = (contractId: string) => `/kontrak/${contractId}/berkas`;

/**
 * Paperwork of one contract: the nomor surat once it is numbered, then the
 * signed + meterai'd scan (PDF). Status follows from what is filled in.
 */
export function ContractArchiveDialog({
  contract,
  today,
  setNomor,
  prepareUpload,
  finalizeUpload,
  removeScan,
}: {
  contract: Contract;
  today: string;
  setNomor: (fd: FormData) => Promise<Result>;
  prepareUpload: () => Promise<{ ok: true; path: string; token: string } | { ok: false; error: string }>;
  finalizeUpload: (path: string, fd: FormData) => Promise<Result>;
  removeScan: () => Promise<Result>;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const signed = !!contract.file_path;

  const run = (fn: () => Promise<Result>, done: string, close = true) =>
    startTransition(async () => {
      setError(null);
      try {
        const r = await fn();
        if (!r.ok) return setError(r.error);
        toast.success(done);
        if (close) setOpen(false);
      } catch (e) {
        console.error("contract archive action failed", e);
        setError("Gagal mengirim. Periksa koneksi lalu coba lagi.");
      }
    });

  /** Browser → storage directly (signed upload URL), then the server checks and attaches it. */
  async function upload(fd: FormData): Promise<Result> {
    const file = fd.get("berkas");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Pilih berkas PDF hasil scan." };
    if (file.type !== "application/pdf") return { ok: false, error: "Berkas harus PDF." };
    if (file.size > MAX_CONTRACT_SCAN_BYTES) return { ok: false, error: "Ukuran berkas maksimal 10 MB." };
    const prep = await prepareUpload();
    if (!prep.ok) return prep;
    const { error } = await createBrowserSupabaseClient()
      .storage.from(CONTRACT_DOCUMENT_BUCKET)
      .uploadToSignedUrl(prep.path, prep.token, file, { contentType: "application/pdf" });
    if (error) {
      console.error("contract scan upload failed", error);
      return { ok: false, error: "Gagal mengunggah berkas. Coba lagi." };
    }
    fd.delete("berkas");
    return finalizeUpload(prep.path, fd);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setError(null))}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Archive className="size-4" aria-hidden="true" /> Arsip
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Arsip surat kontrak <SuratStatusBadge contract={contract} />
          </DialogTitle>
          <DialogDescription>
            Isi nomor surat setelah surat diberi nomor, lalu unggah scan PDF setelah bermeterai dan ditandatangani kedua
            pihak. Karyawan dapat melihat scan di menu Profil.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex items-end gap-2"
          action={(fd) => run(() => setNomor(fd), "Nomor surat tersimpan.", false)}
        >
          <Field id={`nomor-${contract.id}`} label="Nomor surat" className="flex-1">
            <Input name="nomor_surat" defaultValue={contract.nomor_surat ?? ""} maxLength={120} placeholder="B/12803/UN38.III.2/KP.02/2026" />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending}>
            Simpan
          </Button>
        </form>

        <div className="space-y-3 border-t border-border pt-4">
          {signed && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
              <span>
                Ditandatangani{contract.ditandatangani_pada ? ` ${formatTanggal(contract.ditandatangani_pada)}` : ""}
              </span>
              <div className="flex gap-1">
                <Button asChild variant="outline" size="sm">
                  <a href={scanHref(contract.id)} target="_blank" rel="noopener">
                    <ExternalLink className="size-4" aria-hidden="true" /> Lihat scan
                  </a>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    if (confirm("Hapus scan ini? Status kembali ke menunggu tanda tangan.")) run(removeScan, "Scan dihapus.", false);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" /> Hapus
                </Button>
              </div>
            </div>
          )}
          <form className="space-y-3" action={(fd) => run(() => upload(fd), signed ? "Scan diganti." : "Kontrak tercatat sudah ditandatangani.")}>
            <Field id={`berkas-${contract.id}`} label={signed ? "Ganti scan (PDF)" : "Scan surat bertanda tangan (PDF)"} hint="Maksimal 10 MB." required>
              <Input name="berkas" type="file" accept="application/pdf" required />
            </Field>
            <Field id={`ttd-${contract.id}`} label="Tanggal ditandatangani" required>
              <Input name="ditandatangani_pada" type="date" max={today} defaultValue={contract.ditandatangani_pada ?? today} required />
            </Field>
            <Button type="submit" disabled={pending}>
              <Upload className="size-4" aria-hidden="true" /> {pending ? "Mengunggah…" : signed ? "Ganti scan" : "Unggah scan"}
            </Button>
          </form>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </DialogContent>
    </Dialog>
  );
}

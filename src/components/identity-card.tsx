"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, Eye, ExternalLink, IdCard, Pencil, ShieldCheck, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  finalizeIdentityUpload,
  prepareIdentityUpload,
  removeIdentityFile,
  revealIdentityField,
  saveIdentityDoc,
  verifyIdentityDoc,
} from "@/app/(account)/profil/identity-actions";
import { compressPhoto } from "@/lib/attendance/compress-photo";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  DOC_FILE_HINT,
  DOC_LABEL,
  DOC_STATUS_LABEL,
  IDENTITY_BUCKET,
  MAX_IDENTITY_FILE_BYTES,
  type DocStatus,
  type IdentityDoc,
  type IdentityView,
  type SecretField,
} from "@/lib/employees/identity";

type Result = { ok: true } | { ok: false; error: string };

const STATUS_VARIANT: Record<DocStatus, "neutral" | "warning" | "success"> = {
  kosong: "neutral",
  menunggu: "warning",
  terverifikasi: "success",
};

/**
 * KTP, NPWP and bank account with their document photos (0073). `self` =
 * the signed-in employee's own data (Profil); otherwise HR viewing an
 * employee, who can also verify. Numbers arrive masked; "Tampilkan" fetches
 * the full one (logged when HR does it).
 */
export function IdentityCard({ employeeId, self, view }: { employeeId: string; self: boolean; view: IdentityView }) {
  const target = self ? null : employeeId;
  return (
    <section aria-labelledby="identitas" className="space-y-4 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <IdCard className="mt-0.5 size-5 text-muted-foreground" aria-hidden="true" />
        <div>
          <h2 id="identitas" className="text-base font-semibold">Dokumen identitas & rekening</h2>
          <p className="text-sm text-muted-foreground">
            {self
              ? "Hanya Anda dan HR yang dapat melihat data ini. Setiap perubahan diperiksa HR; rekening baru dipakai untuk gaji setelah diverifikasi."
              : "Data rahasia: nomor lengkap dan foto berkas yang dibuka HR tercatat di audit log."}
          </p>
        </div>
      </div>
      <div className="divide-y divide-border">
        <DocSection doc="ktp" target={target} employeeId={employeeId} self={self} status={view.ktp.status} hasFile={view.ktp.hasFile}
          rows={[["NIK", view.ktp.nik, "nik"]]}
          form={<SecretInput name="nik" label="NIK (16 digit)" has={!!view.ktp.nik} />}
        />
        <DocSection doc="npwp" target={target} employeeId={employeeId} self={self} status={view.npwp.status} hasFile={view.npwp.hasFile}
          rows={[["NPWP", view.npwp.samaNik ? "Sama dengan NIK" : view.npwp.npwp, view.npwp.samaNik ? undefined : "npwp"]]}
          form={<NpwpInputs samaNik={view.npwp.samaNik} has={!!view.npwp.npwp} />}
        />
        <DocSection doc="rekening" target={target} employeeId={employeeId} self={self} status={view.rekening.status} hasFile={view.rekening.hasFile}
          rows={[
            ["Bank", view.rekening.bankNama],
            ["No. rekening", view.rekening.noRekening, "bank_no_rekening"],
            ["Atas nama", view.rekening.atasNama],
          ]}
          note={
            view.rekening.terverifikasiBerbeda
              ? `Gaji masih ditransfer ke rekening terverifikasi sebelumnya (${view.rekening.terverifikasiBerbeda.bankNama} ${view.rekening.terverifikasiBerbeda.noRekening} a.n. ${view.rekening.terverifikasiBerbeda.atasNama}) sampai HR memverifikasi yang baru.`
              : null
          }
          form={
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="bank_nama" label="Nama bank">
                <Input name="bank_nama" defaultValue={view.rekening.bankNama ?? ""} maxLength={60} placeholder="BNI, BRI, Mandiri, BCA, …" />
              </Field>
              <Field id="bank_atas_nama" label="Atas nama">
                <Input name="bank_atas_nama" defaultValue={view.rekening.atasNama ?? ""} maxLength={100} />
              </Field>
              <SecretInput name="bank_no_rekening" label="Nomor rekening" has={!!view.rekening.noRekening} />
            </div>
          }
        />
      </div>
    </section>
  );
}

function SecretInput({ name, label, has }: { name: SecretField; label: string; has: boolean }) {
  return (
    <Field id={name} label={label} hint={has ? "Kosongkan bila tidak berubah." : undefined}>
      <Input name={name} inputMode="numeric" autoComplete="off" maxLength={30} />
    </Field>
  );
}

function NpwpInputs({ samaNik, has }: { samaNik: boolean; has: boolean }) {
  const [sama, setSama] = useState(samaNik);
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="npwp_sama_nik" checked={sama} onChange={(e) => setSama(e.target.checked)} className="size-4" />
        NPWP sama dengan NIK (berlaku sejak 2024)
      </label>
      {!sama && <SecretInput name="npwp" label="Nomor NPWP (15/16 digit)" has={has} />}
    </div>
  );
}

function DocSection({
  doc,
  target,
  employeeId,
  self,
  status,
  hasFile,
  rows,
  form,
  note,
}: {
  doc: IdentityDoc;
  target: string | null;
  employeeId: string;
  self: boolean;
  status: DocStatus;
  hasFile: boolean;
  rows: [string, string | null, SecretField?][];
  form: React.ReactNode;
  note?: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Partial<Record<SecretField, string | null>>>({});
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<Result>, done: string, after?: () => void) =>
    startTransition(async () => {
      setError(null);
      try {
        const r = await fn();
        if (!r.ok) return setError(r.error);
        toast.success(done);
        after?.();
      } catch (e) {
        console.error("identity action failed", e);
        setError("Gagal mengirim. Periksa koneksi lalu coba lagi.");
      }
    });

  async function upload(file: File): Promise<Result> {
    const ready = file.type.startsWith("image/") ? await compressPhoto(file, 1600, 0.85) : file;
    if (ready.size > MAX_IDENTITY_FILE_BYTES) return { ok: false, error: "Ukuran berkas maksimal 5 MB." };
    const prep = await prepareIdentityUpload(target, doc, ready.type);
    if (!prep.ok) return prep;
    const { error } = await createBrowserSupabaseClient()
      .storage.from(IDENTITY_BUCKET)
      .uploadToSignedUrl(prep.path, prep.token, ready, { contentType: ready.type });
    if (error) {
      console.error("identity upload failed", error);
      return { ok: false, error: "Gagal mengunggah berkas. Coba lagi." };
    }
    return finalizeIdentityUpload(target, doc, prep.path);
  }

  return (
    <div className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          {DOC_LABEL[doc]} <Badge variant={STATUS_VARIANT[status]}>{DOC_STATUS_LABEL[status]}</Badge>
        </p>
        <div className="flex flex-wrap gap-1">
          {!self && status === "menunggu" && (
            <Button size="sm" disabled={pending} onClick={() => run(() => verifyIdentityDoc(employeeId, doc), `${DOC_LABEL[doc]} terverifikasi.`)}>
              <BadgeCheck className="size-4" aria-hidden="true" /> Verifikasi
            </Button>
          )}
          {!editing && (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden="true" /> Ubah
            </Button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-sm">
        {rows.map(([label, value, secret]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <span className={value ? "font-mono tabular-nums" : "italic text-muted-foreground"}>
                {secret && revealed[secret] !== undefined ? revealed[secret] ?? "—" : value ?? "Belum diisi"}
              </span>
              {secret && value && revealed[secret] === undefined && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
                  onClick={() =>
                    startTransition(async () => {
                      const r = await revealIdentityField(target, secret);
                      if (r.ok) setRevealed((v) => ({ ...v, [secret]: r.value }));
                      else toast.error(r.error);
                    })
                  }
                >
                  <Eye className="size-3.5" aria-hidden="true" /> Tampilkan
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {note && (
        <Alert>
          <ShieldCheck className="size-4" aria-hidden="true" />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {hasFile ? (
          <>
            <Button asChild size="sm" variant="outline">
              <a href={`/dokumen/${employeeId}/${doc}`} target="_blank" rel="noopener">
                <ExternalLink className="size-4" aria-hidden="true" /> Lihat berkas
              </a>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              className="text-muted-foreground hover:text-destructive"
              onClick={() => {
                if (confirm(`Hapus foto ${DOC_LABEL[doc]}?`)) run(() => removeIdentityFile(target, doc), "Berkas dihapus.");
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" /> Hapus berkas
            </Button>
          </>
        ) : (
          <span className="text-sm text-muted-foreground">Belum ada foto berkas.</span>
        )}
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-muted">
          <Upload className="size-4" aria-hidden="true" /> {hasFile ? "Ganti foto" : DOC_FILE_HINT[doc]}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="sr-only"
            disabled={pending}
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (f) run(() => upload(f), "Berkas terunggah.");
            }}
          />
        </label>
      </div>

      {editing && (
        <form
          className="space-y-3 rounded-lg border border-border p-3"
          action={(fd) => run(() => saveIdentityDoc(target, doc, fd), `${DOC_LABEL[doc]} tersimpan.`, () => setEditing(false))}
        >
          {form}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Menyimpan…" : "Simpan"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => (setEditing(false), setError(null))}>
              Batal
            </Button>
          </div>
        </form>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

"use client";

import { useTransition } from "react";
import { FileSignature } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_KETENTUAN_ISTIRAHAT, type ContractSettings } from "@/lib/employees/contract-document";
import { KlausulEditor } from "@/components/klausul-editor";
import type { Klausul } from "@/lib/employees/contract-clauses";

type Result = { ok: true } | { ok: false; error: string };

/** PIHAK PERTAMA + fixed lines of the generated surat perjanjian kerja. */
export function ContractSettingsForm({
  defaults,
  klausulStandar,
  save,
}: {
  defaults: ContractSettings;
  /** 0074; null before the migration (editor hidden). */
  klausulStandar: Klausul[] | null;
  save: (fd: FormData) => Promise<Result>;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Card>
      <CardContent>
        <form
          className="space-y-5"
          action={(fd) =>
            startTransition(async () => {
              try {
                const r = await save(fd);
                if (r.ok) toast.success("Pengaturan surat kontrak tersimpan.");
                else toast.error(r.error);
              } catch (e) {
                console.error("saveContractSettings failed", e);
                toast.error("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
              }
            })
          }
        >
          <div className="flex items-start gap-3">
            <FileSignature className="mt-0.5 size-5 text-muted-foreground" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold">Surat kontrak kerja</h2>
              <p className="text-sm text-muted-foreground">
                Dipakai saat HR mengunduh surat perjanjian kerja (.docx) dari tab Kontrak karyawan. Nomor surat
                selalu dikosongkan.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="kontrak_penandatangan_nama" label="Nama penandatangan (PIHAK PERTAMA)" hint="Lengkap dengan gelar.">
              <Input name="kontrak_penandatangan_nama" defaultValue={defaults.penandatanganNama ?? ""} maxLength={150} />
            </Field>
            <Field id="kontrak_penandatangan_nip" label="NIP penandatangan">
              <Input name="kontrak_penandatangan_nip" defaultValue={defaults.penandatanganNip ?? ""} maxLength={30} inputMode="numeric" />
            </Field>
            <Field id="kontrak_penandatangan_jabatan" label="Jabatan penandatangan" className="sm:col-span-2">
              <Input name="kontrak_penandatangan_jabatan" defaultValue={defaults.penandatanganJabatan ?? ""} maxLength={200} />
            </Field>
            <Field id="kontrak_unit_kerja" label="Unit kerja" hint="Baris kedua kop & judul, mis. Direktorat Unesa Science Center.">
              <Input name="kontrak_unit_kerja" defaultValue={defaults.unitKerja ?? ""} maxLength={150} />
            </Field>
            <Field id="kontrak_singkatan_instansi" label="Singkatan instansi" hint="Dipakai di isi pasal, mis. Unesa.">
              <Input name="kontrak_singkatan_instansi" defaultValue={defaults.singkatanInstansi ?? ""} maxLength={50} />
            </Field>
            <Field id="kontrak_tempat" label="Tempat perjanjian dibuat" className="sm:col-span-2" hint="Melanjutkan “… bertempat di”.">
              <Input name="kontrak_tempat" defaultValue={defaults.tempat ?? ""} maxLength={300} />
            </Field>
            <Field id="kontrak_kota" label="Kota" hint="Tempat tanda tangan dan Pengadilan Negeri.">
              <Input name="kontrak_kota" defaultValue={defaults.kota ?? ""} maxLength={60} />
            </Field>
          </div>
          <Field
            id="kontrak_ketentuan_istirahat"
            label="Ketentuan waktu istirahat (Pasal 3)"
            hint="Jam masuk/pulang dan hari kerja diambil otomatis dari jadwal karyawan; jam istirahat belum ada di jadwal, jadi ditulis di sini. Kosongkan untuk menghilangkan ayat ini."
          >
            <Textarea
              name="kontrak_ketentuan_istirahat"
              defaultValue={defaults.ketentuanIstirahat ?? DEFAULT_KETENTUAN_ISTIRAHAT}
              maxLength={600}
              className="min-h-20"
            />
          </Field>
          {klausulStandar && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Klausul standar</legend>
              <p className="text-sm text-muted-foreground">
                Pasal tambahan yang ikut di semua surat perjanjian, mis. kerahasiaan. Klausul khusus per kontrak diatur
                di tab Kontrak karyawan.
              </p>
              <KlausulEditor
                name="kontrak_klausul_standar"
                initial={klausulStandar}
                emptyHint="Belum ada klausul standar. Surat memakai 9 pasal bawaan."
              />
            </fieldset>
          )}
          <Button type="submit" disabled={pending}>
            Simpan
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

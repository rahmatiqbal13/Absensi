"use client";

import { useState, useTransition } from "react";
import { UserPen } from "lucide-react";
import { toast } from "sonner";
import { PersonalDataFields } from "@/components/personal-data-fields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { JENIS_KELAMIN_LABEL, formatNomorPegawai, formatPendidikan, type PersonalData } from "@/lib/employees/personal-data";
import { formatTanggal } from "@/lib/employees/contracts";

type Result = { ok: true } | { ok: false; error: string };

/** HR view of the data diri, with an edit dialog (new hires, corrections). */
export function PersonalDataCard({
  data,
  nomorPegawai,
  save,
}: {
  data: PersonalData;
  nomorPegawai: string | null;
  save: (fd: FormData) => Promise<Result>;
}) {
  const rows: [string, string][] = [
    ["Nomor pegawai", formatNomorPegawai(nomorPegawai) ?? "Belum ada (menunggu tanggal lahir)"],
    ["Tempat, tanggal lahir", [data.tempat_lahir, data.tanggal_lahir ? formatTanggal(data.tanggal_lahir) : null].filter(Boolean).join(", ") || "—"],
    ["Jenis kelamin", data.jenis_kelamin ? JENIS_KELAMIN_LABEL[data.jenis_kelamin] : "—"],
    ["Agama", data.agama ?? "—"],
    ["Pendidikan terakhir", formatPendidikan(data.pendidikan_terakhir, data.jurusan) ?? "—"],
    ["Gelar", [data.gelar_depan, data.gelar_belakang].filter(Boolean).join(" · ") || "—"],
    ["Alamat KTP", data.alamat_ktp ?? "—"],
    ["Alamat domisili", data.alamat_domisili ?? (data.alamat_ktp ? "Sama dengan KTP" : "—")],
  ];
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Data diri</h2>
            <p className="text-sm text-muted-foreground">Diisi karyawan di menu Profil, atau oleh HR.</p>
          </div>
          <EditDialog data={data} hasNomor={!!nomorPegawai} action={save} />
        </div>
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className={k === "Nomor pegawai" && nomorPegawai ? "font-mono font-semibold" : ""}>{v}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function EditDialog({ data, hasNomor, action }: { data: PersonalData; hasNomor: boolean; action: (fd: FormData) => Promise<Result> }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setError(null))}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UserPen className="size-4" aria-hidden="true" /> Ubah data diri
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Ubah data diri</DialogTitle>
          <DialogDescription>
            Untuk karyawan baru yang belum login, atau membetulkan data. Karyawan tetap bisa mengubahnya sendiri di
            Profil. Perubahan tercatat di audit log.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          action={(fd) =>
            startTransition(async () => {
              setError(null);
              const r = await action(fd);
              if (r.ok) {
                toast.success("Data diri tersimpan.");
                setOpen(false);
              } else setError(r.error);
            })
          }
        >
          <PersonalDataFields
            saved={data}
            tanggalHint={hasNomor ? "Mengubah tanggal lahir membuat ulang nomor pegawai." : undefined}
          />
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Menyimpan…" : "Simpan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

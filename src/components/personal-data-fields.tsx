import { Field } from "@/components/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { AGAMA_OPTIONS, JENIS_KELAMIN_LABEL, PENDIDIKAN_OPTIONS, type PersonalData } from "@/lib/employees/personal-data";

/** The data diri inputs, shared by the employee's Profil and HR's edit dialog. Names match validatePersonalData. */
export function PersonalDataFields({ saved, tanggalHint }: { saved: PersonalData; tanggalHint?: string }) {
  return (
    <>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="tempat_lahir" label="Tempat lahir">
        <Input name="tempat_lahir" defaultValue={saved.tempat_lahir ?? ""} maxLength={100} />
      </Field>
      <Field id="tanggal_lahir" label="Tanggal lahir" hint={tanggalHint}>
        <Input name="tanggal_lahir" type="date" defaultValue={saved.tanggal_lahir ?? ""} min="1930-01-01" />
      </Field>
      <Field id="jenis_kelamin" label="Jenis kelamin">
        <NativeSelect name="jenis_kelamin" defaultValue={saved.jenis_kelamin ?? ""}>
          <option value="">—</option>
          {Object.entries(JENIS_KELAMIN_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="agama" label="Agama">
        <NativeSelect name="agama" defaultValue={saved.agama ?? ""}>
          <option value="">—</option>
          {AGAMA_OPTIONS.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="pendidikan_terakhir" label="Pendidikan terakhir">
        <NativeSelect name="pendidikan_terakhir" defaultValue={saved.pendidikan_terakhir ?? ""}>
          <option value="">—</option>
          {PENDIDIKAN_OPTIONS.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="jurusan" label="Jurusan / program studi" hint="Mis. Sistem Informasi. Dipakai di surat kontrak.">
        <Input name="jurusan" defaultValue={saved.jurusan ?? ""} maxLength={100} />
      </Field>
      <Field id="gelar_depan" label="Gelar depan" hint="Mis. Dr. Kosongkan bila tidak ada.">
        <Input name="gelar_depan" defaultValue={saved.gelar_depan ?? ""} maxLength={30} />
      </Field>
      <Field id="gelar_belakang" label="Gelar belakang" hint="Mis. S.Kom. Kosongkan bila tidak ada.">
        <Input name="gelar_belakang" defaultValue={saved.gelar_belakang ?? ""} maxLength={60} />
      </Field>
    </div>
    <Field id="alamat_ktp" label="Alamat sesuai KTP">
      <Textarea name="alamat_ktp" defaultValue={saved.alamat_ktp ?? ""} maxLength={300} className="min-h-16" />
    </Field>
    <Field id="alamat_domisili" label="Alamat domisili" hint="Kosongkan bila sama dengan alamat KTP.">
      <Textarea name="alamat_domisili" defaultValue={saved.alamat_domisili ?? ""} maxLength={300} className="min-h-16" />
    </Field>
    </>
  );
}

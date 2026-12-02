-- Surat perjanjian kerja (PKWT) generated as .docx from an employee's contract
-- (src/lib/employees/contract-document.ts). Everything is filled in from data
-- the app already holds except the nomor surat, which stays blank.
--
-- 1. Data diri gains gelar + jurusan ("S1 – Sistem Informasi", "…, S.Kom.").
--    Filled in by the employee like the rest of 0056.
-- 2. app_settings gains the PIHAK PERTAMA signatory and the unit / place lines
--    of the letter. Written by super admin (existing app_settings_write policy).

alter table public.employees
  add column if not exists gelar_depan text check (gelar_depan is null or length(gelar_depan) <= 30),
  add column if not exists gelar_belakang text check (gelar_belakang is null or length(gelar_belakang) <= 60),
  add column if not exists jurusan text check (jurusan is null or length(jurusan) <= 100);

grant update (gelar_depan, gelar_belakang, jurusan) on public.employees to authenticated;

-- Self-service allow-list: 0056 plus the three new data diri columns.
create or replace function public.prevent_employee_self_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if is_hr_admin_role() = false and auth.uid() = old.id then
    if (to_jsonb(new) - 'no_telp' - 'foto_profil_url' - 'nomor_pegawai' - 'tempat_lahir' - 'tanggal_lahir'
          - 'jenis_kelamin' - 'agama' - 'alamat_ktp' - 'alamat_domisili' - 'pendidikan_terakhir'
          - 'gelar_depan' - 'gelar_belakang' - 'jurusan')
       is distinct from
       (to_jsonb(old) - 'no_telp' - 'foto_profil_url' - 'nomor_pegawai' - 'tempat_lahir' - 'tanggal_lahir'
          - 'jenis_kelamin' - 'agama' - 'alamat_ktp' - 'alamat_domisili' - 'pendidikan_terakhir'
          - 'gelar_depan' - 'gelar_belakang' - 'jurusan')
    then
      raise exception 'not allowed to change protected fields on own employee record';
    end if;
  end if;
  return new;
end;
$$;

-- Not granted to anon (0028): only signed-in users read these.
alter table public.app_settings
  add column if not exists kontrak_penandatangan_nama text,
  add column if not exists kontrak_penandatangan_nip text,
  add column if not exists kontrak_penandatangan_jabatan text,
  -- "Direktorat Unesa Science Center": second line of the kop, PIHAK KEDUA's unit.
  add column if not exists kontrak_unit_kerja text,
  -- "Unesa": short name used throughout the pasal text.
  add column if not exists kontrak_singkatan_instansi text,
  -- "Kantor Direktorat … Kampus Lidah Wetan": where the agreement is made.
  add column if not exists kontrak_tempat text,
  -- "Surabaya": signing city and Pengadilan Negeri.
  add column if not exists kontrak_kota text,
  -- Pasal 3 ayat 4 (rest hours are not part of work_schedules).
  add column if not exists kontrak_ketentuan_istirahat text;

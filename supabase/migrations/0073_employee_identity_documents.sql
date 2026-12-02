-- Identitas & rekening: NIK (KTP), NPWP and the payroll bank account, each with
-- an optional photo/scan of the document (src/lib/employees/identity.ts).
--
-- Kept OUT of `employees` on purpose: that table is readable by an atasan
-- (can_supervise, 0068). This one is readable only by the employee and HR, and
-- has no write policy at all: every write goes through server actions with the
-- service role after the app checked who is asking and validated the values.
--
-- Status per document: 'kosong' | 'menunggu' (filled/changed by the employee,
-- HR still has to check it against the original) | 'terverifikasi'.
-- A bank-account change by the employee never takes effect by itself: payroll
-- reads rekening_terverifikasi, which only HR's verification overwrites.

create table if not exists public.employee_identity (
  employee_id uuid primary key references public.employees(id) on delete cascade,

  nik text check (nik is null or nik ~ '^[0-9]{16}$'),
  ktp_file text,
  ktp_status text not null default 'kosong' check (ktp_status in ('kosong', 'menunggu', 'terverifikasi')),

  -- Since 2024 an individual's NIK is their NPWP; npwp_sama_nik records that.
  npwp text check (npwp is null or npwp ~ '^[0-9]{15,16}$'),
  npwp_sama_nik boolean not null default false,
  npwp_file text,
  npwp_status text not null default 'kosong' check (npwp_status in ('kosong', 'menunggu', 'terverifikasi')),

  bank_nama text check (bank_nama is null or length(bank_nama) <= 60),
  bank_no_rekening text check (bank_no_rekening is null or bank_no_rekening ~ '^[0-9]{5,20}$'),
  bank_atas_nama text check (bank_atas_nama is null or length(bank_atas_nama) <= 100),
  rekening_file text,
  rekening_status text not null default 'kosong' check (rekening_status in ('kosong', 'menunggu', 'terverifikasi')),
  -- {"bank_nama", "bank_no_rekening", "bank_atas_nama"} as last verified by HR.
  rekening_terverifikasi jsonb,

  updated_at timestamptz not null default now()
);

alter table public.employee_identity enable row level security;

drop policy if exists employee_identity_select on public.employee_identity;
create policy employee_identity_select on public.employee_identity
  for select using (employee_id = auth.uid() or public.is_hr_admin_role());

-- Private bucket, service-role access only (same model as 0038 / 0072).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identity-documents', 'identity-documents', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- When someone became nonaktif, so document photos can be purged a year later.
alter table public.employees add column if not exists nonaktif_sejak timestamptz;

create or replace function public.track_employee_nonaktif_sejak()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'nonaktif' and (tg_op = 'INSERT' or old.status is distinct from 'nonaktif') then
    new.nonaktif_sejak := now();
  elsif new.status = 'aktif' then
    new.nonaktif_sejak := null;
  end if;
  return new;
end;
$$;

drop trigger if exists employees_nonaktif_sejak on public.employees;
create trigger employees_nonaktif_sejak
  before insert or update of status on public.employees
  for each row execute function public.track_employee_nonaktif_sejak();

-- Backfill from the audit log for people already nonaktif.
update public.employees e
set nonaktif_sejak = coalesce(
  (select max(a.waktu) from public.audit_logs a
    where a.target_employee_id = e.id and a.aksi = 'employee_deactivated'),
  now())
where e.status = 'nonaktif' and e.nonaktif_sejak is null;

-- HR bell: an employee submitted / changed a document.
alter table public.notifications drop constraint if exists notifications_jenis_check;
alter table public.notifications
  add constraint notifications_jenis_check check (jenis in ('lupa_absen', 'slip_gaji', 'kontrak', 'pengumuman', 'pengajuan', 'dokumen'));

-- Daily 02:00 WIB: delete document photos of people nonaktif for over a year
-- (numbers stay for the tax archive). Same Vault secrets as 0047 / 0049.
select cron.schedule(
  'purge-dokumen-identitas',
  '0 19 * * *',
  $$
  select net.http_get(
    url := (select rtrim(decrypted_secret, '/') from vault.decrypted_secrets where name = 'app_url')
      || '/api/cron/purge-dokumen',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 30000
  )
  $$
);

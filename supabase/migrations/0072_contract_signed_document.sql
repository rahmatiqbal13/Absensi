-- Signed surat perjanjian kerja kept with its contract (follows 0071).
--
-- Status is derived, not stored (src/lib/employees/contract-status.ts):
--   draft                  nomor_surat and file_path both empty
--   menunggu_tanda_tangan  nomor_surat filled, no scan yet
--   ditandatangani         scan (file_path) uploaded
--
-- The scan sits in a private bucket. Like leave attachments (0038) there are no
-- storage policies: the server writes and reads it with the service role after
-- checking the viewer is HR or the contract's own employee, and hands out
-- short-lived signed URLs.

alter table public.employee_contracts
  add column if not exists nomor_surat text check (nomor_surat is null or (btrim(nomor_surat) <> '' and length(nomor_surat) <= 120)),
  add column if not exists file_path text,
  add column if not exists ditandatangani_pada date,
  add column if not exists diunggah_pada timestamptz,
  add column if not exists diunggah_oleh uuid references public.employees(id) on delete set null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contract-documents', 'contract-documents', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

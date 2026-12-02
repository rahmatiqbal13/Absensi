-- Klausul khusus & gaji kontrak (src/lib/employees/contract-clauses.ts).
--
-- employee_contracts.klausul_khusus: extra pasal for this contract only,
--   [{"judul": "Kerahasiaan", "ayat": ["…", "…"]}, …]
-- employee_contracts.gaji_kontrak: the salary agreed in this contract when it
--   differs from employees.gaji_pokok (null = use gaji_pokok). Only the
--   surat perjanjian uses it; payroll still reads gaji_pokok.
-- app_settings.kontrak_klausul_standar: pasal added to every generated surat.
-- In the surat, standar then khusus go before "Masa Berlaku Perjanjian" and
-- every pasal is renumbered.

alter table public.employee_contracts
  add column if not exists klausul_khusus jsonb not null default '[]'::jsonb
    check (jsonb_typeof(klausul_khusus) = 'array' and jsonb_array_length(klausul_khusus) <= 10),
  add column if not exists gaji_kontrak numeric(14,2) check (gaji_kontrak is null or gaji_kontrak > 0);

alter table public.app_settings
  add column if not exists kontrak_klausul_standar jsonb not null default '[]'::jsonb
    check (jsonb_typeof(kontrak_klausul_standar) = 'array' and jsonb_array_length(kontrak_klausul_standar) <= 10);

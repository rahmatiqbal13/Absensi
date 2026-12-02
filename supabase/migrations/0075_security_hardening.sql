-- Security review 2026-12 (see the review notes in the PR / conversation).
--
-- 1. Reference tables were readable by ANY authenticated user. With Supabase
--    email signup enabled, a stranger could register, confirm their own email
--    and read branch locations / geofences, schedules, holidays and the tax
--    tables. Now: only an active employee (current_employee_role(), 0068).
--    Signup itself must also be switched off in the Supabase dashboard.
-- 2. attendance-photos had no size / type limit: any signed-in account could
--    fill storage with arbitrary files in its own folder. Selfies are JPEG,
--    compressed client-side (≈150 KB; uncompressed fallback a few MB).

drop policy if exists branches_select on public.branches;
create policy branches_select on public.branches
  for select using (public.current_employee_role() is not null);

drop policy if exists departments_select on public.departments;
create policy departments_select on public.departments
  for select using (public.current_employee_role() is not null);

drop policy if exists holidays_select on public.holidays;
create policy holidays_select on public.holidays
  for select using (public.current_employee_role() is not null);

drop policy if exists shifts_select on public.shifts;
create policy shifts_select on public.shifts
  for select using (public.current_employee_role() is not null);

drop policy if exists work_schedules_select on public.work_schedules;
create policy work_schedules_select on public.work_schedules
  for select using (public.current_employee_role() is not null);

drop policy if exists pph21_ptkp_kategori_select on public.pph21_ptkp_kategori;
create policy pph21_ptkp_kategori_select on public.pph21_ptkp_kategori
  for select using (public.current_employee_role() is not null);

drop policy if exists pph21_ter_rates_select on public.pph21_ter_rates;
create policy pph21_ter_rates_select on public.pph21_ter_rates
  for select using (public.current_employee_role() is not null);

update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg']
where id = 'attendance-photos';

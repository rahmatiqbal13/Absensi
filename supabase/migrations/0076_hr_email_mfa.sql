-- Verifikasi dua langkah lewat email untuk HR admin & super admin
-- (src/lib/auth/mfa.ts). After the password, a 6-digit code sent by email
-- marks THIS login session (the JWT's session_id) as verified for 12 hours.
--
-- Enforced in the database, not only in the app: while app_settings.mfa_hr_wajib
-- is on, is_hr_admin_role() / is_admin_role() / is_super_admin() are false for
-- a session that has not been verified. Someone who signs in straight against
-- the Supabase API with a stolen HR password gets only an employee's own rows.
--
-- Off by default. A super admin switches it on from Pengaturan › Instansi after
-- receiving a test code (so email delivery is proven first). Emergency switch
-- off (SQL editor):  update app_settings set mfa_hr_wajib = false;

alter table public.app_settings add column if not exists mfa_hr_wajib boolean not null default false;

-- Verified sessions. Service role only (no policies).
create table if not exists public.mfa_sessions (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists mfa_sessions_user_idx on public.mfa_sessions (user_id);
alter table public.mfa_sessions enable row level security;

-- Pending codes (hashed). Service role only.
create table if not exists public.mfa_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  code_hash text not null,
  salt text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists mfa_codes_session_idx on public.mfa_codes (session_id, created_at desc);
alter table public.mfa_codes enable row level security;

revoke all on public.mfa_sessions, public.mfa_codes from anon, authenticated;

-- The current request's login session has passed the email code (or MFA is off).
create or replace function public.mfa_session_ok()
returns boolean language sql security definer set search_path = public stable as $$
  select
    not coalesce((select mfa_hr_wajib from app_settings where id = 1), false)
    or exists (
      select 1 from mfa_sessions
      where session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
        and user_id = auth.uid()
        and expires_at > now()
    );
$$;

create or replace function public.is_hr_admin_role()
returns boolean language sql security definer set search_path = public stable as $$
  select coalesce(current_employee_role() in ('hr_admin', 'super_admin'), false) and mfa_session_ok();
$$;

create or replace function public.is_admin_role()
returns boolean language sql security definer set search_path = public stable as $$
  select coalesce(current_employee_role() in ('hr_admin', 'super_admin'), false) and mfa_session_ok();
$$;

create or replace function public.is_super_admin()
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from employees
    where id = auth.uid() and role = 'super_admin' and status = 'aktif'
  ) and mfa_session_ok();
$$;

-- For the app's proxy: does this signed-in user still need to enter a code?
create or replace function public.mfa_status()
returns jsonb language sql security definer set search_path = public stable as $$
  select jsonb_build_object(
    'required', coalesce((select mfa_hr_wajib from app_settings where id = 1), false)
                and coalesce(current_employee_role() in ('hr_admin', 'super_admin'), false),
    'verified', exists (
      select 1 from mfa_sessions
      where session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
        and user_id = auth.uid()
        and expires_at > now()
    )
  );
$$;

revoke execute on function public.mfa_session_ok() from public, anon;
revoke execute on function public.mfa_status() from public, anon;
grant execute on function public.mfa_session_ok() to authenticated, service_role;
grant execute on function public.mfa_status() to authenticated, service_role;

-- K3 guard (0068) trusted current_employee_role() = 'super_admin' directly;
-- require the verified session there too.
create or replace function public.guard_super_admin_accounts()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Service role (auth.uid() null) and verified super admins are not restricted.
  if auth.uid() is null or (current_employee_role() = 'super_admin' and mfa_session_ok()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.role = 'super_admin' then
      raise exception 'only a super admin may grant the super_admin role';
    end if;
    return new;
  end if;
  if new.role = 'super_admin' and old.role is distinct from 'super_admin' then
    raise exception 'only a super admin may grant the super_admin role';
  end if;
  if old.role = 'super_admin' and auth.uid() is distinct from old.id then
    raise exception 'only a super admin may change a super admin account';
  end if;
  return new;
end;
$$;

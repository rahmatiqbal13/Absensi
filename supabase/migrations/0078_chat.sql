-- Chat (Pesan). Spec: docs/superpowers/specs/2026-12-08-chat-design.md
--   direct — 1-on-1 between two employees; readable ONLY by those two (HR too
--            is locked out — enforced here, not in the UI).
--   hr     — one "Tim HR" thread per employee, shared by that employee and every
--            hr_admin / super_admin (is_hr_admin_role, never is_admin_role —
--            that one includes atasan).
-- employees_select (0068) hides colleagues from a karyawan, so names for the
-- chat UI come from the security-definer read RPCs below, which expose only
-- nama / jabatan / cabang of people you may chat with.

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'hr')),
  employee_a uuid not null references public.employees(id) on delete cascade,
  employee_b uuid references public.employees(id) on delete cascade,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  constraint conversations_shape check (
    (kind = 'direct' and employee_b is not null and employee_a < employee_b)
    or (kind = 'hr' and employee_b is null)
  )
);
create unique index conversations_direct_pair on public.conversations (employee_a, employee_b) where kind = 'direct';
create unique index conversations_hr_one on public.conversations (employee_a) where kind = 'hr';
create index conversations_employee_b_idx on public.conversations (employee_b);
create index conversations_last_idx on public.conversations (last_message_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.employees(id) on delete cascade,
  sent_as_hr boolean not null default false,
  -- \S: at least one non-whitespace char (btrim alone keeps newlines/tabs).
  body text not null check (body ~ '\S' and char_length(body) <= 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index messages_conversation_created_idx on public.messages (conversation_id, created_at desc);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, employee_id)
);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
create or replace function public.can_access_conversation(p_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from conversations c
    where c.id = p_id
      and (
        (c.kind = 'direct' and auth.uid() in (c.employee_a, c.employee_b))
        or (c.kind = 'hr' and (auth.uid() = c.employee_a or is_hr_admin_role()))
      )
  );
$$;

-- Access + nobody in the thread has left: a nonaktif participant makes it read-only.
create or replace function public.can_post_to_conversation(p_id uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select can_access_conversation(p_id) and not exists (
    select 1 from conversations c
    join employees e on e.id in (c.employee_a, c.employee_b)
    where c.id = p_id and e.status <> 'aktif'
  );
$$;

revoke execute on function public.can_access_conversation(uuid) from public, anon;
revoke execute on function public.can_post_to_conversation(uuid) from public, anon;
grant execute on function public.can_access_conversation(uuid) to authenticated, service_role;
grant execute on function public.can_post_to_conversation(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Policies. Conversations are created only through the RPCs; messages are
-- insert-only (no update / delete policy at all).
-- ---------------------------------------------------------------------------
create policy conversations_select on public.conversations for select
  using (can_access_conversation(id));

create policy messages_select on public.messages for select
  using (can_access_conversation(conversation_id));
create policy messages_insert on public.messages for insert
  with check (sender_id = auth.uid() and can_post_to_conversation(conversation_id));

create policy conversation_reads_select on public.conversation_reads for select
  using (employee_id = auth.uid());
create policy conversation_reads_insert on public.conversation_reads for insert
  with check (employee_id = auth.uid() and can_access_conversation(conversation_id));
create policy conversation_reads_update on public.conversation_reads for update
  using (employee_id = auth.uid()) with check (employee_id = auth.uid() and can_access_conversation(conversation_id));

-- ---------------------------------------------------------------------------
-- Triggers: id, created_at and sent_as_hr are set here, never trusted from the
-- client (a forged created_at would pin a thread / break pollers' cursors);
-- last_message_at follows inserts.
-- ---------------------------------------------------------------------------
create or replace function public.messages_set_sent_as_hr()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select (c.kind = 'hr' and new.sender_id <> c.employee_a)
    into new.sent_as_hr
    from conversations c where c.id = new.conversation_id;
  new.sent_as_hr := coalesce(new.sent_as_hr, false);
  new.body := btrim(new.body, E' \t\r\n');
  new.id := gen_random_uuid();
  new.created_at := clock_timestamp();
  return new;
end;
$$;
create trigger messages_set_sent_as_hr before insert on public.messages
  for each row execute function public.messages_set_sent_as_hr();

create or replace function public.messages_bump_conversation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update conversations set last_message_at = new.created_at
   where id = new.conversation_id and (last_message_at is null or last_message_at < new.created_at);
  return null;
end;
$$;
create trigger messages_bump_conversation after insert on public.messages
  for each row execute function public.messages_bump_conversation();

-- ---------------------------------------------------------------------------
-- RPCs: start a thread
-- ---------------------------------------------------------------------------
create or replace function public.get_or_create_direct_conversation(p_other uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if p_other is null or p_other = v_me then raise exception 'invalid recipient'; end if;
  if not exists (select 1 from employees where id = p_other and status = 'aktif') then
    raise exception 'recipient not active';
  end if;
  insert into conversations (kind, employee_a, employee_b)
  values ('direct', least(v_me, p_other), greatest(v_me, p_other))
  on conflict (employee_a, employee_b) where kind = 'direct' do nothing;
  select id into v_id from conversations
   where kind = 'direct' and employee_a = least(v_me, p_other) and employee_b = greatest(v_me, p_other);
  return v_id;
end;
$$;

create or replace function public.get_or_create_hr_conversation(p_employee uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_target uuid := coalesce(p_employee, auth.uid());
  v_id uuid;
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if v_target <> v_me and not is_hr_admin_role() then raise exception 'not allowed'; end if;
  if not exists (select 1 from employees where id = v_target and status = 'aktif') then
    raise exception 'employee not active';
  end if;
  insert into conversations (kind, employee_a) values ('hr', v_target)
  on conflict (employee_a) where kind = 'hr' do nothing;
  select id into v_id from conversations where kind = 'hr' and employee_a = v_target;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs: read (names come from here because employees_select hides colleagues)
-- ---------------------------------------------------------------------------
-- counterpart_* is the person shown as the thread's title: the other side of a
-- direct thread; for an hr thread, the employee when HR is looking, and null
-- (the UI shows "Tim HR") when the employee is looking.
create or replace function public.chat_conversations()
returns table (
  id uuid, kind text, counterpart_id uuid, counterpart_nama text, counterpart_jabatan text,
  read_only boolean, last_message_at timestamptz, last_body text, unread integer
) language sql security definer set search_path = public stable as $$
  with mine as (
    select c.*,
      case
        when c.kind = 'direct' then case when c.employee_a = auth.uid() then c.employee_b else c.employee_a end
        when c.employee_a = auth.uid() then null
        else c.employee_a
      end as cp
    from conversations c
    where can_access_conversation(c.id)
  )
  select m.id, m.kind, m.cp, e.nama, e.jabatan,
    not can_post_to_conversation(m.id),
    m.last_message_at,
    (select left(x.body, 120) from messages x where x.conversation_id = m.id order by x.created_at desc limit 1),
    (select count(*)::int from messages x
      where x.conversation_id = m.id and x.sender_id <> auth.uid()
        and x.created_at > coalesce(
          (select r.last_read_at from conversation_reads r where r.conversation_id = m.id and r.employee_id = auth.uid()),
          '-infinity'::timestamptz))
  from mine m
  left join employees e on e.id = m.cp
  order by m.last_message_at desc nulls last;
$$;

create or replace function public.chat_messages(
  p_conversation uuid, p_after timestamptz default null, p_before timestamptz default null, p_limit integer default 50
) returns table (
  id uuid, conversation_id uuid, sender_id uuid, sender_nama text, sent_as_hr boolean, body text, created_at timestamptz
) language sql security definer set search_path = public stable as $$
  -- With p_after (polling): the OLDEST 500 newer than the cursor, so a long
  -- gap is filled from its start and the client pages forward. Otherwise: the
  -- newest p_limit (before p_before), returned oldest-first.
  select * from (
    select m.id, m.conversation_id, m.sender_id, e.nama, m.sent_as_hr, m.body, m.created_at
    from messages m join employees e on e.id = m.sender_id
    where m.conversation_id = p_conversation
      and can_access_conversation(p_conversation)
      and (p_after is null or m.created_at > p_after)
      and (p_before is null or m.created_at < p_before)
    order by case when p_after is null then m.created_at end desc,
             case when p_after is not null then m.created_at end asc
    limit case when p_after is null then least(greatest(coalesce(p_limit, 50), 1), 200) else 500 end
  ) t order by t.created_at asc;
$$;

-- Active colleagues you can start a chat with (never yourself).
create or replace function public.chat_directory(p_q text default '')
returns table (id uuid, nama text, jabatan text, cabang text)
language sql security definer set search_path = public stable as $$
  select e.id, e.nama, e.jabatan, b.nama
  from employees e join branches b on b.id = e.branch_id
  where auth.uid() is not null and e.status = 'aktif' and e.id <> auth.uid()
    and e.nama ilike '%' || replace(replace(coalesce(p_q, ''), '%', '\%'), '_', '\_') || '%'
  order by e.nama
  limit 20;
$$;

create or replace function public.chat_mark_read(p_conversation uuid)
returns void language sql security definer set search_path = public as $$
  insert into conversation_reads (conversation_id, employee_id, last_read_at)
  select p_conversation, auth.uid(), now()
  where auth.uid() is not null and can_access_conversation(p_conversation)
  on conflict (conversation_id, employee_id) do update set last_read_at = excluded.last_read_at;
$$;

create or replace function public.chat_unread_total()
returns integer language sql security definer set search_path = public stable as $$
  select coalesce(sum(unread), 0)::int from chat_conversations();
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'get_or_create_direct_conversation(uuid)',
    'get_or_create_hr_conversation(uuid)',
    'chat_conversations()',
    'chat_messages(uuid, timestamptz, timestamptz, integer)',
    'chat_directory(text)',
    'chat_mark_read(uuid)',
    'chat_unread_total()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

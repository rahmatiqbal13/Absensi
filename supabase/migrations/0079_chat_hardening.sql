-- Chat hardening for databases that already ran the first version of 0078.
-- (0078 in the repo now contains these fixes too; this file is idempotent, so
-- running it after either version is safe.)
--   1. id / created_at are stamped by the trigger, never taken from the client:
--      a forged created_at pinned a thread to the top, kept it unread forever
--      and pushed pollers' cursors past real messages.
--   2. A body must contain a non-whitespace character: btrim() alone kept
--      newline/tab-only messages.
--   3. chat_messages with p_after returns the OLDEST 500 newer than the cursor,
--      so a long gap is filled from its start and the client pages forward.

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

alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages
  add constraint messages_body_check check (body ~ '\S' and char_length(body) <= 2000);

create or replace function public.chat_messages(
  p_conversation uuid, p_after timestamptz default null, p_before timestamptz default null, p_limit integer default 50
) returns table (
  id uuid, conversation_id uuid, sender_id uuid, sender_nama text, sent_as_hr boolean, body text, created_at timestamptz
) language sql security definer set search_path = public stable as $$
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

-- create or replace keeps existing grants; restated for clarity.
revoke execute on function public.chat_messages(uuid, timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.chat_messages(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;

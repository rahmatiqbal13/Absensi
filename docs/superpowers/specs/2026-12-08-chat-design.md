# Chat (Pesan) — Design

Date: 2026-12-08

## Intent

Employees need a way to talk to each other and to HR inside TapAbsen, instead of
side channels. Two conversation kinds:

1. **Direct** — any employee ↔ any other active employee (1-on-1).
2. **Tim HR** — one shared thread per employee with the HR team. The employee
   writes to "Tim HR"; every `hr_admin` / `super_admin` sees and can answer it.
   HR can also open this thread toward any employee.

## Goals

- One page, `/pesan`, in the shared `(account)` route group, used by all roles.
- Conversation list (latest first, unread badge) + message thread + composer.
- New messages appear within ~10 s while the page is open (polling).
- Web push to the recipient(s) for each new message, reusing `sendPush`.
- Unread count visible in the app navigation.

## Non-goals (this round)

- Group chats beyond the Tim HR thread.
- Attachments, images, voice, reactions, edit/delete of messages.
- Typing indicators, read receipts shown to the sender.
- Supabase Realtime (explicitly chose polling).

## Anti-goals

- HR/super admin able to read employee↔employee direct chats. Direct threads are
  private to their two participants, enforced by RLS, not just hidden in UI.
- Chat messages flooding the existing `notifications` inbox.

## Constraints

- Roles: `karyawan`, `atasan`, `hr_admin`, `super_admin`. `is_admin_role()`
  includes `atasan` — **do not use it** for chat. Use `is_hr_admin_role()`
  (hr_admin, super_admin) for Tim HR access. `atasan` is a normal participant.
- Only `employees.status = 'aktif'` can be chosen as a new direct recipient.
  Existing threads with a now-inactive employee stay readable but read-only.
- Icons: `lucide-react`, no emoji. Next.js 16 — check `node_modules/next/dist/docs/`
  before writing route/server-action code.
- Integration tests hit production Supabase; don't run `test:integration`
  without asking.

## Approaches considered

- **A. Supabase Realtime + push** — instant delivery, but needs Realtime enabled
  and careful RLS on the subscription.
- **B. Polling + push (chosen by user)** — client re-fetches every ~10 s while
  the tab is visible. Simpler, no Realtime config; few-second delay and more
  queries.
- Push-only without live refresh — dropped; too clunky for back-and-forth.

## Data model (new migration `0078_chat.sql`)

```
conversations
  id uuid pk
  kind text check (kind in ('direct','hr'))
  employee_a uuid → employees   -- direct: lower uuid; hr: the employee
  employee_b uuid → employees   -- direct: higher uuid; hr: null
  last_message_at timestamptz
  created_at timestamptz
  unique (kind, employee_a, employee_b)   -- one direct thread per pair
  unique index on (employee_a) where kind = 'hr'  -- one HR thread per employee

messages
  id uuid pk
  conversation_id uuid → conversations on delete cascade
  sender_id uuid → employees
  sent_as_hr boolean   -- true when an HR member writes in an hr thread
  body text check (length(btrim(body)) between 1 and 2000)
  created_at timestamptz
  index (conversation_id, created_at desc)

conversation_reads
  conversation_id, employee_id  pk
  last_read_at timestamptz
```

For hr threads, `conversation_reads` rows for HR members are per HR person
(each HR admin has their own unread state). Simple and sufficient.

### RLS

- `can_access_conversation(c)` (security definer):
  - direct: `auth.uid() in (employee_a, employee_b)`
  - hr: `auth.uid() = employee_a or is_hr_admin_role()`
- conversations: select via the function; insert only through an RPC.
- messages: select if can access the conversation; insert only if can access,
  `sender_id = auth.uid()`, and the thread isn't read-only (other party nonaktif).
  `sent_as_hr` is forced by a trigger: true iff kind = 'hr' and sender ≠ employee_a.
- No update/delete for messages.
- conversation_reads: own rows only.
- Trigger on messages insert bumps `conversations.last_message_at`.

### RPCs

- `get_or_create_direct_conversation(p_other uuid)` — rejects self, inactive.
- `get_or_create_hr_conversation(p_employee uuid default auth.uid())` —
  employee may only pass self; HR may pass any active employee.

## Server side (`src/lib/chat/`)

- `listConversations()` — threads with other party's name/photo (or "Tim HR"
  for the employee side; employee name for HR side), last message preview,
  unread count.
- `listMessages(conversationId, { after? })` — `after` lets polling fetch only
  new rows.
- Server actions: `sendMessage`, `startDirect(otherId)`, `startHr(employeeId?)`,
  `markRead(conversationId)`.
- `sendMessage` after insert → `sendPush` (service client) to recipients:
  direct → the other person; hr thread from employee → all active HR members;
  from HR → the employee. Push `tag: chat:<conversationId>` so a phone collapses
  bursts. Push failure never fails the send. **No row in `notifications`.**

## UI

`/pesan` — two-pane on desktop, list → thread on mobile (`/pesan/[id]`).

```
┌ Pesan ─────────────[+ Baru]┐┌ Tim HR ─────────────────────┐
│ ● Tim HR          09.12   2││            Slip bulan ini?  │
│   Budi Santoso    kemarin   ││ Tim HR · Rina               │
│   Sari (nonaktif) 2 Des     ││ Sudah dikirim ulang ya.     │
└────────────────────────────┘│ [ tulis pesan…       ] [▶] │
                              └─────────────────────────────┘
```

- Employee view: "Tim HR" is pinned at the top of the list (created lazily on
  first send).
- HR view: a filter/tab "Kotak masuk HR" (all hr threads) vs "Pribadi" (their
  own direct chats). "+ Baru" lets HR pick any employee and choose "sebagai Tim
  HR" or "pribadi".
- "+ Baru" for employees: searchable list of active employees (name, jabatan,
  cabang).
- HR messages render as "Tim HR · <nama>".
- Polling: every 10 s while `document.visibilityState === 'visible'`, fetch the
  open thread's new messages and the list; pause when hidden; refetch on focus.
- Nav: "Pesan" entry (lucide `MessageCircle`) with unread badge, in both admin
  and employee layouts; badge refreshed by the same polling (60 s when not on
  `/pesan`).

## Left to the builder

- Exact component split, styling consistent with existing pages
  (`pengumuman` is a good reference).
- Pagination size for older messages (suggest 50, "muat lebih lama").
- Unit tests for `src/lib/chat` and RLS behaviour in the integration suite
  (written, not run without permission).

"use server";

import { createServerSupabaseClient, createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { sendPush } from "@/lib/notifications/push";
import {
  pushRecipients,
  senderLabel,
  sortConversations,
  validateBody,
  type ChatMessage,
  type ConversationKind,
  type ConversationSummary,
} from "./chat";
import { toMessage, toSummary, type ConversationRow, type MessageRow } from "./queries";

type Fail = { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isHr = (role: string) => role === "hr_admin" || role === "super_admin";

async function session() {
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  return { db, me };
}

export async function listConversations(): Promise<
  { ok: true; items: ConversationSummary[]; viewerIsHr: boolean } | Fail
> {
  const { db, me } = await session();
  if (!me) return { ok: false, error: "Sesi berakhir. Silakan masuk lagi." };
  const { data, error } = await db.rpc("chat_conversations");
  if (error) {
    console.error("listConversations failed", error);
    return { ok: false, error: "Gagal memuat percakapan." };
  }
  const viewerIsHr = isHr(me.role);
  return { ok: true, viewerIsHr, items: sortConversations(((data ?? []) as ConversationRow[]).map(toSummary), viewerIsHr) };
}

export async function listMessages(
  conversationId: string,
  opts: { after?: string; before?: string } = {},
): Promise<{ ok: true; items: ChatMessage[] } | Fail> {
  if (!UUID_RE.test(conversationId)) return { ok: false, error: "Percakapan tidak ditemukan." };
  const { db, me } = await session();
  if (!me) return { ok: false, error: "Sesi berakhir. Silakan masuk lagi." };
  const { data, error } = await db.rpc("chat_messages", {
    p_conversation: conversationId,
    p_after: opts.after ?? null,
    p_before: opts.before ?? null,
    p_limit: 50,
  });
  if (error) {
    console.error("listMessages failed", error);
    return { ok: false, error: "Gagal memuat pesan." };
  }
  return { ok: true, items: ((data ?? []) as MessageRow[]).map(toMessage) };
}

export async function sendMessage(conversationId: string, body: string): Promise<{ ok: true; message: ChatMessage } | Fail> {
  const parsed = validateBody(body);
  if (!parsed.ok) return parsed;
  if (!UUID_RE.test(conversationId)) return { ok: false, error: "Percakapan tidak ditemukan." };
  const { db, me } = await session();
  if (!me) return { ok: false, error: "Sesi berakhir. Silakan masuk lagi." };

  // RLS (0078 messages_insert) decides access and read-only; sent_as_hr is set by trigger.
  const { data, error } = await db
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: me.id, body: parsed.value })
    .select("id, conversation_id, sender_id, sent_as_hr, body, created_at")
    .single();
  if (error || !data) {
    console.error("sendMessage failed", error);
    return { ok: false, error: "Pesan tidak terkirim. Percakapan ini mungkin sudah ditutup." };
  }
  const message = toMessage({ ...(data as Omit<MessageRow, "sender_nama">), sender_nama: me.nama });

  await notify(message).catch((e) => console.error("sendMessage: push failed", e));
  return { ok: true, message };
}

async function notify(m: ChatMessage) {
  const service = createServiceRoleSupabaseClient();
  const { data: conv } = await service
    .from("conversations")
    .select("kind, employee_a, employee_b")
    .eq("id", m.conversationId)
    .single();
  if (!conv) return;
  let hrIds: string[] = [];
  if (conv.kind === "hr") {
    const { data: hr } = await service
      .from("employees")
      .select("id")
      .in("role", ["hr_admin", "super_admin"])
      .eq("status", "aktif");
    hrIds = (hr ?? []).map((r) => r.id as string);
  }
  const ids = pushRecipients({
    kind: conv.kind as ConversationKind,
    employeeA: conv.employee_a as string,
    employeeB: (conv.employee_b as string | null) ?? null,
    senderId: m.senderId,
    hrIds,
  });
  // The employee sees an HR reply as "Tim HR · nama"; HR sees the employee's name.
  const title = senderLabel(m);
  const body = m.body.length > 120 ? `${m.body.slice(0, 119)}…` : m.body;
  await sendPush(
    service,
    ids.map((employeeId) => ({ employeeId, title, body, link: `/pesan/${m.conversationId}`, tag: `chat:${m.conversationId}` })),
  );
}

export async function startDirect(otherId: string): Promise<{ ok: true; id: string } | Fail> {
  if (!UUID_RE.test(otherId)) return { ok: false, error: "Karyawan tidak ditemukan." };
  const { db, me } = await session();
  if (!me) return { ok: false, error: "Sesi berakhir. Silakan masuk lagi." };
  const { data, error } = await db.rpc("get_or_create_direct_conversation", { p_other: otherId });
  if (error || !data) return { ok: false, error: "Tidak bisa memulai percakapan dengan karyawan ini." };
  return { ok: true, id: data as string };
}

export async function startHr(employeeId?: string): Promise<{ ok: true; id: string } | Fail> {
  if (employeeId !== undefined && !UUID_RE.test(employeeId)) return { ok: false, error: "Karyawan tidak ditemukan." };
  const { db, me } = await session();
  if (!me) return { ok: false, error: "Sesi berakhir. Silakan masuk lagi." };
  const { data, error } = await db.rpc("get_or_create_hr_conversation", employeeId ? { p_employee: employeeId } : {});
  if (error || !data) return { ok: false, error: "Tidak bisa membuka percakapan Tim HR." };
  return { ok: true, id: data as string };
}

export async function markRead(conversationId: string): Promise<void> {
  if (!UUID_RE.test(conversationId)) return;
  const { db } = await session();
  const { error } = await db.rpc("chat_mark_read", { p_conversation: conversationId });
  if (error) console.error("markRead failed", error);
}

export async function unreadTotal(): Promise<number> {
  const db = await createServerSupabaseClient();
  const { data, error } = await db.rpc("chat_unread_total");
  if (error) return 0;
  return (data as number | null) ?? 0;
}

export async function searchEmployees(q: string): Promise<{ id: string; nama: string; jabatan: string; cabang: string }[]> {
  const db = await createServerSupabaseClient();
  const { data, error } = await db.rpc("chat_directory", { p_q: String(q ?? "").slice(0, 80) });
  if (error) {
    console.error("searchEmployees failed", error);
    return [];
  }
  return (data ?? []) as { id: string; nama: string; jabatan: string; cabang: string }[];
}

export type ConversationKind = "direct" | "hr";

export type ChatMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  sentAsHr: boolean;
  body: string;
  createdAt: string;
};

export type ConversationSummary = {
  id: string;
  kind: ConversationKind;
  title: string;
  subtitle: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unread: number;
  readOnly: boolean;
};

export const MAX_BODY = 2000;

export function validateBody(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return { ok: false, error: "Pesan tidak boleh kosong." };
  if (value.length > MAX_BODY) return { ok: false, error: "Pesan maksimal 2.000 karakter." };
  return { ok: true, value };
}

export function senderLabel(m: Pick<ChatMessage, "sentAsHr" | "senderName">): string {
  return m.sentAsHr ? `Tim HR · ${m.senderName}` : m.senderName;
}

/** Who gets a push for a new message in a thread. */
export function pushRecipients(args: {
  kind: ConversationKind;
  employeeA: string;
  employeeB: string | null;
  senderId: string;
  hrIds: readonly string[];
}): string[] {
  const { kind, employeeA, employeeB, senderId, hrIds } = args;
  if (kind === "direct") return [employeeA, employeeB].filter((id): id is string => !!id && id !== senderId);
  if (senderId === employeeA) return hrIds.filter((id) => id !== senderId);
  return [employeeA];
}

export function mergeMessages(current: readonly ChatMessage[], incoming: readonly ChatMessage[]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of [...current, ...incoming]) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/**
 * The polling cursor: the newest createdAt the SERVER has returned. Own sends
 * never move it — otherwise a colleague's message stamped just before ours
 * would fall behind the cursor and never be fetched.
 */
export function advanceCursor(cursor: string | undefined, fromServer: readonly ChatMessage[]): string | undefined {
  let best = cursor;
  for (const m of fromServer) if (!best || Date.parse(m.createdAt) > Date.parse(best)) best = m.createdAt;
  return best;
}

export const POLL_OVERLAP_MS = 30_000;

/** Re-reads a 30 s overlap: created_at is stamped at insert, not commit, so rows can land out of order. */
export function pollAfter(cursor: string | undefined): string | undefined {
  return cursor ? new Date(Date.parse(cursor) - POLL_OVERLAP_MS).toISOString() : undefined;
}

export function sortConversations(list: readonly ConversationSummary[], viewerIsHr: boolean): ConversationSummary[] {
  const time = (c: ConversationSummary) => (c.lastMessageAt ? Date.parse(c.lastMessageAt) : -Infinity);
  return [...list].sort((a, b) => {
    if (!viewerIsHr && a.kind !== b.kind) return a.kind === "hr" ? -1 : 1;
    return time(b) - time(a);
  });
}

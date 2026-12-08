import type { ChatMessage, ConversationKind, ConversationSummary } from "./chat";

/** A row of the `chat_conversations()` RPC (0078). */
export type ConversationRow = {
  id: string;
  kind: ConversationKind;
  counterpart_id: string | null;
  counterpart_nama: string | null;
  counterpart_jabatan: string | null;
  read_only: boolean;
  last_message_at: string | null;
  last_body: string | null;
  unread: number;
};

/** A row of the `chat_messages()` RPC (0078). */
export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_nama: string;
  sent_as_hr: boolean;
  body: string;
  created_at: string;
};

// The RPC already resolved who the thread is "with" from the viewer's side:
// a null counterpart is the employee looking at their own Tim HR thread.
export function toSummary(r: ConversationRow): ConversationSummary {
  const ownHr = r.kind === "hr" && !r.counterpart_id;
  return {
    id: r.id,
    kind: r.kind,
    title: ownHr ? "Tim HR" : (r.counterpart_nama ?? "Karyawan"),
    subtitle: ownHr ? "Pertanyaan ke bagian HR" : r.counterpart_jabatan,
    lastMessage: r.last_body,
    lastMessageAt: r.last_message_at,
    unread: r.unread,
    readOnly: r.read_only,
  };
}

export function toMessage(r: MessageRow): ChatMessage {
  return {
    id: r.id,
    conversationId: r.conversation_id,
    senderId: r.sender_id,
    senderName: r.sender_nama,
    sentAsHr: r.sent_as_hr,
    body: r.body,
    createdAt: r.created_at,
  };
}

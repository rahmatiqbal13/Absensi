import { describe, it, expect } from "vitest";
import { toMessage, toSummary, type ConversationRow, type MessageRow } from "./queries";

const row = (over: Partial<ConversationRow>): ConversationRow => ({
  id: "c1", kind: "direct", counterpart_id: "b", counterpart_nama: "Budi", counterpart_jabatan: "Staff",
  read_only: false, last_message_at: "2026-12-08T01:00:00Z", last_body: "halo", unread: 2, ...over,
});

describe("toSummary", () => {
  it("titles a direct thread with the other person", () => {
    expect(toSummary(row({}))).toEqual({
      id: "c1", kind: "direct", title: "Budi", subtitle: "Staff",
      lastMessage: "halo", lastMessageAt: "2026-12-08T01:00:00Z", unread: 2, readOnly: false,
    });
  });
  it("titles the employee's own HR thread as Tim HR", () => {
    const s = toSummary(row({ kind: "hr", counterpart_id: null, counterpart_nama: null, counterpart_jabatan: null }));
    expect(s.title).toBe("Tim HR");
    expect(s.subtitle).toBe("Pertanyaan ke bagian HR");
  });
  it("titles an HR thread with the employee's name when HR is looking", () => {
    expect(toSummary(row({ kind: "hr", counterpart_nama: "Sari" })).title).toBe("Sari");
  });
  it("passes read-only and unread through", () => {
    const s = toSummary(row({ read_only: true, unread: 0, last_message_at: null, last_body: null }));
    expect(s).toMatchObject({ readOnly: true, unread: 0, lastMessage: null, lastMessageAt: null });
  });
});

describe("toMessage", () => {
  it("maps rpc columns to ChatMessage", () => {
    const r: MessageRow = {
      id: "m1", conversation_id: "c1", sender_id: "a", sender_nama: "Rina",
      sent_as_hr: true, body: "ok", created_at: "2026-12-08T01:00:00Z",
    };
    expect(toMessage(r)).toEqual({
      id: "m1", conversationId: "c1", senderId: "a", senderName: "Rina",
      sentAsHr: true, body: "ok", createdAt: "2026-12-08T01:00:00Z",
    });
  });
});

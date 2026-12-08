import { describe, it, expect } from "vitest";
import {
  advanceCursor,
  mergeMessages,
  pollAfter,
  pushRecipients,
  senderLabel,
  sortConversations,
  validateBody,
  type ChatMessage,
  type ConversationSummary,
} from "./chat";

describe("validateBody", () => {
  it("trims and accepts up to 2000 characters", () => {
    expect(validateBody("  halo  ")).toEqual({ ok: true, value: "halo" });
    expect(validateBody("x".repeat(2000)).ok).toBe(true);
  });
  it("rejects blank and over-long messages", () => {
    expect(validateBody("   ")).toEqual({ ok: false, error: "Pesan tidak boleh kosong." });
    expect(validateBody(undefined)).toEqual({ ok: false, error: "Pesan tidak boleh kosong." });
    expect(validateBody("x".repeat(2001))).toEqual({ ok: false, error: "Pesan maksimal 2.000 karakter." });
  });
});

describe("senderLabel", () => {
  it("labels HR replies as Tim HR with the person's name", () => {
    expect(senderLabel({ sentAsHr: true, senderName: "Rina" })).toBe("Tim HR · Rina");
    expect(senderLabel({ sentAsHr: false, senderName: "Budi" })).toBe("Budi");
  });
});

describe("pushRecipients", () => {
  it("sends a direct message to the other person only", () => {
    expect(pushRecipients({ kind: "direct", employeeA: "a", employeeB: "b", senderId: "a", hrIds: ["h1"] })).toEqual(["b"]);
    expect(pushRecipients({ kind: "direct", employeeA: "a", employeeB: "b", senderId: "b", hrIds: [] })).toEqual(["a"]);
  });
  it("sends an employee's Tim HR message to every HR member", () => {
    expect(pushRecipients({ kind: "hr", employeeA: "a", employeeB: null, senderId: "a", hrIds: ["h1", "h2"] })).toEqual(["h1", "h2"]);
  });
  it("sends an HR reply to the employee only", () => {
    expect(pushRecipients({ kind: "hr", employeeA: "a", employeeB: null, senderId: "h1", hrIds: ["h1", "h2"] })).toEqual(["a"]);
  });
});

const msg = (id: string, createdAt: string): ChatMessage => ({
  id, conversationId: "c", senderId: "a", senderName: "A", sentAsHr: false, body: id, createdAt,
});

describe("mergeMessages", () => {
  it("dedupes by id and orders oldest first", () => {
    const current = [msg("1", "2026-12-08T01:00:00Z"), msg("2", "2026-12-08T02:00:00Z")];
    const incoming = [msg("3", "2026-12-08T03:00:00Z"), msg("2", "2026-12-08T02:00:00Z"), msg("0", "2026-12-08T00:00:00Z")];
    expect(mergeMessages(current, incoming).map((m) => m.id)).toEqual(["0", "1", "2", "3"]);
  });
});

describe("advanceCursor", () => {
  it("moves only forward, to the newest message the server returned", () => {
    expect(advanceCursor(undefined, [])).toBeUndefined();
    expect(advanceCursor(undefined, [msg("1", "2026-12-08T01:00:00Z"), msg("2", "2026-12-08T02:00:00Z")])).toBe("2026-12-08T02:00:00Z");
    expect(advanceCursor("2026-12-08T03:00:00Z", [msg("1", "2026-12-08T01:00:00Z")])).toBe("2026-12-08T03:00:00Z");
  });
});

describe("pollAfter", () => {
  it("asks from 30 s before the cursor so late commits are not skipped", () => {
    expect(pollAfter("2026-12-08T01:00:30.000Z")).toBe("2026-12-08T01:00:00.000Z");
    expect(pollAfter(undefined)).toBeUndefined();
  });
});

const conv = (id: string, kind: "direct" | "hr", lastMessageAt: string | null): ConversationSummary => ({
  id, kind, title: id, subtitle: null, lastMessage: null, lastMessageAt, unread: 0, readOnly: false,
});

describe("sortConversations", () => {
  const list = [
    conv("old", "direct", "2026-12-01T00:00:00Z"),
    conv("none", "direct", null),
    conv("hr", "hr", "2026-11-01T00:00:00Z"),
    conv("new", "direct", "2026-12-08T00:00:00Z"),
  ];
  it("pins Tim HR first for an employee, then newest first with empty threads last", () => {
    expect(sortConversations(list, false).map((c) => c.id)).toEqual(["hr", "new", "old", "none"]);
  });
  it("orders purely by newest for HR", () => {
    expect(sortConversations(list, true).map((c) => c.id)).toEqual(["new", "old", "hr", "none"]);
  });
});

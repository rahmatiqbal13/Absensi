// @vitest-environment node
// Chat (0078): direct threads are private to their two participants — HR
// included — and the Tim HR thread is shared by the employee and every
// hr_admin / super_admin (never atasan).
import { describe, it, expect, beforeAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServiceRoleSupabaseClient } from "../../src/lib/supabase/server";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const password = "TestPassword123!";
const suffix = Date.now();

async function signInAs(email: string) {
  const client = createClient(SUPABASE_URL, ANON_KEY);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`signInAs(${email}) failed: ${error?.message}`);
  return client;
}

describe("chat RLS (0078)", () => {
  const ids: Record<string, string> = {};
  const c: Record<string, SupabaseClient> = {};
  let directAB: string;

  beforeAll(async () => {
    const db = createServiceRoleSupabaseClient();
    const { data: b } = await db.from("branches")
      .insert({ nama: `Cabang Chat ${suffix}`, lat: -6.2, long: 106.8 }).select().single();
    const users = [
      ["a", "karyawan", "aktif"], ["b", "karyawan", "aktif"], ["c", "karyawan", "aktif"],
      ["hr", "hr_admin", "aktif"], ["atasan", "atasan", "aktif"], ["off", "karyawan", "nonaktif"],
    ] as const;
    for (const [key, role, status] of users) {
      const email = `${key}.chat.${suffix}@test.local`;
      const { data: u } = await db.auth.admin.createUser({ email, password, email_confirm: true });
      ids[key] = u!.user!.id;
      await db.from("employees").insert({
        id: ids[key], nama: key, email, branch_id: b!.id, status,
        jabatan: "Staff", status_kontrak: "tetap", tanggal_mulai_kerja: "2026-01-01", role,
      });
      if (status === "aktif") c[key] = await signInAs(email);
    }
  });

  it("gives both sides of a pair the same direct thread", async () => {
    const one = await c.a.rpc("get_or_create_direct_conversation", { p_other: ids.b });
    const two = await c.b.rpc("get_or_create_direct_conversation", { p_other: ids.a });
    expect(one.error).toBeNull();
    expect(two.data).toBe(one.data);
    directAB = one.data as string;
  });

  it("refuses a direct thread with yourself or an inactive employee", async () => {
    expect((await c.a.rpc("get_or_create_direct_conversation", { p_other: ids.a })).error).not.toBeNull();
    expect((await c.a.rpc("get_or_create_direct_conversation", { p_other: ids.off })).error).not.toBeNull();
  });

  it("keeps a direct thread private from outsiders and HR", async () => {
    const sent = await c.a.from("messages").insert({ conversation_id: directAB, sender_id: ids.a, body: "rahasia" });
    expect(sent.error).toBeNull();
    for (const who of ["c", "hr"]) {
      const msgs = await c[who].from("messages").select("id").eq("conversation_id", directAB);
      expect(msgs.data).toEqual([]);
      const conv = await c[who].from("conversations").select("id").eq("id", directAB);
      expect(conv.data).toEqual([]);
    }
    const forged = await c.c.from("messages").insert({ conversation_id: directAB, sender_id: ids.c, body: "nyusup" });
    expect(forged.error).not.toBeNull();
  });

  it("lets only the employee or HR open the Tim HR thread, never atasan", async () => {
    const own = await c.a.rpc("get_or_create_hr_conversation");
    expect(own.error).toBeNull();
    expect((await c.a.rpc("get_or_create_hr_conversation", { p_employee: ids.b })).error).not.toBeNull();
    const byHr = await c.hr.rpc("get_or_create_hr_conversation", { p_employee: ids.a });
    expect(byHr.data).toBe(own.data);
    expect((await c.atasan.rpc("get_or_create_hr_conversation", { p_employee: ids.b })).error).not.toBeNull();
  });

  it("marks HR replies as sent_as_hr and ignores a forged flag in direct threads", async () => {
    const hrThread = (await c.a.rpc("get_or_create_hr_conversation")).data as string;
    const reply = await c.hr.from("messages")
      .insert({ conversation_id: hrThread, sender_id: ids.hr, body: "Sudah dicek" }).select("sent_as_hr").single();
    expect(reply.data?.sent_as_hr).toBe(true);
    const forged = await c.a.from("messages")
      .insert({ conversation_id: directAB, sender_id: ids.a, body: "x", sent_as_hr: true }).select("sent_as_hr").single();
    expect(forged.data?.sent_as_hr).toBe(false);
  });

  it("rejects blank bodies and someone else's sender_id, and never edits or deletes", async () => {
    expect((await c.a.from("messages").insert({ conversation_id: directAB, sender_id: ids.a, body: "   " })).error).not.toBeNull();
    expect((await c.a.from("messages").insert({ conversation_id: directAB, sender_id: ids.a, body: "\n\n\t" })).error).not.toBeNull();
    expect((await c.a.from("messages").insert({ conversation_id: directAB, sender_id: ids.a, body: "x".repeat(2001) })).error).not.toBeNull();
    expect((await c.a.from("messages").insert({ conversation_id: directAB, sender_id: ids.b, body: "x" })).error).not.toBeNull();
    const upd = await c.a.from("messages").update({ body: "ubah" }).eq("conversation_id", directAB).select("id");
    expect(upd.data ?? []).toEqual([]);
    const del = await c.a.from("messages").delete().eq("conversation_id", directAB).select("id");
    expect(del.data ?? []).toEqual([]);
  });

  it("bumps last_message_at to the newest message", async () => {
    const m = await c.b.from("messages")
      .insert({ conversation_id: directAB, sender_id: ids.b, body: "terbaru" }).select("created_at").single();
    const conv = await c.b.from("conversations").select("last_message_at").eq("id", directAB).single();
    expect(new Date(conv.data!.last_message_at).getTime()).toBe(new Date(m.data!.created_at).getTime());
  });

  it("ignores a client-supplied created_at", async () => {
    const m = await c.a.from("messages")
      .insert({ conversation_id: directAB, sender_id: ids.a, body: "masa depan", created_at: "2100-01-01T00:00:00Z" })
      .select("created_at").single();
    expect(new Date(m.data!.created_at).getFullYear()).toBeLessThan(2100);
  });

  it("keeps a thread readable but read-only once the other party is nonaktif", async () => {
    const db = createServiceRoleSupabaseClient();
    await db.from("employees").update({ status: "nonaktif" }).eq("id", ids.b);
    const read = await c.a.from("messages").select("id").eq("conversation_id", directAB);
    expect((read.data ?? []).length).toBeGreaterThan(0);
    const send = await c.a.from("messages").insert({ conversation_id: directAB, sender_id: ids.a, body: "halo?" });
    expect(send.error).not.toBeNull();
  });
});

import { describe, expect, it, vi } from "vitest";
import { autoPullWindow, queueAutoLogPull } from "./auto-pull";

function q(result: unknown) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "gt", "limit", "maybeSingle"]) b[m] = () => b;
  b.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return b;
}

const NOW = new Date("2026-12-03T01:30:00Z"); // 08:30 WIB

function db(bridgeAt: string | null, active: unknown[] = []) {
  const insert = vi.fn(async () => ({ error: null }));
  return {
    insert,
    client: {
      from: (t: string) =>
        t === "mesin_bridge_status"
          ? q({ data: bridgeAt ? { bridge_at: bridgeAt } : null, error: null })
          : { ...q({ data: active, error: null }), insert },
    } as never,
  };
}

describe("auto log pull", () => {
  process.env.MESIN_ABSENSI_TOKEN = "x".repeat(32);

  it("covers yesterday and today in WIB", () => {
    expect(autoPullWindow(NOW)).toEqual({ begin_time: "20261202000000", end_time: "20261203235959" });
    // 23:30 WIB on 3 Dec is still 3 Dec in Jakarta although UTC is 16:30.
    expect(autoPullWindow(new Date("2026-12-03T16:30:00Z")).end_time).toBe("20261203235959");
    // Across a month: fine (same year).
    expect(autoPullWindow(new Date("2026-12-01T02:00:00Z"))).toEqual({ begin_time: "20261130000000", end_time: "20261201235959" });
    // 1 Jan 2027 09:00 WIB: today only, never into 2026.
    expect(autoPullWindow(new Date("2027-01-01T02:00:00Z"))).toEqual({ begin_time: "20270101000000", end_time: "20270101235959" });
  });

  it("queues one request when the bridge is alive and nothing is running", async () => {
    const { client, insert } = db("2026-12-03T01:29:00Z");
    expect(await queueAutoLogPull(client, NOW)).toMatchObject({ ok: true, queued: true });
    expect(insert).toHaveBeenCalledWith({
      cmd_code: "GET_LOG_DATA",
      params: { begin_time: "20261202000000", end_time: "20261203235959" },
      diminta_oleh: null,
    });
  });

  it("skips when the bridge is silent or a pull is still running", async () => {
    const off = db("2026-12-03T00:00:00Z");
    expect(await queueAutoLogPull(off.client, NOW)).toEqual({ ok: true, queued: false, reason: "bridge-offline" });
    const busy = db("2026-12-03T01:29:00Z", [{ id: "x" }]);
    expect(await queueAutoLogPull(busy.client, NOW)).toEqual({ ok: true, queued: false, reason: "busy" });
    expect(off.insert).not.toHaveBeenCalled();
    expect(busy.insert).not.toHaveBeenCalled();
  });
});

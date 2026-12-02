import { describe, expect, it, vi } from "vitest";
import { EMPTY_IDENTITY } from "./identity";
import { purgeIdentityFiles } from "./purge-identity-files";

function q(result: unknown) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in"]) b[m] = () => b;
  b.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return b;
}

describe("purgeIdentityFiles", () => {
  it("removes photos of people nonaktif for over a year, keeps the numbers", async () => {
    const remove = vi.fn(async () => ({ error: null }));
    const update = vi.fn(() => q({ error: null }));
    const old = { ...EMPTY_IDENTITY("a"), nik: "3578010101950004", ktp_file: "a/ktp-1.jpg", rekening_file: "a/rekening-1.pdf" };
    const db = {
      from: (t: string) =>
        t === "employees"
          ? q({ data: [{ id: "a", nonaktif_sejak: "2025-01-01T00:00:00Z" }, { id: "b", nonaktif_sejak: "2026-11-01T00:00:00Z" }], error: null })
          : { ...q({ data: [old], error: null }), update },
      storage: { from: () => ({ remove }) },
    };
    const res = await purgeIdentityFiles(db as never, new Date("2026-12-02T00:00:00Z"));
    expect(res).toEqual({ ok: true, employees: 1, files: 2 });
    expect(remove).toHaveBeenCalledWith(["a/ktp-1.jpg", "a/rekening-1.pdf"]);
    expect(update).toHaveBeenCalledWith({ ktp_file: null, npwp_file: null, rekening_file: null });
  });
});

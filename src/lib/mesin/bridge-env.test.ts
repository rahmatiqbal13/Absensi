import { describe, expect, it } from "vitest";
import { buildBridgeEnv } from "./bridge-env";

describe("buildBridgeEnv", () => {
  it("fills the bridge settings and keeps MESIN_IP commented", () => {
    const s = buildBridgeEnv({
      appUrl: "https://absen.example.id",
      token: "x".repeat(32),
      port: 8014,
      mesinId: "C2630450C31A2024",
      mesinIp: "10.0.0.5\nEVIL=1",
      dibuat: new Date("2026-12-03T00:00:00Z"),
    });
    const lines = s.split("\r\n");
    expect(lines).toContain("MODE=push");
    expect(lines).toContain("APP_URL=https://absen.example.id");
    expect(lines).toContain(`MESIN_ABSENSI_TOKEN=${"x".repeat(32)}`);
    expect(lines).toContain("MESIN_ID=C2630450C31A2024");
    expect(lines).toContain("# MESIN_IP=10.0.0.5EVIL=1");
    expect(lines.some((l) => l.startsWith("EVIL="))).toBe(false);
  });

  it("always gives the bridge an https APP_URL", () => {
    const url = (appUrl: string) =>
      buildBridgeEnv({ appUrl, token: "t".repeat(32), port: null, mesinId: null, mesinIp: null, dibuat: new Date() })
        .split("\r\n")
        .find((l) => l.startsWith("APP_URL="));
    expect(url("tapabsen.vercel.app")).toBe("APP_URL=https://tapabsen.vercel.app");
    expect(url("http://tapabsen.vercel.app/")).toBe("APP_URL=https://tapabsen.vercel.app");
    expect(url("http://localhost:3000")).toBe("APP_URL=http://localhost:3000");
  });
});

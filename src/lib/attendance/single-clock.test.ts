import { describe, expect, it } from "vitest";
import { loneClockOutIso } from "./single-clock";

// 2026-12-04 in WIB (UTC+7).
const at = (hhmm: string) => `2026-12-04T${hhmm}:00+07:00`;

describe("loneClockOutIso", () => {
  it("reads a lone time from an hour before jam pulang as the clock-out", () => {
    expect(loneClockOutIso({ jam_masuk: at("17:53"), jam_pulang: null }, "16:00")).toBe(at("17:53"));
    expect(loneClockOutIso({ jam_masuk: at("15:00"), jam_pulang: null }, "16:00")).toBe(at("15:00"));
  });
  it("leaves a real clock-in, and complete days, alone", () => {
    expect(loneClockOutIso({ jam_masuk: at("07:55"), jam_pulang: null }, "16:00")).toBeNull();
    expect(loneClockOutIso({ jam_masuk: at("14:59"), jam_pulang: null }, "16:00")).toBeNull();
    expect(loneClockOutIso({ jam_masuk: at("07:55"), jam_pulang: at("16:05") }, "16:00")).toBeNull();
  });
  it("returns the clock-out when only jam_pulang is set", () => {
    expect(loneClockOutIso({ jam_masuk: null, jam_pulang: at("16:05") }, "16:00")).toBe(at("16:05"));
  });
});

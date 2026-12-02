import { describe, expect, it } from "vitest";
import { codeMatches, maskEmail, mfaExempt, newCode } from "./mfa";

describe("email MFA helpers", () => {
  it("makes 6-digit codes that only match themselves", () => {
    const { code, salt, hash } = newCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(codeMatches(code, salt, hash)).toBe(true);
    expect(codeMatches(code === "000000" ? "000001" : "000000", salt, hash)).toBe(false);
    expect(codeMatches("12345", salt, hash)).toBe(false);
    expect(codeMatches(code, "other-salt", hash)).toBe(false);
  });

  it("masks the email and lists exempt paths", () => {
    expect(maskEmail("rahmat@example.com")).toBe("r•••••@example.com");
    expect(maskEmail("ab@x.id")).toBe("a••@x.id");
    expect(mfaExempt("/verifikasi")).toBe(true);
    expect(mfaExempt("/login")).toBe(true);
    expect(mfaExempt("/karyawan/budi")).toBe(false);
    expect(mfaExempt("/verifikasi-palsu")).toBe(false);
  });
});

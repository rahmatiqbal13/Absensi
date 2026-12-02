import { describe, expect, it } from "vitest";
import { csvSafe } from "./csv-safe";

describe("csvSafe", () => {
  it("defuses formula-looking text but keeps numbers and normal text", () => {
    expect(csvSafe('=HYPERLINK("http://x")')).toBe(`'=HYPERLINK("http://x")`);
    expect(csvSafe("+62812")).toBe("'+62812");
    expect(csvSafe("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvSafe(-5)).toBe("-5");
    expect(csvSafe("Budi")).toBe("Budi");
  });
});

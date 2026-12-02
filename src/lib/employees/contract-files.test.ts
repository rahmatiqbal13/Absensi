import { describe, expect, it } from "vitest";
import { contractScanPath, isScanPathFor, looksLikePdf } from "./contract-files";

const E = "11111111-1111-1111-1111-111111111111";
const C = "22222222-2222-2222-2222-222222222222";

describe("contract scan files", () => {
  it("only accepts paths made for this employee and contract", () => {
    expect(isScanPathFor(contractScanPath(E, C, 123), E, C)).toBe(true);
    expect(isScanPathFor(`${E}/${C}-123.pdf/../x.pdf`, E, C)).toBe(false);
    expect(isScanPathFor(contractScanPath(C, C, 1), E, C)).toBe(false);
  });
  it("recognises the PDF header", () => {
    expect(looksLikePdf(new TextEncoder().encode("%PDF-1.7"))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode("<html>"))).toBe(false);
  });
});

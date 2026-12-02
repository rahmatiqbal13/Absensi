import type { SupabaseClient } from "@supabase/supabase-js";

/** Signed surat perjanjian scans — private bucket, migration 0072. */
export const CONTRACT_DOCUMENT_BUCKET = "contract-documents";
export const MAX_CONTRACT_SCAN_BYTES = 10 * 1024 * 1024;

export function contractScanPath(employeeId: string, contractId: string, now = Date.now()): string {
  return `${employeeId}/${contractId}-${now}.pdf`;
}

/** True when the bytes start with "%PDF-" (the declared type alone is client-controlled). */
export function looksLikePdf(head: Uint8Array): boolean {
  return head.length >= 5 && String.fromCharCode(...head.slice(0, 5)) === "%PDF-";
}

/** Short-lived read link. Service-role client only, after the caller's access was checked. */
export async function signContractScan(service: SupabaseClient, path: string, expiresInSec = 300): Promise<string | null> {
  const { data, error } = await service.storage.from(CONTRACT_DOCUMENT_BUCKET).createSignedUrl(path, expiresInSec);
  if (error) {
    console.error("signContractScan failed", error);
    return null;
  }
  return data.signedUrl;
}

/** A path made by contractScanPath for exactly this employee + contract (client-supplied on finalize). */
export function isScanPathFor(path: string, employeeId: string, contractId: string): boolean {
  return new RegExp(`^${employeeId}/${contractId}-\\d+\\.pdf$`).test(path);
}

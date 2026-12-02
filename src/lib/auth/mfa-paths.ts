/**
 * Verifikasi dua langkah HR (0076) is paused: the settings card is hidden, the
 * proxy skips the check and it cannot be switched on. The database side stays
 * installed (app_settings.mfa_hr_wajib = false makes it a no-op). Set to true
 * to offer it again.
 */
export const HR_MFA_AVAILABLE = false;

/** Paths an unverified HR user may still open. */
export function mfaExempt(pathname: string): boolean {
  return ["/verifikasi", "/login", "/lupa-password", "/set-password", "/monitoring", "/sentry-tunnel"].some(
    (p) => pathname === p || pathname.startsWith(p + "/"),
  );
}

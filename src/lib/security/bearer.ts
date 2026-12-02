import { timingSafeEqual } from "node:crypto";

/** `Authorization: Bearer <secret>` check in constant time; false when the secret is unset. */
export function bearerMatches(authorization: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  const given = Buffer.from(authorization ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

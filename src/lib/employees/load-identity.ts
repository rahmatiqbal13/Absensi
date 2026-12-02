import type { SupabaseClient } from "@supabase/supabase-js";
import { EMPTY_IDENTITY, toIdentityView, type IdentityRow, type IdentityView } from "./identity";

/** Masked identity for the page. Read with the viewer's client (RLS: own or HR). Null before 0073. */
export async function loadIdentityView(db: SupabaseClient, employeeId: string): Promise<IdentityView | null> {
  const { data, error } = await db.from("employee_identity").select("*").eq("employee_id", employeeId).maybeSingle();
  if (error) {
    console.error("loadIdentityView: query failed", error);
    return null;
  }
  return toIdentityView((data as IdentityRow | null) ?? EMPTY_IDENTITY(employeeId));
}

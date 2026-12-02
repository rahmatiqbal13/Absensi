import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth/session";
import { maskEmail } from "@/lib/auth/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { VerifyForm } from "./verify-form";

export default async function VerifikasiPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me) redirect("/login");
  if (me.role !== "hr_admin" && me.role !== "super_admin") redirect("/absen");
  // Nothing to do (MFA off, or this login already verified): carry on.
  const { data: status } = await db.rpc("mfa_status");
  const s = status as { required?: boolean; verified?: boolean } | null;
  if (!s?.required || s.verified) redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <ShieldCheck className="size-9 text-primary" aria-hidden="true" />
        <h1 className="text-[2.125rem] leading-none font-bold tracking-[-0.02em] text-foreground">Verifikasi login</h1>
        <p className="text-sm text-muted-foreground">
          Akun HR dapat membuka data pribadi karyawan, jadi setiap login perlu kode dari email{" "}
          <span className="font-medium text-foreground">{me.email ? maskEmail(me.email) : "Anda"}</span>. Verifikasi berlaku
          12 jam di perangkat ini.
        </p>
      </div>
      <VerifyForm next={next ?? null} />
    </div>
  );
}

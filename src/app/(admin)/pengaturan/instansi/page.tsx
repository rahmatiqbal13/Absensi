import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentEmployee } from "@/lib/auth/session";
import { getAppSettings } from "@/lib/branding/get-app-settings";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadContractSettings } from "@/lib/employees/contract-settings";
import { klausulFromDb } from "@/lib/employees/contract-clauses";
import { disableHrMfa, enableHrMfa, saveAppSettings, saveContractSettings, uploadLogo, removeLogo } from "./actions";
import { MfaSettingsCard } from "./mfa-settings-card";
import { HR_MFA_AVAILABLE } from "@/lib/auth/mfa-paths";
import { ContractSettingsForm } from "./contract-settings-form";
import { InstansiForm } from "./instansi-form";

export default async function InstansiPage() {
  const db = await createServerSupabaseClient();
  const employee = await getCurrentEmployee(db);
  if (!employee) redirect("/login");
  if (employee.role !== "super_admin") redirect("/pengaturan");

  const [defaults, contractDefaults, standarRes] = await Promise.all([
    getAppSettings(),
    loadContractSettings(db),
    db.from("app_settings").select("kontrak_klausul_standar").eq("id", 1).maybeSingle(),
  ]);
  // Null before 0076: the card stays hidden.
  const mfaRes = await db.from("app_settings").select("mfa_hr_wajib").eq("id", 1).maybeSingle();
  const mfaEnabled = mfaRes.error ? null : !!(mfaRes.data as { mfa_hr_wajib?: boolean } | null)?.mfa_hr_wajib;
  // Null before 0074: the clause editor stays hidden instead of failing on save.
  const klausulStandar = standarRes.error
    ? null
    : klausulFromDb((standarRes.data as { kontrak_klausul_standar?: unknown } | null)?.kontrak_klausul_standar);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pengaturan"
        title="Instansi"
        description="Identitas organisasi yang tampil di seluruh aplikasi, login, dan dokumen."
      />
      <InstansiForm
        defaults={defaults}
        saveAppSettings={saveAppSettings}
        uploadLogo={uploadLogo}
        removeLogo={removeLogo}
      />
      {HR_MFA_AVAILABLE && mfaEnabled !== null && <MfaSettingsCard enabled={mfaEnabled} enable={enableHrMfa} disable={disableHrMfa} />}
      <ContractSettingsForm defaults={contractDefaults} klausulStandar={klausulStandar} save={saveContractSettings} />
    </div>
  );
}

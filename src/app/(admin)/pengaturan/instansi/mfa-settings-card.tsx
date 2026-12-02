"use client";

import { useState, useTransition } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { sendLoginCode } from "@/app/(auth)/verifikasi/actions";

type Result = { ok: true } | { ok: false; error: string };

/** Super admin switch for verifikasi dua langkah (email) for HR / super admin. */
export function MfaSettingsCard({
  enabled,
  enable,
  disable,
}: {
  enabled: boolean;
  enable: (fd: FormData) => Promise<Result>;
  disable: () => Promise<Result>;
}) {
  const [step, setStep] = useState<"idle" | "kode">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<Result>, done?: string, after?: () => void) =>
    startTransition(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      if (done) toast.success(done);
      after?.();
    });

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-5 text-muted-foreground" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              Verifikasi dua langkah HR {enabled ? <Badge variant="success">Aktif</Badge> : <Badge variant="neutral">Nonaktif</Badge>}
            </h2>
            <p className="text-sm text-muted-foreground">
              HR admin dan super admin memasukkan kode dari email setiap login (berlaku 12 jam per perangkat). Database
              juga menolak akses HR dari sesi yang belum diverifikasi, termasuk lewat API langsung.
            </p>
          </div>
        </div>

        {!enabled && step === "idle" && (
          <Button disabled={pending} onClick={() => run(sendLoginCode, "Kode uji terkirim ke email Anda.", () => setStep("kode"))}>
            Aktifkan — kirim kode uji ke email saya
          </Button>
        )}

        {!enabled && step === "kode" && (
          <form className="flex items-end gap-2" action={(fd) => run(() => enable(fd), "Verifikasi dua langkah aktif.", () => setStep("idle"))}>
            <Field id="kode_uji" label="Kode dari email" className="flex-1">
              <Input name="kode" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required />
            </Field>
            <Button type="submit" disabled={pending}>
              Aktifkan
            </Button>
          </form>
        )}

        {enabled && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              if (confirm("Nonaktifkan verifikasi dua langkah untuk semua HR?")) run(disable, "Verifikasi dua langkah dinonaktifkan.");
            }}
          >
            <ShieldOff className="size-4" aria-hidden="true" /> Nonaktifkan
          </Button>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Mail } from "lucide-react";
import { Field } from "@/components/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signOut } from "../actions";
import { sendLoginCode, submitLoginCode } from "./actions";

export function VerifyForm({ next }: { next: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const sentOnce = useRef(false);

  const send = () =>
    startTransition(async () => {
      setError(null);
      const r = await sendLoginCode();
      if (r.ok) setInfo("Kode sudah dikirim. Periksa kotak masuk (dan folder spam).");
      else setError(r.error);
    });

  // One code automatically when the page opens; later ones on request.
  useEffect(() => {
    if (sentOnce.current) return;
    sentOnce.current = true;
    send();
  }, []);

  return (
    <div className="flex flex-col gap-4">
      {info && !error && (
        <Alert>
          <Mail className="size-4" aria-hidden="true" />
          <AlertDescription>{info}</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <form
        className="flex flex-col gap-4"
        action={(fd) =>
          startTransition(async () => {
            setError(null);
            const r = await submitLoginCode(next, fd);
            if (r && !r.ok) setError(r.error);
          })
        }
      >
        <Field id="kode" label="Kode 6 digit">
          <Input
            name="kode"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
            className="h-12 text-center font-mono text-2xl tracking-[0.5em]"
          />
        </Field>
        <Button type="submit" className="h-12" disabled={pending}>
          {pending ? "Memeriksa…" : "Verifikasi"}
        </Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Button type="button" variant="link" className="px-0" disabled={pending} onClick={send}>
          Kirim ulang kode
        </Button>
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm">
            Keluar
          </Button>
        </form>
      </div>
    </div>
  );
}

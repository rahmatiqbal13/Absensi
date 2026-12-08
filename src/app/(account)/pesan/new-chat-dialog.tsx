"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { searchEmployees, startDirect, startHr } from "@/lib/chat/actions";

type Person = { id: string; nama: string; jabatan: string; cabang: string };

export function NewChatDialog({ viewerIsHr }: { viewerIsHr: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [busy, startBusy] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await searchEmployees(q);
      if (live) setPeople(r);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, open]);

  const go = (start: () => Promise<{ ok: true; id: string } | { ok: false; error: string }>) =>
    startBusy(async () => {
      const r = await start();
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setOpen(false);
      router.push(`/pesan/${r.id}`);
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus aria-hidden="true" /> Baru
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pesan baru</DialogTitle>
          <DialogDescription>
            {viewerIsHr ? "Pilih karyawan, lalu kirim sebagai Tim HR atau secara pribadi." : "Cari rekan kerja yang ingin Anda hubungi."}
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama…" className="pl-9" aria-label="Cari nama karyawan" autoFocus />
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {people.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 border-b border-border py-2 last:border-0">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{p.nama}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {p.jabatan} · {p.cabang}
                </div>
              </div>
              {viewerIsHr ? (
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" disabled={busy} onClick={() => go(() => startHr(p.id))}>
                    Sebagai Tim HR
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => go(() => startDirect(p.id))}>
                    Pribadi
                  </Button>
                </div>
              ) : (
                <Button size="sm" disabled={busy} onClick={() => go(() => startDirect(p.id))}>
                  Kirim pesan
                </Button>
              )}
            </li>
          ))}
          {people.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Tidak ada yang cocok.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

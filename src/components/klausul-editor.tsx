"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MAX_KLAUSUL, ayatToText, textToAyat, type Klausul } from "@/lib/employees/contract-clauses";

type Draft = { key: number; judul: string; text: string };
let nextKey = 0;
const toDraft = (k: Klausul): Draft => ({ key: nextKey++, judul: k.judul, text: ayatToText(k.ayat) });

/**
 * Edits a list of extra pasal and posts it as JSON in a hidden input `name`
 * (parsed by parseKlausul). One ayat per line.
 */
export function KlausulEditor({ name, initial, emptyHint }: { name: string; initial: Klausul[]; emptyHint: string }) {
  const [items, setItems] = useState<Draft[]>(() => initial.map(toDraft));
  const set = (key: number, patch: Partial<Draft>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) =>
    setItems((xs) => {
      const ys = [...xs];
      [ys[i], ys[i + d]] = [ys[i + d], ys[i]];
      return ys;
    });
  const json = JSON.stringify(items.map((x) => ({ judul: x.judul, ayat: textToAyat(x.text) })));

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={json} />
      {items.length === 0 && <p className="text-sm text-muted-foreground">{emptyHint}</p>}
      {items.map((x, i) => (
        <div key={x.key} className="space-y-2 rounded-lg border border-border p-3">
          <div className="flex items-center gap-1">
            <Input
              aria-label={`Judul pasal klausul ${i + 1}`}
              placeholder="Judul pasal, mis. Kerahasiaan"
              value={x.judul}
              maxLength={100}
              onChange={(e) => set(x.key, { judul: e.target.value })}
            />
            <Button type="button" variant="ghost" size="sm" aria-label="Naikkan" disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="sm" aria-label="Turunkan" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Hapus klausul"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => setItems((xs) => xs.filter((y) => y.key !== x.key))}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <Textarea
            aria-label={`Isi klausul ${i + 1}`}
            placeholder={"Satu ayat per baris.\nPIHAK KEDUA wajib …"}
            value={x.text}
            onChange={(e) => set(x.key, { text: e.target.value })}
            className="min-h-24"
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={items.length >= MAX_KLAUSUL}
        onClick={() => setItems((xs) => [...xs, { key: nextKey++, judul: "", text: "" }])}
      >
        <Plus className="size-4" aria-hidden="true" /> Tambah klausul
      </Button>
      <p className="text-xs text-muted-foreground">
        Disisipkan sebelum pasal Masa Berlaku Perjanjian; nomor pasal menyesuaikan. Satu baris = satu ayat.
      </p>
    </div>
  );
}

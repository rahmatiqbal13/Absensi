"use client";

import { useCallback, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Headset } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { listConversations, startHr } from "@/lib/chat/actions";
import type { ConversationSummary } from "@/lib/chat/chat";
import { usePoll } from "@/lib/chat/use-poll";
import { NewChatDialog } from "./new-chat-dialog";

const JAM = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const TGL = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" });
const HARI = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });

function when(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return HARI.format(d) === HARI.format(new Date()) ? JAM.format(d) : TGL.format(d);
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}

export function ConversationList({
  initial,
  viewerIsHr,
  activeId,
}: {
  initial: ConversationSummary[];
  viewerIsHr: boolean;
  activeId: string | null;
}) {
  const [items, setItems] = useState(initial);
  const activeKind = initial.find((c) => c.id === activeId)?.kind;
  const [tab, setTab] = useState<"hr" | "direct">(activeKind ?? "hr");
  const [opening, startOpening] = useTransition();
  const router = useRouter();

  const refresh = useCallback(async () => {
    const r = await listConversations();
    if (r.ok) setItems(r.items);
  }, []);
  usePoll(refresh, 10_000);

  const shown = viewerIsHr ? items.filter((c) => c.kind === tab) : items;
  const hasOwnHr = items.some((c) => c.kind === "hr");

  const openHr = () =>
    startOpening(async () => {
      const r = await startHr();
      if (r.ok) router.push(`/pesan/${r.id}`);
      else toast.error(r.error);
    });

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border p-3">
        <h2 className="text-sm font-semibold">Percakapan</h2>
        <NewChatDialog viewerIsHr={viewerIsHr} />
      </div>
      {viewerIsHr && (
        <div className="grid grid-cols-2 gap-1 border-b border-border p-2" role="tablist">
          {(["hr", "direct"] as const).map((k) => {
            const unread = items.filter((c) => c.kind === k).reduce((n, c) => n + c.unread, 0);
            return (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  "rounded-md px-2 py-1.5 text-xs font-medium",
                  tab === k ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {k === "hr" ? "Kotak masuk HR" : "Pribadi"}
                {unread > 0 && <span className="ml-1 tabular-nums text-primary">({unread})</span>}
              </button>
            );
          })}
        </div>
      )}
      <ul className="flex-1 overflow-y-auto">
        {!viewerIsHr && !hasOwnHr && (
          <li>
            <button
              onClick={openHr}
              disabled={opening}
              className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-muted/60 disabled:opacity-60"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                <Headset className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">Tim HR</span>
                <span className="block truncate text-xs text-muted-foreground">Tanya soal gaji, cuti, atau absensi</span>
              </span>
            </button>
          </li>
        )}
        {shown.map((c) => {
          const ownHr = !viewerIsHr && c.kind === "hr";
          return (
            <li key={c.id}>
              <Link
                href={`/pesan/${c.id}`}
                aria-current={c.id === activeId ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 px-3 py-3 hover:bg-muted/60",
                  c.id === activeId && "bg-muted",
                )}
              >
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-full text-xs font-semibold",
                    ownHr ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
                  )}
                >
                  {ownHr ? <Headset className="size-5" aria-hidden="true" /> : initials(c.title)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate text-sm", c.unread > 0 ? "font-semibold" : "font-medium")}>
                      {c.title}
                      {c.readOnly && <span className="ml-1 text-xs font-normal text-muted-foreground">(nonaktif)</span>}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{when(c.lastMessageAt)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-muted-foreground">{c.lastMessage ?? c.subtitle ?? "Belum ada pesan"}</span>
                    {c.unread > 0 && (
                      <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                        {c.unread > 99 ? "99+" : c.unread}
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
        {shown.length === 0 && (viewerIsHr || hasOwnHr) && (
          <li className="px-3 py-8 text-center text-sm text-muted-foreground">Belum ada percakapan.</li>
        )}
      </ul>
    </div>
  );
}

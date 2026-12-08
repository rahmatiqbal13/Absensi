"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { listMessages, markRead, sendMessage } from "@/lib/chat/actions";
import { advanceCursor, MAX_BODY, mergeMessages, pollAfter, senderLabel, type ChatMessage } from "@/lib/chat/chat";
import { usePoll } from "@/lib/chat/use-poll";

const WAKTU = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

export function Thread({
  conversationId,
  title,
  subtitle,
  myId,
  readOnly,
  initial,
}: {
  conversationId: string;
  title: string;
  subtitle: string | null;
  myId: string;
  readOnly: boolean;
  initial: ChatMessage[];
}) {
  const [messages, setMessages] = useState(initial);
  const [hasOlder, setHasOlder] = useState(initial.length >= 50);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  // Advanced only by what polls return — see advanceCursor.
  const cursor = useRef(advanceCursor(undefined, initial));

  useEffect(() => {
    void markRead(conversationId);
  }, [conversationId]);

  // Keep the view pinned to the newest message only if the reader was already there.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const poll = useCallback(async () => {
    // A full page (500) means more are waiting: keep paging forward.
    for (let page = 0; page < 10; page++) {
      const after = pollAfter(cursor.current);
      const r = await listMessages(conversationId, after ? { after } : {});
      if (!r.ok || r.items.length === 0) return;
      const fresh = r.items.filter((m) => !cursor.current || Date.parse(m.createdAt) > Date.parse(cursor.current));
      cursor.current = advanceCursor(cursor.current, r.items);
      setMessages((cur) => mergeMessages(cur, r.items));
      if (fresh.some((m) => m.senderId !== myId)) void markRead(conversationId);
      if (r.items.length < 500) return;
    }
  }, [conversationId, myId]);
  usePoll(poll, 10_000);

  const loadOlder = async () => {
    const first = messages[0];
    if (!first) return;
    const r = await listMessages(conversationId, { before: first.createdAt });
    if (!r.ok) return toast.error(r.error);
    stickToBottom.current = false;
    setHasOlder(r.items.length >= 50);
    setMessages((cur) => mergeMessages(r.items, cur));
  };

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    const r = await sendMessage(conversationId, body);
    setSending(false);
    if (!r.ok) return toast.error(r.error);
    stickToBottom.current = true;
    setDraft("");
    setMessages((cur) => mergeMessages(cur, [r.message]));
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-border p-3">
        <Link href="/pesan" className="rounded-md p-1 text-muted-foreground hover:text-foreground md:hidden" aria-label="Kembali ke daftar">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">{title}</h2>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      </div>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="flex-1 space-y-2 overflow-y-auto p-3"
        aria-live="polite"
      >
        {hasOlder && (
          <div className="text-center">
            <Button size="sm" variant="ghost" onClick={loadOlder}>
              Muat lebih lama
            </Button>
          </div>
        )}
        {messages.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Belum ada pesan. Mulai percakapan di bawah.</p>}
        {messages.map((m) => {
          const mine = m.senderId === myId;
          return (
            <div key={m.id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
              {!mine && <span className="mb-0.5 px-1 text-[11px] text-muted-foreground">{senderLabel(m)}</span>}
              <div
                className={cn(
                  "max-w-[80%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap",
                  mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted",
                )}
              >
                {m.body}
              </div>
              <span className="mt-0.5 px-1 text-[10px] tabular-nums text-muted-foreground">
                {mine && m.sentAsHr ? "Tim HR · " : ""}
                {WAKTU.format(new Date(m.createdAt))}
              </span>
            </div>
          );
        })}
      </div>

      {readOnly ? (
        <p className="border-t border-border p-3 text-center text-sm text-muted-foreground">Karyawan ini sudah nonaktif. Percakapan hanya bisa dibaca.</p>
      ) : (
        <form
          className="flex items-end gap-2 border-t border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            maxLength={MAX_BODY}
            rows={1}
            placeholder="Tulis pesan…"
            aria-label="Tulis pesan"
            className="max-h-32 min-h-10 resize-none"
          />
          <Button type="submit" size="icon" disabled={sending || !draft.trim()} aria-label="Kirim">
            <Send aria-hidden="true" />
          </Button>
        </form>
      )}
    </div>
  );
}

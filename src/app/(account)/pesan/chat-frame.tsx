import { cn } from "@/lib/utils";

/** Two panes on desktop; on mobile only the list (no thread open) or only the thread. */
export function ChatFrame({ list, thread }: { list: React.ReactNode; thread: React.ReactNode | null }) {
  return (
    <div className="mx-auto w-full max-w-5xl p-4">
      <div className="grid h-[calc(100dvh-9rem)] min-h-[420px] overflow-hidden rounded-xl border border-border bg-card md:grid-cols-[320px_1fr]">
        <aside className={cn("min-h-0 border-border md:block md:border-r", thread ? "hidden" : "block")}>{list}</aside>
        <section className={cn("min-h-0", thread ? "block" : "hidden md:block")}>
          {thread ?? (
            <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">
              Pilih percakapan, atau mulai yang baru.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

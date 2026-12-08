"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usePoll } from "@/lib/chat/use-poll";

/** Header link to /pesan with the unread-message badge, next to the notification bell. */
export function ChatLink({ load, className }: { load: () => Promise<number>; className?: string }) {
  const [unread, setUnread] = useState(0);
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    try {
      setUnread(await load());
    } catch {
      // Keep the last count; the next poll retries.
    }
  }, [load]);

  // On mount and whenever the page changes (e.g. after reading a thread).
  useEffect(() => {
    let live = true;
    load()
      .then((n) => {
        if (live) setUnread(n);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [load, pathname]);
  usePoll(refresh, 60_000);

  const label = unread > 0 ? `Pesan, ${unread} belum dibaca` : "Pesan";
  return (
    <Link href="/pesan" aria-label={label} className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative", className)}>
      <MessageCircle className="size-4" aria-hidden="true" />
      {unread > 0 && (
        <span
          data-badge
          aria-hidden="true"
          className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger-solid px-1 text-[0.625rem] leading-none font-bold text-primary-foreground tabular-nums dark:text-foreground"
        >
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}

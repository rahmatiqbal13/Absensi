"use client";

import { useEffect, useRef } from "react";

/**
 * Runs `fn` every `intervalMs` while the tab is visible; pauses while hidden
 * and runs at once when the tab becomes visible again or the window regains focus.
 */
export function usePoll(fn: () => void | Promise<void>, intervalMs: number): void {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const run = () => void fnRef.current();
    const start = () => {
      if (timer === null) timer = setInterval(run, intervalMs);
    };
    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        run();
        start();
      } else stop();
    };
    const onFocus = () => run();

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [intervalMs]);
}

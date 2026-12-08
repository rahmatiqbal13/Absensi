import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePoll } from "./use-poll";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("usePoll", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setVisibility("visible");
  });
  afterEach(() => vi.useRealTimers());

  it("calls fn every interval while visible", () => {
    const fn = vi.fn();
    renderHook(() => usePoll(fn, 10_000));
    vi.advanceTimersByTime(9_999);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("pauses while hidden and runs at once when visible again", () => {
    const fn = vi.fn();
    renderHook(() => usePoll(fn, 10_000));
    setVisibility("hidden");
    vi.advanceTimersByTime(60_000);
    expect(fn).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("runs at once on window focus", () => {
    const fn = vi.fn();
    renderHook(() => usePoll(fn, 10_000));
    window.dispatchEvent(new Event("focus"));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("stops after unmount", () => {
    const fn = vi.fn();
    const { unmount } = renderHook(() => usePoll(fn, 10_000));
    unmount();
    vi.advanceTimersByTime(30_000);
    window.dispatchEvent(new Event("focus"));
    expect(fn).not.toHaveBeenCalled();
  });
});

// @ts-nocheck
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const set = vi.fn(() => Promise.resolve());
vi.mock("firebase/database", () => ({
  ref: (_db, path) => ({ path }),
  set: (...args) => set(...args),
  increment: (n) => ({ increment: n }),
}));

import { afterVisibleTime, recordSongView, songViewKey, useSongView, VIEW_AFTER_MS } from "./songViews";

const setVisibility = (state) => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("song views", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setVisibility("visible");
    set.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts a view only after 30 s open", () => {
    expect(VIEW_AFTER_MS).toBe(30000);
    const seen = vi.fn();
    afterVisibleTime(seen);
    vi.advanceTimersByTime(29999);
    expect(seen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(seen).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120000);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("doesn't count time with the tab hidden", () => {
    const seen = vi.fn();
    afterVisibleTime(seen);
    vi.advanceTimersByTime(20000);
    setVisibility("hidden");
    vi.advanceTimersByTime(60000);
    expect(seen).not.toHaveBeenCalled();
    setVisibility("visible");
    vi.advanceTimersByTime(9999);
    expect(seen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("leaving the song before 30 s counts nothing", () => {
    const record = vi.fn(() => Promise.resolve(true));
    const { unmount } = renderHook(() => useSongView("amma amma", record));
    vi.advanceTimersByTime(29000);
    unmount();
    vi.advanceTimersByTime(60000);
    expect(record).not.toHaveBeenCalled();
  });

  it("re-rendering the same song (page turns) keeps one timer; a new song starts over", () => {
    const record = vi.fn(() => Promise.resolve(true));
    const { rerender } = renderHook(({ name }) => useSongView(name, record), { initialProps: { name: "a" } });
    vi.advanceTimersByTime(20000);
    rerender({ name: "a" });
    vi.advanceTimersByTime(10000);
    expect(record).toHaveBeenCalledWith("a");
    rerender({ name: "b" });
    vi.advanceTimersByTime(29999);
    expect(record).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(record).toHaveBeenLastCalledWith("b");
  });

  it("a same-song remount (key change) keeps the time already spent and never double-counts", () => {
    const record = vi.fn(() => Promise.resolve(true));
    const first = renderHook(() => useSongView("key change song", record));
    vi.advanceTimersByTime(20000);
    first.unmount();
    const second = renderHook(() => useSongView("key change song", record));
    vi.advanceTimersByTime(10000);
    expect(record).toHaveBeenCalledTimes(1);
    second.unmount();
    const third = renderHook(() => useSongView("key change song", record));
    vi.advanceTimersByTime(60000);
    expect(record).toHaveBeenCalledTimes(1);
    third.unmount();
    // Coming back much later is a new opening.
    vi.advanceTimersByTime(60000);
    const later = renderHook(() => useSongView("key change song", record));
    vi.advanceTimersByTime(30000);
    expect(record).toHaveBeenCalledTimes(2);
    later.unmount();
  });

  it("adds 1 at songViews/<uid>/<song key> for the signed-in account only", async () => {
    const load = (uid) => () => Promise.resolve({ auth: { currentUser: uid ? { uid } : null }, db: {} });
    expect(await recordSongView("kanna... un ninaivil (tamil)", load("u1"))).toBe(true);
    expect(set).toHaveBeenCalledWith({ path: "songViews/u1/kanna%2E%2E%2E un ninaivil (tamil)" }, { increment: 1 });
    expect(await recordSongView("amma", load(null))).toBe(false);
    expect(set).toHaveBeenCalledTimes(1);
  });

  it("song keys are Firebase-safe and decode back to the name", () => {
    for (const name of ["kanna... un ninaivil (tamil)", "a/b#c$d[e]f", "100% amma", "plain name"]) {
      const key = songViewKey(name);
      expect(key).not.toMatch(/[.#$[\]/]/);
      expect(decodeURIComponent(key)).toBe(name);
    }
  });
});

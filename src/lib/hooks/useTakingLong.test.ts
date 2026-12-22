import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTakingLong } from "./useTakingLong";

describe("useTakingLong", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const mount = (active: boolean) =>
    renderHook(({ on }) => useTakingLong(on, 2000), {
      initialProps: { on: active },
    });

  it("says nothing about work that is done within the time given", () => {
    const { result, rerender } = mount(false);
    rerender({ on: true });
    act(() => void vi.advanceTimersByTime(1900));
    expect(result.current).toBe(false);
    rerender({ on: false });
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current).toBe(false);
  });

  it("says so once work has gone on for that long, and stops as soon as it is done", () => {
    const { result, rerender } = mount(true);
    act(() => void vi.advanceTimersByTime(2000));
    expect(result.current).toBe(true);
    rerender({ on: false });
    expect(result.current).toBe(false);
  });

  it("counts from when the work began, not from each change behind it", () => {
    // Balls tapped one after another: the queue never empties in between.
    const { result, rerender } = mount(true);
    act(() => void vi.advanceTimersByTime(1500));
    rerender({ on: true });
    act(() => void vi.advanceTimersByTime(500));
    expect(result.current).toBe(true);
  });

  it("starts again for the next piece of work", () => {
    const { result, rerender } = mount(true);
    act(() => void vi.advanceTimersByTime(2000));
    rerender({ on: false });
    rerender({ on: true });
    expect(result.current).toBe(false);
    act(() => void vi.advanceTimersByTime(1999));
    expect(result.current).toBe(false);
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it("counts from the start for each piece of work it is told apart by", () => {
    const { result, rerender } = renderHook(
      ({ what }) => useTakingLong(true, 2000, what),
      { initialProps: { what: "ra" } },
    );
    act(() => void vi.advanceTimersByTime(1500));
    rerender({ what: "rah" });
    act(() => void vi.advanceTimersByTime(1500));
    expect(result.current).toBe(false);
    act(() => void vi.advanceTimersByTime(500));
    expect(result.current).toBe(true);
    rerender({ what: "rahu" });
    expect(result.current).toBe(false);
  });
});

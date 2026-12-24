// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";

await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, renderHook } = await import("@testing-library/react");

const APP = "../../../mobile";
const waiting: Record<string, number> = {};
const asked = vi.fn((id: string) => waiting[id] ?? 0);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("~/lib/offline-queue", () => ({ getPendingCount: asked }));
const { useUnsent } = (await import(`${APP}/src/data/unsent` as string)) as { useUnsent: (match: string) => number };

beforeEach(() => { vi.useFakeTimers(); asked.mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("counts what of a match waits on this phone, until all of it is sent", async () => {
  waiting.m1 = 12;
  const { result } = renderHook(() => useUnsent("m1"));
  expect(result.current).toBe(12);
  waiting.m1 = 2;
  await act(() => vi.advanceTimersByTimeAsync(1_000));
  expect(result.current).toBe(2);
  waiting.m1 = 0;
  await act(() => vi.advanceTimersByTimeAsync(1_000));
  expect(result.current).toBe(0);
  // Then it is left alone.
  asked.mockClear();
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(asked).not.toHaveBeenCalled();
});

it("does nothing where nothing waits", async () => {
  const { result } = renderHook(() => useUnsent("m2"));
  expect(result.current).toBe(0);
  asked.mockClear();
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(asked).not.toHaveBeenCalled();
});

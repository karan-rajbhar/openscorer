import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSave, useSavesOnWay } from "./useSave";

/** An app with one server, whose answers come when the test says. */
function app() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result: onWay } = renderHook(() => useSavesOnWay(), { wrapper });
  let answer: (done: boolean) => void = () => {};
  return {
    open: (what: string) => {
      const closes = vi.fn();
      return { closes, ...renderHook(() => useSave(what, closes), { wrapper }) };
    },
    onWay,
    ask: vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve))),
    answers: async (done: boolean) => {
      await waitFor(() => expect(onWay.current).not.toEqual([]));
      act(() => answer(done));
      await waitFor(() => expect(onWay.current).toEqual([]));
    },
  };
}

afterEach(() => onlineManager.setOnline(true));

describe("saving from a sheet", () => {
  it("closes it once that is done, and not when it is not", async () => {
    const { open, ask, answers } = app();
    const { result, closes } = open("b1");
    act(() => result.current.save(ask));
    await waitFor(() => expect(result.current.saving).toBe(true));
    await answers(false);
    expect(result.current.saving).toBe(false);
    expect(closes).not.toHaveBeenCalled();

    act(() => result.current.save(ask));
    await answers(true);
    expect(closes).toHaveBeenCalledTimes(1);

    // Or goes on to what comes next.
    const next = vi.fn();
    act(() => result.current.save(ask, next));
    await answers(true);
    expect(next).toHaveBeenCalledTimes(1);
    expect(closes).toHaveBeenCalledTimes(1);
  });

  it("closes no other, when the answer comes after it was left", async () => {
    const { open, ask, answers } = app();
    const first = open("b1");
    const next = vi.fn();
    act(() => first.result.current.save(ask, next));
    first.unmount();
    const second = open("b2");
    await answers(true);
    expect(next).not.toHaveBeenCalled();
    expect(first.closes).not.toHaveBeenCalled();
    expect(second.closes).not.toHaveBeenCalled();
  });

  it("shows what is on its way when it is opened again, and does not send it twice", async () => {
    const { open, onWay, ask, answers } = app();
    const first = open("b1");
    // Two taps, before the first is drawn.
    act(() => {
      first.result.current.save(ask);
      first.result.current.save(ask);
    });
    await waitFor(() => expect(onWay.current).toEqual(["b1"]));
    first.unmount();

    const again = open("b1");
    expect(again.result.current.saving).toBe(true);
    expect(open("b2").result.current.saving).toBe(false);
    act(() => again.result.current.save(ask));
    expect(ask).toHaveBeenCalledTimes(1);

    await answers(true);
    expect(again.result.current.saving).toBe(false);
    act(() => again.result.current.save(ask));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
  });

  it("does not wait for a signal: without one it is kept on the phone", async () => {
    onlineManager.setOnline(false);
    const { open, ask } = app();
    const { result } = open("b1");
    act(() => result.current.save(ask));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  });
});

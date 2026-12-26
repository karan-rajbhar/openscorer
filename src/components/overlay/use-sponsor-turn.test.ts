import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SponsorItem } from "./types";
import { SPONSOR_TURN_MS, useSponsorTurn } from "./use-sponsor-turn";

const sponsors = (...names: string[]): SponsorItem[] =>
  names.map((name) => ({ id: name, name }));
const THREE = sponsors("Bakery", "Motors", "Pharmacy");

const turns = (list: SponsorItem[], from = 0) => {
  const view = renderHook(
    (p: { list: SponsorItem[]; from: number }) => useSponsorTurn(p.list, p.from),
    { initialProps: { list: list, from } },
  );
  return { ...view, who: () => view.result.current?.name ?? null };
};
const after = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the sponsor whose turn it is", () => {
  it("changes after each turn, round and round", () => {
    const { who } = turns(THREE);
    expect(who()).toBe("Bakery");
    after(SPONSOR_TURN_MS - 1);
    expect(who()).toBe("Bakery");
    after(1);
    expect(who()).toBe("Motors");
    after(SPONSOR_TURN_MS);
    expect(who()).toBe("Pharmacy");
    after(SPONSOR_TURN_MS);
    expect(who()).toBe("Bakery");
  });

  it("is the next one at once when the producer asks, for a whole turn, wherever the round is", () => {
    const { who, rerender } = turns(THREE);
    after(SPONSOR_TURN_MS + 15_000);
    expect(who()).toBe("Motors");
    rerender({ list: THREE, from: 1 });
    expect(who()).toBe("Pharmacy");
    after(SPONSOR_TURN_MS - 1);
    expect(who()).toBe("Pharmacy");
    after(1);
    expect(who()).toBe("Bakery");
    rerender({ list: THREE, from: 2 });
    expect(who()).toBe("Motors");
  });

  it("starts where the producer was when the page is opened again", () => {
    expect(turns(THREE, 4).who()).toBe("Motors");
  });

  it("goes on when the list changes under it", () => {
    const { who, rerender } = turns(THREE);
    after(2 * SPONSOR_TURN_MS);
    expect(who()).toBe("Pharmacy");
    rerender({ list: sponsors("Bakery", "Motors"), from: 0 });
    expect(who()).toBe("Bakery");
    rerender({ list: [], from: 0 });
    expect(who()).toBeNull();
    rerender({ list: THREE, from: 0 });
    expect(who()).not.toBeNull();
  });

  it("asks for no timer where nobody else waits", () => {
    expect(turns(sponsors("Bakery"), 3).who()).toBe("Bakery");
    expect(turns([]).who()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

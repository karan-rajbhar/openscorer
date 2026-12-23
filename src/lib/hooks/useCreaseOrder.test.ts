import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useCreaseOrder } from "./useCreaseOrder";

type Id = string | null;
/** Scored without signal: the innings knows no stands and no batting order. */
const show = (first: [Id, Id], id = "inn-1") => {
  const view = renderHook(({ id, pair }: { id: string; pair: [Id, Id] }) => useCreaseOrder({ id }, pair[0], pair[1]), {
    initialProps: { id, pair: first },
  });
  return (pair: [Id, Id], next = id) => {
    view.rerender({ id: next, pair });
    return view.result.current;
  };
};

describe("the rows of a scoring screen", () => {
  it("hold with nothing but the pair to go by", () => {
    const now = show(["b", "c"]);
    expect(now(["c", "b"])).toEqual(["b", "c"]);
    // b is out, d comes in: c does not move.
    expect(now([null, "c"])).toEqual([null, "c"]);
    expect(now(["d", "c"])).toEqual(["d", "c"]);
    // c is out as well.
    expect(now(["d", "a"])).toEqual(["d", "a"]);
    expect(now(["a", "d"])).toEqual(["d", "a"]);
  });

  it("go back with an undo", () => {
    const now = show(["b", "c"]);
    now(["d", "c"]);
    expect(now(["c", "b"])).toEqual(["b", "c"]);
  });

  it("hold when an opener is changed before the first ball", () => {
    const now = show(["a", "b"]);
    expect(now(["c", "b"])).toEqual(["c", "b"]);
  });

  it("start afresh with the next innings", () => {
    const now = show(["b", "c"]);
    now(["c", "z"]);
    expect(now(["c", "a"], "inn-2")).toEqual(["a", "c"]);
  });
});

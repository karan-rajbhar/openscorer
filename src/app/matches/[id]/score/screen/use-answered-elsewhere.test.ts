import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAnsweredElsewhere } from "./use-answered-elsewhere";

/** "Who bowls over 5?" on this phone, through what happens here and on the other. */
function question(at: { open?: boolean; there?: boolean; busy?: boolean }) {
  const close = vi.fn();
  let now = { open: false, there: false, busy: false, ...at };
  const { rerender } = renderHook(() => useAnsweredElsewhere({ ...now, close }));
  const then = (change: typeof at) => {
    now = { ...now, ...change };
    rerender();
  };
  return { close, then };
}

describe("a question the other phone answers", () => {
  it("goes once somebody is there", () => {
    const { close, then } = question({ there: true });
    then({ open: true, there: false });
    expect(close).not.toHaveBeenCalled();
    then({ there: true });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("goes as well when it was asked just before the place was empty", () => {
    const { close, then } = question({ there: true });
    then({ open: true });
    then({ there: false });
    then({ there: true });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("stays when it was opened to change who is there", () => {
    const { close, then } = question({ there: true });
    then({ open: true });
    then({ busy: true });
    then({ busy: false });
    expect(close).not.toHaveBeenCalled();
  });

  it("is not opened, so there is nothing to close", () => {
    const { close, then } = question({});
    then({ there: true });
    expect(close).not.toHaveBeenCalled();
  });

  it("stays while this phone's own answer is saved, and when it is refused", () => {
    const { close, then } = question({ open: true });
    then({ busy: true });
    // Refused: the other phone's bowler is shown with it.
    then({ there: true });
    then({ busy: false });
    expect(close).not.toHaveBeenCalled();
  });

  it("goes later, when that left the place empty", () => {
    const { close, then } = question({ open: true });
    then({ busy: true });
    then({ busy: false });
    expect(close).not.toHaveBeenCalled();
    then({ there: true });
    expect(close).toHaveBeenCalledTimes(1);
  });
});

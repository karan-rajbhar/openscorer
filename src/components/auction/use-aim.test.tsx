import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIM_MS, AIM_NEW_PLAYER_MS } from "~/lib/auction/aim";
import { useAim } from "./use-aim";

interface Says {
  what: string;
  rest?: number;
  own?: boolean;
  busy?: string | null;
}

function show(first: Says = { what: "1:400" }) {
  const hook = renderHook(({ what, ...rest }: Says) => useAim(what, rest), {
    initialProps: first,
  });
  return {
    says: (next: Says) => hook.rerender(next),
    down: () => act(() => hook.result.current.onPressIn()),
    lift: () => {
      let aim = "";
      act(() => {
        aim = hook.result.current.mayGo();
      });
      return aim;
    },
    missed: () => hook.result.current.missed,
  };
}

const later = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("useAim", () => {
  it("lets a tap through at once on what the page opened with", () => {
    const key = show();
    key.down();
    expect(key.lift()).toBe("go");
    expect(key.missed()).toBe(false);
  });

  it("stops the tap whose price moved under the finger, and the next one goes", () => {
    const key = show();
    later(5_000);
    key.down();
    later(80);
    key.says({ what: "1:500" });
    later(40);
    expect(key.lift()).toBe("moved");
    expect(key.missed()).toBe(true);
    later(AIM_MS);
    key.down();
    expect(key.lift()).toBe("go");
    expect(key.missed()).toBe(false);
  });

  it("stops a touch right after a change, longer for a new player", () => {
    const key = show();
    key.says({ what: "1:500" });
    later(AIM_MS - 1);
    key.down();
    later(200);
    expect(key.lift()).toBe("soon");
    key.says({ what: "2:200", rest: AIM_NEW_PLAYER_MS });
    later(AIM_MS);
    key.down();
    expect(key.lift()).toBe("soon");
    later(AIM_NEW_PLAYER_MS - AIM_MS);
    key.down();
    expect(key.lift()).toBe("go");
  });
});

describe("useAim, where the finger does not say it all", () => {
  it("does not wait after this screen's own tap, also when that is told late", () => {
    const key = show();
    key.says({ what: "1:500", own: true });
    key.down();
    expect(key.lift()).toBe("go");
    // The change came before the answer that says whose it was.
    key.says({ what: "1:600", own: false });
    key.says({ what: "1:600", own: true });
    key.down();
    expect(key.lift()).toBe("go");
  });

  it("knows only the wait where no finger was seen (a screen reader)", () => {
    const key = show();
    expect(key.lift()).toBe("go");
    key.says({ what: "1:500" });
    expect(key.lift()).toBe("soon");
    later(AIM_MS);
    expect(key.lift()).toBe("go");
  });

  it("asks each touch once: the last one says nothing about the next tap", () => {
    const key = show();
    key.down();
    expect(key.lift()).toBe("go");
    key.says({ what: "1:500" });
    later(AIM_MS);
    expect(key.lift()).toBe("go");
  });

  it("stops saying a tap was missed once the key says something else", () => {
    const key = show();
    key.says({ what: "1:500" });
    expect(key.lift()).toBe("soon");
    expect(key.missed()).toBe(true);
    key.says({ what: "1:600" });
    expect(key.missed()).toBe(false);
    // Nor when it is back where it was.
    key.says({ what: "1:500" });
    expect(key.missed()).toBe(false);
  });

  it("forgets a missed tap once anything else is sent: that is what there is to say", () => {
    const key = show();
    key.says({ what: "1:500" });
    expect(key.lift()).toBe("soon");
    key.says({ what: "1:500", busy: null });
    expect(key.missed()).toBe(true);
    key.says({ what: "1:500", busy: "resume" });
    expect(key.missed()).toBe(false);
    key.says({ what: "1:500", busy: null });
    expect(key.missed()).toBe(false);
  });
});

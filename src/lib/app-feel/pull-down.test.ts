import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AWAY, BELOW, closes, DOWN_MS, follow, leaning, putAway, REST, tappedTwice } from "../../../mobile/src/ui/pull-down";

describe("a sheet that is let go of", () => {
  it("closes when it was pulled far enough, or thrown", () => {
    expect(closes(89, 0, 600)).toBe(false);
    expect(closes(91, 0, 600)).toBe(true);
    expect(closes(30, 400, 600)).toBe(false);
    expect(closes(30, 600, 600)).toBe(true);
    // A touch that shook is not a throw.
    expect(closes(10, 3000, 600)).toBe(false);
  });

  it("stays when it was on its way back up", () => {
    expect(closes(300, -250, 600)).toBe(false);
    expect(closes(300, -100, 600)).toBe(true);
  });

  it("needs less of a low one", () => {
    expect(closes(70, 0, 180)).toBe(true);
    expect(closes(50, 0, 180)).toBe(false);
  });
});

describe("a sheet while a finger goes back", () => {
  it("leans at once, and never looks closed", () => {
    expect(leaning(0)).toBe(0);
    expect(leaning(0.3)).toBeGreaterThan(0.05);
    expect(leaning(1)).toBeCloseTo(0.16);
    // A phone may say a little less than nothing, or more than all.
    expect([leaning(-0.2), leaning(1.4)]).toEqual([0, leaning(1)]);
  });
});

/** Where a spring that does not bounce is after `ms`, from 0 to `to`. */
const after = (ms: number, { stiffness }: { stiffness: number }, to = 1) => {
  const t = (Math.sqrt(stiffness) * ms) / 1000;
  return to * (1 - (1 + t) * Math.exp(-t));
};

describe("the springs", () => {
  it("do not bounce, and are at rest in about 300 ms", () => {
    for (const s of [REST, AWAY]) expect(s.damping ** 2).toBe(4 * s.stiffness * s.mass);
    expect(after(300, REST)).toBeGreaterThan(0.98);
  });

  it("have a closing sheet out of sight before its window goes", () => {
    expect(after(DOWN_MS - 20, AWAY, BELOW)).toBeGreaterThan(1);
  });
});

/** What the component's effect does: anew whenever `open` or `there` changed. */
function sheet(downMs = DOWN_MS) {
  let open = false;
  let there = false;
  let cancel: (() => void) | undefined;
  const seen: boolean[] = [];
  const run = () => {
    cancel?.();
    cancel = follow(open, there, (now) => {
      there = now;
      seen.push(now);
      run();
    }, downMs);
  };
  return {
    set: (to: boolean) => {
      if (to === open) return;
      open = to;
      run();
    },
    get there() { return there; },
    get open() { return open; },
    seen,
  };
}

describe("the window of a sheet", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("comes after what changed with it was drawn, and goes when the sheet is down", () => {
    const s = sheet();
    s.set(true);
    vi.advanceTimersByTime(16);
    expect(s.there).toBe(false);
    vi.advanceTimersByTime(20);
    expect(s.there).toBe(true);
    s.set(false);
    vi.advanceTimersByTime(DOWN_MS - 1);
    expect(s.there).toBe(true);
    vi.advanceTimersByTime(1);
    expect(s.there).toBe(false);
  });

  it("never comes for one that closed before it was there", () => {
    const s = sheet();
    s.set(true);
    vi.advanceTimersByTime(16);
    s.set(false);
    vi.advanceTimersByTime(1000);
    expect(s.seen).toEqual([]);
  });

  it("stays for one that opens again on its way down", () => {
    const s = sheet();
    s.set(true);
    vi.advanceTimersByTime(100);
    s.set(false);
    vi.advanceTimersByTime(DOWN_MS / 2);
    s.set(true);
    vi.advanceTimersByTime(1000);
    expect(s.seen).toEqual([true]);
  });

  it("is where `open` wants it soon after, whatever came before", () => {
    // Every way to open and close six times, with a short, a middling and a long wait.
    const waits = [0, 17, 90, 400];
    for (let n = 0; n < waits.length ** 6; n += 1) {
      const s = sheet();
      for (let i = 0, left = n; i < 6; i += 1, left = Math.floor(left / waits.length)) {
        s.set(!s.open);
        vi.advanceTimersByTime(waits[left % waits.length]!);
      }
      const last = n % 2 === 0;
      s.set(last);
      vi.advanceTimersByTime(DOWN_MS + 40);
      expect(s.there, `way ${n}`).toBe(last);
      expect(vi.getTimerCount()).toBe(0);
    }
  });
});

describe("a message pushed away", () => {
  it("goes up or to the side it was pushed to", () => {
    expect(putAway(3, -40, 0, -100)).toBe("up");
    expect(putAway(3, -10, 0, -900)).toBe("up");
    expect(putAway(-120, 5, 0, 0)).toBe("left");
    expect(putAway(40, 5, 900, 0)).toBe("right");
  });

  it("comes back when it was let go early, or brought back", () => {
    expect(putAway(3, -10, 0, -100)).toBeNull();
    expect(putAway(3, -40, 0, 400)).toBeNull();
    expect(putAway(40, 5, 100, 0)).toBeNull();
    expect(putAway(-120, 5, 400, 0)).toBeNull();
    expect(putAway(0, 0, 0, 0)).toBeNull();
    expect(putAway(0, 11, 0, 900)).toBeNull();
  });
});

describe("two quick taps on what opens a page", () => {
  it("open it once", () => {
    expect(tappedTwice("/teams/a", 1000)).toBe(false);
    expect(tappedTwice("/teams/a", 1200)).toBe(true);
    // Counted from the tap that opened it.
    expect(tappedTwice("/teams/a", 1501)).toBe(false);
  });

  it("open another page, and the same one later", () => {
    expect(tappedTwice("/teams/b", 1600)).toBe(false);
    expect(tappedTwice("/teams/a", 1700)).toBe(false);
    expect(tappedTwice("/teams/a", 9000)).toBe(false);
    // The phone's clock was set back.
    expect(tappedTwice("/teams/a", 3000)).toBe(false);
  });
});

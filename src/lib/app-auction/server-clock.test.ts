import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let clock: typeof import("../../../mobile/src/auction/server-clock");
let signals: typeof import("../../../mobile/src/bridge/signals");
beforeEach(async () => {
  vi.resetModules();
  signals = await import("../../../mobile/src/bridge/signals");
  clock = await import("../../../mobile/src/auction/server-clock");
});

const NOON = Date.parse("2026-12-24T12:00:00.000Z");

describe("what the server's words say of its clock", () => {
  /** Asked and answered over a line that takes `there` and `back`, by a phone that is `fast` by so much. */
  const answer = (fast: number, there: number, back: number) => clock.byAnswer(NOON + there, NOON + fast, NOON + fast + there + back);
  /** The seconds a phone shows when it is noon, of a clock that ends at `deadline`. */
  const left = (fast: number, ahead: { least: number } | null) => Math.ceil((NOON + 20_000 - (NOON + fast + ahead!.least)) / 1_000);

  it("gives a phone that is 5 s fast and one that is 5 s slow the same seconds", () => {
    expect(left(5_000, answer(5_000, 60, 40))).toBe(21);
    expect(left(-5_000, answer(-5_000, 60, 40))).toBe(21);
    expect(left(0, { least: 0 })).toBe(20);
    // Never fewer than there are: nobody is told too early that the time is up.
    expect(answer(5_000, 60, 40)).toEqual({ least: -5_040, most: -4_940 });
  });

  it("takes nothing from what a quick answer gave when the next one needs three seconds", () => {
    const quick = answer(5_000, 60, 40)!;
    expect(clock.together(quick, answer(5_000, 1_000, 2_000)!)).toEqual(quick);
    // The other way round the quick one makes it better.
    expect(clock.together(answer(5_000, 1_000, 2_000), quick)).toEqual(quick);
  });

  it("does not take a first document of ten minutes ago for now", () => {
    const old = clock.byChange(NOON - 600_000, NOON);
    expect(clock.together(null, old)).toBeNull();
    const known = answer(0, 60, 40)!;
    expect(clock.together(known, old)).toEqual(known);
  });

  it("is made better by a change that came quicker than the answer", () => {
    const slow = answer(0, 1_000, 2_000)!;
    expect(clock.together(slow, clock.byChange(NOON, NOON + 150))).toEqual({ least: -150, most: 1_000 });
  });

  it("has no use for an answer that waited in a phone that slept, or without a time", () => {
    expect(clock.byAnswer(NOON, NOON, NOON + 3_600_000)).toBeNull();
    expect(clock.byAnswer(NaN, NOON, NOON + 50)).toBeNull();
    // The phone's clock was set back while the answer was on its way.
    expect(clock.byAnswer(NOON, NOON, NOON - 5_000)).toBeNull();
  });

  it("begins anew once the phone's clock was set", () => {
    const fast = answer(5_000, 60, 40)!;
    const right = answer(0, 60, 40)!;
    expect(clock.together(fast, right)).toEqual(right);
    expect(clock.together(right, fast)).toEqual(fast);
    // A change alone shows it where the clock went back.
    expect(clock.together(fast, clock.byChange(NOON, NOON + 80))).toEqual({ least: -80, most: Infinity });
  });

  it("asks again soon while it is not known to a second, and then rarely", () => {
    const near = { least: -60, most: 40 };
    const rough = { least: -2_000, most: 1_000 };
    expect(clock.askAgainMs(near, 1)).toBe(600_000);
    expect([1, 2, 3, 9].map((n) => clock.askAgainMs(null, n))).toEqual([1_000, 2_000, 4_000, 60_000]);
    expect(clock.askAgainMs(rough, 1)).toBe(1_000);
  });
});

describe("asking the server for its time", () => {
  /** Questions on their way: each is answered by the test, or never. */
  let asked: { give: (time?: string) => void; signal: AbortSignal }[] = [];
  const phone = { online: true, hidden: false };
  const changed = vi.fn();
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const say = async (type: string, to: Partial<typeof phone>) => { Object.assign(phone, to); signals.send(type); await pass(0); };
  /** After `took`, with what the server's clock says then: 5 s behind this phone's. */
  const reply = async (took = 100) => { await pass(took); asked.at(-1)!.give(new Date(Date.now() - 5_000).toISOString()); await pass(0); };

  beforeEach(() => {
    vi.useFakeTimers({ now: NOON });
    asked = [];
    changed.mockClear();
    Object.assign(phone, { online: true, hidden: false });
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => phone.online);
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (phone.hidden ? "hidden" : "visible"));
    vi.stubGlobal("fetch", (path: string, { signal }: { signal: AbortSignal }) => {
      expect(path).toBe("/api/health");
      return new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("given up")));
        asked.push({ signal, give: (timestamp) => resolve({ json: async () => ({ timestamp }) }) });
      });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("happens at once, and then only now and then", async () => {
    expect(clock.serverAhead()).toBeNull();
    const stop = clock.watchServerClock(changed);
    expect(asked).toHaveLength(1);
    await reply();
    expect(clock.serverAhead()).toBe(-5_000);
    expect(changed).toHaveBeenCalledTimes(1);
    await pass(599_999);
    expect(asked).toHaveLength(1);
    await pass(1);
    expect(asked).toHaveLength(2);
    stop();
    await reply();
    await pass(3_600_000);
    expect(asked).toHaveLength(2);
  });

  it("asks a second time where the first answer was slow: that one goes over an open connection", async () => {
    clock.watchServerClock(changed);
    await reply(3_000);
    await pass(1_000);
    expect(asked).toHaveLength(2);
    await reply(80);
    await pass(60_000);
    expect(asked).toHaveLength(2);
  });

  it("gives up one that gets no answer, and asks again later and later", async () => {
    clock.watchServerClock(changed);
    await pass(8_000);
    expect(asked[0]!.signal.aborted).toBe(true);
    await pass(1_000);
    expect(asked).toHaveLength(2);
    await pass(8_000 + 1_999);
    expect(asked).toHaveLength(2);
    await pass(1);
    expect(asked).toHaveLength(3);
    expect(changed).not.toHaveBeenCalled();
  });

  it("asks nothing in the background or without a network, and at once when that is over", async () => {
    clock.watchServerClock(changed);
    await reply();
    await say("visibilitychange", { hidden: true });
    await pass(3_600_000);
    expect(asked).toHaveLength(1);
    await say("visibilitychange", { hidden: false });
    expect(asked).toHaveLength(2);
    await reply();
    await say("offline", { online: false });
    await pass(3_600_000);
    expect(asked).toHaveLength(2);
    await say("online", { online: true });
    expect(asked).toHaveLength(3);
  });

  it("asks when a change seems to come very late: the phone's clock may have been set forward", async () => {
    clock.watchServerClock(changed);
    await reply();
    await pass(60_000);
    // The server's clock is 5 s behind: this one was quick, and that one slow.
    const change = (ago: number) => clock.heardChange(new Date(Date.now() - 5_000 - ago).toISOString());
    change(80);
    change(4_000);
    expect(asked).toHaveLength(1);
    vi.setSystemTime(Date.now() + 30_000);
    clock.heardChange(new Date(Date.now() - 35_080).toISOString());
    expect(asked).toHaveLength(2);
    asked[1]!.give(new Date(Date.now() - 35_000).toISOString());
    await pass(0);
    expect(clock.serverAhead()).toBe(-35_000);
    // On a slow line they all come late: it is not asked about each.
    await pass(14_000);
    clock.heardChange(new Date(Date.now() - 42_000).toISOString());
    expect(asked).toHaveLength(2);
    await pass(2_000);
    clock.heardChange(new Date(Date.now() - 42_000).toISOString());
    expect(asked).toHaveLength(3);
  });

  it("learns from each change, but not before the server has answered", async () => {
    clock.watchServerClock(changed);
    clock.heardChange(new Date(NOON - 600_000).toISOString());
    expect(clock.serverAhead()).toBeNull();
    await pass(100);
    // The way back took all of this one's time.
    asked[0]!.give(new Date(NOON - 5_000).toISOString());
    await pass(0);
    expect(clock.serverAhead()).toBe(-5_100);
    clock.heardChange(new Date(Date.now() - 5_020).toISOString());
    expect(clock.serverAhead()).toBe(-5_020);
    clock.heardChange("");
    expect(clock.serverAhead()).toBe(-5_020);
    expect(changed).toHaveBeenCalledTimes(2);
  });
});

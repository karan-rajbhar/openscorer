import { beforeEach, describe, expect, it } from "vitest";
import {
  FORGET_MS,
  IDLE_LIMITS_MS,
  initialKeeper,
  isSlowWake,
  loadKeeper,
  onRoundTrip,
  noteRoundTrip,
  passed,
  saveKeeper,
  wokeSlowly,
} from "./connection-keeper";

const [SHORTEST, NINE, TWENTY_FIVE, LONGEST] = IDLE_LIMITS_MS;

describe("how long a connection may sit idle, found for the network in use", () => {
  it("starts short and lengthens each time a gap that long proved fine", () => {
    let k = initialKeeper();
    expect(k.limit).toBe(NINE);
    k = passed(k, NINE);
    expect(k.limit).toBe(NINE);
    k = passed(k, NINE);
    expect(k.limit).toBe(TWENTY_FIVE);
    k = passed(passed(k, TWENTY_FIVE), TWENTY_FIVE);
    expect(k.limit).toBe(LONGEST);
    // Nothing longer to try: a healthy network costs a touch a minute at most.
    k = passed(passed(passed(k, LONGEST), LONGEST), LONGEST);
    expect(k.limit).toBe(LONGEST);
  });

  it("does not count a touch sent before the gap was up as proof", () => {
    const k = passed(passed(initialKeeper(), 2_000), 3_000);
    expect(k).toEqual(initialKeeper());
  });

  it("shortens to below a gap that woke slowly, and does not try that long again for a while", () => {
    let k = passed(passed(initialKeeper(), NINE), NINE);
    expect(k.limit).toBe(TWENTY_FIVE);
    k = wokeSlowly(k, 25_200);
    expect(k.limit).toBe(NINE);
    for (let i = 0; i < 6; i++) k = passed(k, NINE);
    expect(k.limit).toBe(NINE);
  });

  it("tries the longer gap again once the slow wake is half an hour old: one slow answer is not the network for the day", () => {
    const T = 1_800_000_000_000;
    const MINUTE = 60_000;
    // A single slow answer after six seconds of quiet (a weak moment, not
    // a dropped connection) cuts the gap to the shortest...
    let k = wokeSlowly(initialKeeper(), 6_000, T);
    expect(k.limit).toBe(SHORTEST);
    // ...where it stays while that is believed...
    for (let i = 0; i < 4; i++) k = passed(k, SHORTEST, T + 10 * MINUTE);
    expect(k.limit).toBe(SHORTEST);
    // ...and no longer than that: it was sending a request every four
    // seconds for the rest of the day.
    k = passed(passed(k, SHORTEST, T + 31 * MINUTE), SHORTEST, T + 31 * MINUTE);
    expect(k.limit).toBe(NINE);
    expect(FORGET_MS).toBe(30 * MINUTE);
  });

  it("believes a gap that fails again for twice as long each time", () => {
    const T = 1_800_000_000_000;
    const MINUTE = 60_000;
    // A network that really drops a connection idle for nine seconds.
    let k = wokeSlowly(initialKeeper(), 9_100, T);
    const climb = (state: typeof k, at: number) =>
      passed(passed(state, SHORTEST, at), SHORTEST, at);
    k = climb(k, T + 31 * MINUTE);
    expect(k.limit).toBe(NINE);
    // It fails again: believed for an hour now, not half.
    k = wokeSlowly(k, 9_100, T + 32 * MINUTE);
    expect(k.limit).toBe(SHORTEST);
    expect(climb(k, T + 32 * MINUTE + 59 * MINUTE).limit).toBe(SHORTEST);
    expect(climb(k, T + 32 * MINUTE + 61 * MINUTE).limit).toBe(NINE);
  });

  it("goes to the shortest gap when even a short one wakes slowly", () => {
    const k = wokeSlowly(initialKeeper(), 9_100);
    expect(k.limit).toBe(SHORTEST);
    expect(wokeSlowly(k, 4_050).limit).toBe(SHORTEST);
  });

  it("keeps its limit when a much longer gap fails (the phone was put down)", () => {
    const k = wokeSlowly(initialKeeper(), 120_000);
    // Two minutes idle is too long; nine seconds has not failed.
    expect(k.limit).toBe(NINE);
    // And it may still lengthen, up to what did fail.
    const later = [
      NINE,
      NINE,
      TWENTY_FIVE,
      TWENTY_FIVE,
      LONGEST,
      LONGEST,
    ].reduce((state, gap) => passed(state, gap), k);
    expect(later.limit).toBe(LONGEST);
  });
});

describe("telling a path that had to wake from one that is slow anyway", () => {
  it("is a slow wake when the next request, right behind it, is quick", () => {
    expect(isSlowWake({ idleMs: 20_000, tookMs: 9_800 }, 180)).toBe(true);
  });

  it("is not when the next one is slow too (a weak signal all along)", () => {
    expect(isSlowWake({ idleMs: 20_000, tookMs: 4_400 }, 4_100)).toBe(false);
  });

  it("is not for an answer that was only a little late: a radio waking, a busy moment", () => {
    // Dropped connections cost four seconds and more; a second or two is
    // an ordinary phone network, and no reason to touch it every 4 s.
    expect(isSlowWake({ idleMs: 20_000, tookMs: 1_800 }, 150)).toBe(false);
    expect(isSlowWake({ idleMs: 20_000, tookMs: 2_600 }, 150)).toBe(true);
  });

  it("is not for a quick answer, or one that followed no gap", () => {
    expect(isSlowWake({ idleMs: 20_000, tookMs: 400 }, 150)).toBe(false);
    expect(isSlowWake({ idleMs: 500, tookMs: 6_000 }, 150)).toBe(false);
  });
});

describe("what was found is kept for the day, for the same kind of network", () => {
  const NOW = 1_800_000_000_000;
  const HOUR = 60 * 60 * 1000;

  beforeEach(() => localStorage.clear());

  it("starts from it within twelve hours", () => {
    const found = wokeSlowly(initialKeeper(), 9_100);
    saveKeeper(found, "cellular", NOW);
    expect(loadKeeper("cellular", NOW + 3 * HOUR)).toEqual(found);
  });

  it("starts afresh after that, on another kind of network, or from a bad record", () => {
    saveKeeper(wokeSlowly(initialKeeper(), 9_100), "cellular", NOW);
    expect(loadKeeper("cellular", NOW + 13 * HOUR)).toEqual(initialKeeper());
    expect(loadKeeper("wifi", NOW + HOUR)).toEqual(initialKeeper());
    localStorage.setItem("cric_idle_limit", "{not json");
    expect(loadKeeper("cellular", NOW)).toEqual(initialKeeper());
    localStorage.setItem(
      "cric_idle_limit",
      JSON.stringify({
        limit: 7,
        failedAt: null,
        passes: 0,
        net: "cellular",
        at: NOW,
      }),
    );
    expect(loadKeeper("cellular", NOW)).toEqual(initialKeeper());
  });
});

describe("round trips to the server, told to whoever keeps the connection", () => {
  it("passes each one on, until told to stop", () => {
    const seen: number[] = [];
    const stop = onRoundTrip((trip) =>
      seen.push(trip.endedAt - trip.startedAt),
    );
    noteRoundTrip(1_000, 1_250);
    stop();
    noteRoundTrip(2_000, 2_900);
    expect(seen).toEqual([250]);
  });
});

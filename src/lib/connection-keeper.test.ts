import { beforeEach, describe, expect, it } from "vitest";
import {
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

  it("shortens to below a gap that woke slowly, and never tries that long again", () => {
    let k = passed(passed(initialKeeper(), NINE), NINE);
    expect(k.limit).toBe(TWENTY_FIVE);
    k = wokeSlowly(k, 25_200);
    expect(k.limit).toBe(NINE);
    for (let i = 0; i < 6; i++) k = passed(k, NINE);
    expect(k.limit).toBe(NINE);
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
    expect(isSlowWake({ idleMs: 20_000, tookMs: 2_400 }, 2_100)).toBe(false);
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

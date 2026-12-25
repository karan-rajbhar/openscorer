import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerClock } from "./clock";

const NOW = 1_800_000_000_000;
const S = 1000;
const HOUR = 3600 * S;

/** What the clock says is late by, in seconds. */
const behind = (clock: ServerClock) => (Date.now() - clock.now()) / S;

describe("the server's clock on this device", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
  afterEach(() => void vi.useRealTimers());

  it("goes by the time the page was made at, and by the device's without one", () => {
    const clock = new ServerClock(NOW - 5 * S);
    expect(clock.now()).toBe(NOW - 5 * S);
    vi.setSystemTime(NOW + 60 * S);
    expect(clock.now()).toBe(NOW + 55 * S);
    expect(new ServerClock().now()).toBe(NOW + 60 * S);
  });

  it("is never before something the server has written down", () => {
    const clock = new ServerClock(NOW - 5 * S);
    clock.notBefore(NOW - 1 * S);
    expect(behind(clock)).toBe(1);
    clock.notBefore(NOW - 60 * S);
    expect(behind(clock)).toBe(1);
    expect(clock.hears(NOW + 2 * S)).toBe(false);
    expect(behind(clock)).toBe(-2);
  });

  it("goes back when the device's own was put forward: every row would be old", () => {
    const clock = new ServerClock(NOW);
    clock.now();
    // Set right by an hour while the page is open.
    vi.setSystemTime(NOW + HOUR);
    expect([1, 2, 3].map((n) => clock.hears(NOW + n * S))).toEqual([false, false, true]);
    expect(clock.now()).toBe(NOW + 3 * S);
  });

  it("learns nothing from a row it has heard already: a listener that came back", () => {
    const clock = new ServerClock(NOW);
    clock.now();
    vi.setSystemTime(NOW + 100 * S);
    expect([1, 2, 3, 4].map(() => clock.hears(NOW))).toEqual([false, false, false, false]);
    expect(behind(clock)).toBe(0);
  });

  it("knows how long rows are held back (?delay=), but for the first", () => {
    const clock = new ServerClock(NOW);
    clock.hears(NOW - 1 * S, 60 * S);
    expect(behind(clock)).toBe(0);
    vi.setSystemTime(NOW + 100 * S);
    expect([30, 35, 40].map((at) => clock.hears(NOW + at * S, 60 * S))).toEqual([false, false, false]);
    expect(behind(clock)).toBe(0);
  });

  it("does not mind rows that came late: a page without a signal", () => {
    const clock = new ServerClock(NOW);
    clock.now();
    vi.setSystemTime(NOW + 100 * S);
    expect([clock.hears(NOW), clock.hears(NOW + 40 * S), clock.hears(NOW + 99 * S), clock.hears(NOW + 60 * S)]).toEqual([false, false, false, false]);
    expect(behind(clock)).toBe(0);
  });
});

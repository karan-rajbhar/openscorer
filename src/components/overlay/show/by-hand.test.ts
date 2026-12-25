import { describe, expect, it } from "vitest";
import { DEMO_MATCH_DETAILS, DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import { applyOverlayPatch, overlayPatchOf, type OverlayCommandInput, type OverlayStateDoc } from "~/lib/overlay-state";
import { announcedAt, byHandAt, leftByHand } from "./by-hand";
import type { ShowInput, Turn } from "./types";

const NOW = 1_800_000_000_000;
const S = 1000;

/** The stored state after commands, each sent so many seconds after NOW. */
function sent(...commands: Array<[seconds: number, OverlayCommandInput]>): OverlayStateDoc {
  let doc: OverlayStateDoc | null = null;
  for (const [s, cmd] of commands) {
    const at = NOW + s * S;
    doc = applyOverlayPatch(doc, overlayPatchOf(cmd, at)!, null, at);
  }
  return doc!;
}
const input = (doc: OverlayStateDoc | null, over: Partial<ShowInput> = {}): ShowInput => ({
  state: { ...DEMO_MATCH_STATE, events: [], updated_at: null, last_change_at: null },
  match: DEMO_MATCH_DETAILS,
  doc,
  snapshots: null,
  ballsPerOver: 6,
  delayMs: 0,
  ...over,
});
const strap = (type: string, seconds: number) =>
  ({ type: "SHOW_STRAP", strap: { id: "s", type, title: "Hello", durationMs: seconds * S } }) as OverlayCommandInput;
const turn = (from: number, until: number, put: Turn["put"] = { kind: "view", view: "2" }): Turn => ({
  id: "t",
  rule: "break_cards",
  from: NOW + from * S,
  until: NOW + until * S,
  put,
});
/** What is left of a turn, in seconds after NOW. */
const left = (t: Turn, i: ShowInput) => {
  const is = leftByHand(t, i);
  return is && [(is.from - NOW) / S, (is.until - NOW) / S];
};

describe("what the producer has up", () => {
  it("is a full picture, or a lower third, while it lasts", () => {
    const doc = sent([0, { type: "SHOW_CARD", card: "scorecard", durationMs: 10 * S }]);
    expect(byHandAt(input(doc), NOW + 9 * S)).toEqual({ full: { kind: "card", card: "scorecard" }, third: null });
    expect(byHandAt(input(doc), NOW + 10 * S)).toEqual({ full: null, third: null });

    const message = sent([0, strap("custom", 8)]);
    expect(byHandAt(input(message), NOW + 7 * S).third).toMatchObject({ kind: "strap", strap: { title: "Hello" } });
    expect(byHandAt(input(message), NOW + 8 * S).third).toBeNull();
    expect(byHandAt(input(sent([0, { type: "SET_BROADCAST_VIEW", broadcastView: "16" }])), NOW).third).toEqual({ kind: "view", view: "16" });
  });

  it("is one of them, never both", () => {
    const doc = sent([0, strap("custom", -1)], [1, { type: "SET_BROADCAST_VIEW", broadcastView: "2" }]);
    expect(byHandAt(input(doc), NOW + 2 * S)).toEqual({ full: { kind: "view", view: "2" }, third: null });
  });

  it("is nothing when there is nothing to draw", () => {
    // The result's card before the end, the stand after a wicket.
    expect(byHandAt(input(sent([0, { type: "SHOW_CARD", card: "result" }])), NOW).full).toBeNull();
    const stand = sent([0, { type: "SHOW_STRAP", strap: { id: "s", type: "partnership", title: "", durationMs: -1 } }]);
    expect(byHandAt(input(stand), NOW).third).not.toBeNull();
    const out = { ...DEMO_MATCH_STATE, striker_name: null, partnership_runs: null };
    expect(byHandAt(input(stand, { state: out }), NOW).third).toBeNull();
    // Without the match nobody can say: it counts.
    expect(byHandAt(input(sent([0, { type: "SHOW_CARD", card: "playing_xi" }]), { match: undefined }), NOW).full).not.toBeNull();
  });
});

describe("a break the producer announced", () => {
  it("is one left up, with no ball since", () => {
    const drinks = sent([0, strap("drinks", -1)]);
    expect(announcedAt(input(drinks))).toBe(NOW);
    expect(announcedAt(input(sent([0, strap("drinks", 8)])))).toBeNull();
    expect(announcedAt(input(sent([0, strap("custom", -1)])))).toBeNull();
    expect(announcedAt(input(sent([0, { type: "SET_BROADCAST_VIEW", broadcastView: "28" }])))).toBe(NOW);

    const ballAt = (s: number) => ({ ...DEMO_MATCH_STATE, last_change_at: new Date(NOW + s * S).toISOString() });
    // The scorer was still writing down the last ball.
    expect(announcedAt(input(drinks, { state: ballAt(12) }))).toBe(NOW);
    // Forgotten: play goes on under it.
    expect(announcedAt(input(drinks, { state: ballAt(60) }))).toBeNull();
  });
});

describe("a turn of the show and the producer's own", () => {
  it("is cut short by it, and does not come back", () => {
    expect(left(turn(0, 15), input(sent([4, strap("custom", 6)])))).toEqual([0, 4]);
    expect(left(turn(0, 15), input(sent([4, { type: "SHOW_CARD", card: "scorecard" }])))).toEqual([0, 4]);
  });

  it("waits for it a little, and else is left out", () => {
    const doc = sent([-3, strap("custom", 8)]);
    expect(left(turn(0, 15), input(doc))).toEqual([5, 15]);
    // Too little of it left, and too long to wait.
    expect(left(turn(0, 9), input(doc))).toBeNull();
    expect(left(turn(0, 40), input(sent([-3, strap("custom", 20)])))).toBeNull();
    expect(left(turn(0, 40), input(sent([-3, strap("custom", -1)])))).toBeNull();
    // Before it and after it nothing changes.
    expect(left(turn(-20, -5), input(doc))).toEqual([-20, -5]);
    expect(left(turn(5, 20), input(doc))).toEqual([5, 20]);
  });

  it("stands beside an announced break: that is seen for a while, then between the cards", () => {
    const rain = sent([0, strap("rain_delay", -1)]);
    expect(left(turn(-5, 10), input(rain))).toEqual([-5, 0]);
    expect(left(turn(15, 30), input(rain))).toEqual([15, 30]);
    // The notice has the lower third for itself.
    expect(left(turn(30, 45, { kind: "strap", strap: { id: "t", type: "target", title: "" } }), input(rain))).toBeNull();
  });

  it("goes with what takes off its place, and only that turn", () => {
    const third: Turn["put"] = { kind: "view", view: "16" };
    const off = (cmd: OverlayCommandInput) => input(sent([4, cmd]));
    expect(left(turn(0, 15), off({ type: "HIDE_CARD" }))).toEqual([0, 4]);
    expect(left(turn(0, 15), off({ type: "SET_BROADCAST_VIEW", broadcastView: null }))).toEqual([0, 4]);
    expect(left(turn(0, 15), off({ type: "HIDE_STRAP" }))).toEqual([0, 15]);
    expect(left(turn(0, 15, third), off({ type: "HIDE_STRAP" }))).toEqual([0, 4]);
    expect(left(turn(0, 15, third), off({ type: "HIDE_CARD" }))).toEqual([0, 15]);
    expect(left(turn(0, 15), off({ type: "PANIC_CLEAR" }))).toEqual([0, 4]);
    expect(left(turn(5, 20), off({ type: "PANIC_CLEAR" }))).toEqual([5, 20]);
  });

  it("with ?delay= goes with what was taken off where there is none", () => {
    // Seen there from 0 to 15, here from 30 to 45: taken off at 4.
    const doc = sent([4, { type: "PANIC_CLEAR" }]);
    expect(left(turn(30, 45), input(doc, { delayMs: 30 * S }))).toBeNull();
    expect(left(turn(60, 75), input(doc, { delayMs: 30 * S }))).toEqual([60, 75]);
  });
});

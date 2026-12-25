import { describe, expect, it } from "vitest";
import { AT_THE_GROUND, leftOn, lookOf, noticeOn, showNotice } from "../../../mobile/src/streams/on-air";
import { DEFAULT_OVERLAY_THEME, OVERLAY_THEMES } from "~/components/overlay/overlay-themes";
import { asSent } from "~/lib/overlay/as-sent";
import { testLine } from "~/lib/overlay/desk";
import { applyOverlayPatch, overlayPatchOf, strapOnAir, type OverlayStateDoc } from "~/lib/overlay-state";

const after = (doc: OverlayStateDoc | null, command: Parameters<typeof overlayPatchOf>[0], now = 1_000) => applyOverlayPatch(doc, overlayPatchOf(command, now)!, "x", now);

describe("what is on its way to the picture", () => {
  const [theirs, mine] = [DEFAULT_OVERLAY_THEME, OVERLAY_THEMES.find((t) => t.id !== DEFAULT_OVERLAY_THEME)!.id];
  const tap = { command: { type: "SET_THEME", theme: mine }, at: 1_000, seen: 0 } as const;

  it("shows at once, until it is refused", () => {
    expect(lookOf(asSent(null, null))).toBe(DEFAULT_OVERLAY_THEME);
    expect(lookOf(asSent(null, { ...tap, status: "sending" }))).toBe(mine);
    expect(lookOf(asSent(null, { ...tap, status: "sent" }))).toBe(mine);
    expect(lookOf(asSent(null, { ...tap, status: "failed" }))).toBe(DEFAULT_OVERLAY_THEME);
  });

  it("gives way to what is there, which somebody else may have changed since", () => {
    const doc = after(null, { type: "SET_THEME", theme: theirs });
    expect(lookOf(asSent(doc, { ...tap, status: "on_air" }))).toBe(theirs);
    // Stored, and somebody else was right behind it: what came after the tap counts.
    expect(lookOf(asSent(doc, { ...tap, status: "sent" }))).toBe(theirs);
    expect(lookOf(asSent(doc, { ...tap, status: "sent", seen: doc.version }))).toBe(mine);
    expect(lookOf(asSent(doc, { ...tap, status: "sending" }))).toBe(mine);
  });

  it("has those with it that wait for their turn", () => {
    const waiting = [{ command: { type: "SET_LAYOUT", layout: "top" }, at: 1_000 }] as const;
    expect(asSent(null, { ...tap, status: "sending" }, { waiting })?.scene).toMatchObject({ theme: mine, layout: "top" });
    expect(asSent(null, { ...tap, status: "failed" }, { waiting })?.scene).toEqual({ layout: "top" });
  });

  it("goes by the time of the tap on the server's clock, a line that is there for some seconds", () => {
    const sent = asSent(null, { status: "sent", command: testLine(), at: 100_000, seen: 0 }, { ahead: 400_000 });
    expect(strapOnAir(sent, 501_000)).toMatchObject({ badge: "Test" });
    expect(strapOnAir(sent, 560_000)).toBeNull();
  });
});

describe("what the stream says during the match", () => {
  it("stays until somebody takes it off: a drinks break lasts for minutes", () => {
    const on = after(null, showNotice("drinks"));
    expect(noticeOn(on)).toMatchObject({ type: "drinks" });
    // Hours later, too. What it says there comes from the picture, with the score.
    expect(strapOnAir(on, 9_000_000)).toMatchObject({ title: "" });
    expect(noticeOn(after(on, { type: "HIDE_STRAP" }))).toBeNull();
    expect(noticeOn(after(on, { type: "PANIC_CLEAR" }))).toBeNull();
    expect(noticeOn(null)).toBeNull();
  });

  it("offers what a scorer needs at the ground, in the words of the control room", () => {
    expect(AT_THE_GROUND).toEqual([{ type: "drinks", label: "Drinks break" }, { type: "rain_delay", label: "Rain has stopped play" }]);
  });

  it("is one thing at a time, or your own words", () => {
    const on = after(after(null, showNotice("rain_delay")), showNotice("custom", " Play resumes at 3:30 "));
    expect(noticeOn(on)).toMatchObject({ type: "custom", title: "Play resumes at 3:30" });
  });

  it("can still be taken off when the match ends under it", () => {
    expect(leftOn(null)).toBe(false);
    expect(leftOn(after(null, testLine()))).toBe(false);
    expect(leftOn(after(null, showNotice("rain_delay")))).toBe(true);
    const held = after(null, { type: "SET_HOLD", hold: "card" });
    expect(leftOn(held)).toBe(true);
    expect(leftOn(after(held, { type: "SET_HOLD", hold: null }))).toBe(false);
  });

  it("is not what goes by itself after some seconds", () => {
    expect(noticeOn(after(null, { type: "SHOW_STRAP", strap: { id: "s", type: "batsman", title: "", durationMs: 8000 } }))).toBeNull();
    expect(noticeOn(after(null, { type: "SHOW_STRAP", strap: { id: "s", type: "batsman", title: "" } }))).toBeNull();
    expect(noticeOn(after(null, testLine()))).toBeNull();
  });
});

it("a stream stored with a look that is gone is in one there is", () => {
  // As it is stored, untouched since. The page finds its name among the looks there are.
  const stored = { ...after(null, { type: "HIDE_STRAP" }), scene: { theme: "hundred-ball" } };
  expect(OVERLAY_THEMES.map((t) => t.id)).toContain(lookOf(stored));
});

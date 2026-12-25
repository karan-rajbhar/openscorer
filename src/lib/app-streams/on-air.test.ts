import { describe, expect, it } from "vitest";
import { asSent, AT_THE_GROUND, byThemselves, leftOn, lookOf, noticeOn, showNotice, sponsorsRow, switchThem, TEST_SAYS, TEST_SECONDS, testLine } from "../../../mobile/src/streams/on-air";
import type { Sponsor } from "~/lib/firebase/types";
import { applyOverlayPatch, overlayPatchOf, strapOnAir, type OverlayStateDoc } from "~/lib/overlay-state";

const after = (doc: OverlayStateDoc | null, command: Parameters<typeof overlayPatchOf>[0], now = 1_000) => applyOverlayPatch(doc, overlayPatchOf(command, now)!, "x", now);

describe("what is on its way to the picture", () => {
  const command = { type: "SET_THEME", theme: "world-event" } as const;

  it("shows at once, until it is refused", () => {
    expect(lookOf(asSent(null, null))).toBe("franchise-night");
    expect(lookOf(asSent(null, { status: "sending", command }))).toBe("world-event");
    expect(lookOf(asSent(null, { status: "sent", command }))).toBe("world-event");
    expect(lookOf(asSent(null, { status: "failed", command }))).toBe("franchise-night");
  });

  it("gives way to what is there, which somebody else may have changed since", () => {
    const doc = after(null, { type: "SET_THEME", theme: "summer-bash" });
    expect(lookOf(asSent(doc, { status: "on_air", command }))).toBe("summer-bash");
    // Stored, and somebody else was right behind it: what came after the tap counts.
    expect(lookOf(asSent(doc, { status: "sent", command }, 0))).toBe("summer-bash");
    expect(lookOf(asSent(doc, { status: "sent", command }, doc.version))).toBe("world-event");
    expect(lookOf(asSent(doc, { status: "sending", command }, 0))).toBe("world-event");
  });

  it("goes by the time of the tap, a line that is there for some seconds", () => {
    const sent = asSent(null, { status: "sent", command: testLine() }, 0, 500_000);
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

it("a stream stored with a look that is gone is in the one it is drawn in now", () => {
  // As it is stored, untouched since. The page finds its name among the looks there are.
  const stored = (theme: string) => ({ ...after(null, { type: "HIDE_STRAP" }), scene: { theme } });
  expect(["custom", "light", "hundred-ball"].map((id) => lookOf(stored(id)))).toEqual(["franchise-night", "world-event", "summer-bash"]);
});

describe("graphics by themselves", () => {
  it("are on where nobody chose", () => {
    expect(byThemselves(null)).toBe("all");
  });

  it("go off and on again, all of them", () => {
    const off = after(null, switchThem(null, false));
    expect(byThemselves(off)).toBe("none");
    expect(byThemselves(after(off, switchThem(off, true)))).toBe("all");
  });

  it("may be on in part, as somebody chose on the website", () => {
    const off = after(null, switchThem(null, false));
    const some = after(off, { type: "SET_AUTO", auto: { ...off.auto, sting_six: { on: true, seconds: 4 } } });
    expect(byThemselves(some)).toBe("some");
  });
});

it("a test stays for a minute, long enough to open the other app", () => {
  const doc = after(null, testLine(), 5_000);
  expect(TEST_SECONDS).toBe(60);
  expect(strapOnAir(doc, 5_000 + 59_000)).toMatchObject({ badge: "Test", title: TEST_SAYS });
  expect(strapOnAir(doc, 5_000 + 60_000)).toBeNull();
});

describe("the sponsors of a match's stream", () => {
  const one = (id: string, slots: Sponsor["slots"] = ["corner"]): Sponsor => ({ id, name: `Sponsor ${id}`, logo_url: `https://s/${id}.webp`, slots });
  const theirs = [one("a"), one("b", []), one("c")];
  const items = [{ id: "a", name: "Sponsor a", logoUrl: "https://s/a.webp" }, { id: "c", name: "Sponsor c", logoUrl: "https://s/c.webp" }];

  it("are not spoken of where there are none", () => {
    expect(sponsorsRow([], [])).toBeNull();
    expect(sponsorsRow([], [one("b", [])])).toBeNull();
  });

  it("are put there with a tap, those that show in the corner", () => {
    expect(sponsorsRow([], theirs)).toEqual({ note: "Not on the picture yet. Tap to put them there.", put: items });
  });

  it("need nothing more once they are there", () => {
    // As they come back from the match.
    const on = after(null, { type: "SET_SPONSORS", sponsors: items }).scene.sponsors!;
    expect(sponsorsRow(on, theirs)).toEqual({ note: "2 logos take turns in the corner", put: null });
    expect(sponsorsRow(on.slice(0, 1), theirs.slice(0, 1))).toEqual({ note: "1 logo in the corner", put: null });
  });

  it("are brought up to date with a tap when the list has changed", () => {
    const stale = "Not as they are now. Tap to bring them up to date.";
    expect(sponsorsRow(items, [theirs[2]!, theirs[0]!])).toEqual({ note: stale, put: [items[1], items[0]] });
    expect(sponsorsRow(items, [])).toEqual({ note: stale, put: [] });
    expect(sponsorsRow(items, [{ ...theirs[0]!, name: "Bay Print" }, theirs[2]!])?.put?.[0]?.name).toBe("Bay Print");
  });

  it("are no more than a stream takes", () => {
    const many = Array.from({ length: 14 }, (_, i) => one(`s${i}`));
    const put = sponsorsRow([], many)!.put!;
    expect(put).toHaveLength(12);
    expect(sponsorsRow(after(null, { type: "SET_SPONSORS", sponsors: put }).scene.sponsors!, many)!.put).toBeNull();
  });
});

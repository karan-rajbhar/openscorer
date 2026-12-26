import { describe, expect, it } from "vitest";
import {
  applyOverlayPatch,
  overlayPatchOf,
  parseOverlayState,
  pictureEndsAt,
  sceneAt,
  sceneOf,
  type OverlayCommandInput,
  type OverlayStateDoc,
} from "~/lib/overlay-state";

/** A card or view of the producer that goes by itself after some seconds. */

const NOW = 1_700_000_000_000;

const after = (doc: OverlayStateDoc | null, cmd: OverlayCommandInput, at = NOW) =>
  // As it comes back from the store.
  parseOverlayState(
    JSON.parse(JSON.stringify(applyOverlayPatch(doc, overlayPatchOf(cmd, at)!, "c", at))),
  );

const sceneThen = (doc: OverlayStateDoc | null, now: number) =>
  sceneAt(sceneOf({}, doc?.scene), now);

describe("a card with an end", () => {
  it.each([
    ["a card", { type: "SHOW_CARD", card: "scorecard", durationMs: 20_000 }, "card", "scorecard", "none"],
    ["a view", { type: "SET_BROADCAST_VIEW", broadcastView: "21", durationMs: 20_000 }, "view", "21", null],
  ] as const)("%s is off once its time is up", (_, cmd, field, on, off) => {
    const doc = after(null, cmd);
    expect(pictureEndsAt(sceneOf({}, doc?.scene))).toBe(NOW + 20_000);
    expect(sceneThen(doc, NOW + 19_999)[field]).toBe(on);
    expect(sceneThen(doc, NOW + 20_000)[field]).toBe(off);
  });

  it("stays when it was put up without one, also after one that had", () => {
    const timed = after(null, { type: "SHOW_CARD", card: "toss", durationMs: 5000 });
    const stays = after(timed, { type: "SHOW_CARD", card: "scorecard" });
    expect(pictureEndsAt(sceneOf({}, stays?.scene))).toBeNull();
    expect(sceneThen(stays, NOW + 3_600_000).card).toBe("scorecard");
  });

  it("nothing up has no end", () => {
    const timed = after(null, { type: "SHOW_CARD", card: "toss", durationMs: 5000 });
    const off = after(timed, { type: "HIDE_CARD" });
    expect(pictureEndsAt(sceneOf({}, off?.scene))).toBeNull();
    expect(pictureEndsAt(sceneOf({}, null))).toBeNull();
  });

  it("no nonsense for a time: at least a second, at most half an hour", () => {
    const end = (durationMs: unknown) =>
      pictureEndsAt(
        sceneOf({}, after(null, { type: "SHOW_CARD", card: "toss", durationMs } as OverlayCommandInput)?.scene),
      );
    expect(end(1)).toBe(NOW + 1000);
    expect(end(9e12)).toBe(NOW + 30 * 60_000);
    for (const wrong of [0, -1, NaN, "20000", null]) expect(end(wrong)).toBeNull();
  });
});

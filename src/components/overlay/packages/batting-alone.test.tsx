/**
 * While the last batter bats on alone, for overs maybe, no graphic of any
 * look keeps a place for a second one or shows half a partnership.
 */
import { describe, expect, it } from "vitest";
import { drawElement } from "~/test/draw-element";
import { GALLERY_LAYOUTS } from "./gallery";
import { PACKAGE_MANIFEST } from "./manifest";
import { OVERLAY_ELEMENTS } from "./types";

const ALONE = { state: "live", data: "alone" } as const;

describe.each(PACKAGE_MANIFEST.map((p) => p.id))("one batter in the %s look", (look) => {
  it("is all there is to read", () => {
    for (const id of OVERLAY_ELEMENTS) {
      for (const layout of id === "scoreBug" ? GALLERY_LAYOUTS : ["bottom"]) {
        for (const variant of [undefined, "card", "split", "figures", "strap"]) {
          const { words } = drawElement(look, id, { ...ALONE, layout, variant });
          expect(words, `${id} ${layout} ${variant}`).not.toMatch(/null|undefined|NaN|&\s*$|\band\s*$/);
          if (id === "partnership") expect(words, variant).toBe("");
        }
      }
    }
  });

  it("has nobody at the other end to show", () => {
    expect(drawElement(look, "batterLowerThird", ALONE, { slot: "non_striker", variant: "figures", strap: null }).words).toBe("");
    expect(drawElement(look, "playerProfile", ALONE, { slot: "non_striker", profile: null }).words).toBe("");
  });

  it("is still there, with the score", () => {
    for (const layout of GALLERY_LAYOUTS) {
      const { words } = drawElement(look, "scoreBug", { ...ALONE, layout });
      expect(words, layout).toMatch(/138/);
      expect(words, layout).toMatch(/Iyer/i);
      expect(words, layout).not.toMatch(/Carter/i);
    }
  });
});

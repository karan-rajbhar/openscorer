/**
 * While the last batter bats on alone, for overs maybe, no graphic of any
 * look keeps a place for a second one or shows half a partnership.
 */
import { describe, expect, it } from "vitest";
import { drawElement } from "~/test/draw-element";
import { withPlainLook } from "~/test/plain-look";
import { plainLook } from "~/test/plain-parts";
import { GALLERY_LAYOUTS } from "./gallery";
import { PIECES } from "./pieces";
import { OVERLAY_PACKAGES } from "./registry";
import { OVERLAY_ELEMENTS } from "./types";

const ALONE = { state: "live", data: "alone" } as const;
/** The pieces every look shares; it has no bar. */
const PLAIN = plainLook(PIECES);

describe.each([...Object.values(OVERLAY_PACKAGES), PLAIN])("one batter in the $id look", ({ id: look, elements }) => {
  if (look === PLAIN.id) withPlainLook(PLAIN);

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
    // Hundreds of drawings: on a slow machine more than a test's ten seconds.
  }, 30_000);

  it("has nobody at the other end to show", () => {
    expect(drawElement(look, "batterLowerThird", ALONE, { slot: "non_striker", variant: "figures", strap: null }).words).toBe("");
    expect(drawElement(look, "playerProfile", ALONE, { slot: "non_striker", profile: null }).words).toBe("");
  });

  it.runIf("scoreBug" in elements)("is still there, with the score", () => {
    for (const layout of GALLERY_LAYOUTS) {
      const { words } = drawElement(look, "scoreBug", { ...ALONE, layout });
      expect(words, layout).toMatch(/138/);
      expect(words, layout).toMatch(/Iyer/i);
      expect(words, layout).not.toMatch(/Carter/i);
    }
  });
});

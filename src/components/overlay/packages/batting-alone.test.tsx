/**
 * While the last batter bats on alone, for overs maybe, no graphic of any
 * package keeps a place for a second one or shows half a partnership.
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveMatchState } from "../types";
import { OverlayElement } from "./element";
import { GALLERY_LAYOUTS, galleryElementProps } from "./gallery";
import { PACKAGE_MANIFEST } from "./manifest";
import { OverlayPackageScope } from "./registry";
import { OVERLAY_ELEMENTS, type OverlayElementId, type OverlayElementProps } from "./types";

/** Between a wicket and the next batter. */
const AWAITED: LiveMatchState = {
  ...DEMO_MATCH_STATE,
  non_striker_id: null,
  non_striker_name: null,
  non_striker_runs: null,
  non_striker_balls: null,
  non_striker_fours: null,
  non_striker_sixes: null,
  partnership_runs: null,
  partnership_balls: null,
};
const ALONE: LiveMatchState = { ...AWAITED, bats_alone: true };

/** What an element says, and how many boxes it is made of. */
function draw(pkg: string, id: OverlayElementId, { state = ALONE, ...options }: { state?: LiveMatchState; layout?: string; variant?: string } = {}, more: object = {}) {
  const props = { ...galleryElementProps(id, { state: "live", theme: pkg, ...options }), state, ...more } as OverlayElementProps[typeof id];
  const { container, unmount } = render(
    <OverlayPackageScope theme={pkg} customColors={props.customColors} state={state}>
      <OverlayElement id={id} present props={props} />
    </OverlayPackageScope>,
  );
  const words: string[] = [];
  const read = (node: Node) => (node.nodeType === Node.TEXT_NODE ? words.push(node.textContent!.trim()) : node.childNodes.forEach(read));
  read(container);
  const boxes = container.querySelectorAll("*").length;
  unmount();
  return { words: words.filter(Boolean).join(" "), boxes };
}

describe.each(PACKAGE_MANIFEST.map((p) => p.id))("one batter in the %s package", (pkg) => {
  it("is all there is to read", () => {
    for (const id of OVERLAY_ELEMENTS) {
      for (const layout of id === "scoreBug" ? GALLERY_LAYOUTS : ["bottom"]) {
        for (const variant of [undefined, "card", "split", "figures", "strap"]) {
          const { words } = draw(pkg, id, { layout, variant });
          expect(words, `${id} ${layout} ${variant}`).not.toMatch(/null|undefined|NaN|&\s*$|\band\s*$/);
          if (id === "partnership") expect(words, variant).toBe("");
        }
      }
    }
    expect(draw(pkg, "batterLowerThird", {}, { slot: "non_striker", variant: "figures", strap: null }).words).toBe("");
    expect(draw(pkg, "playerProfile", {}, { slot: "non_striker", profile: null }).words).toBe("");
  });
});

it.each([
  ["world-event", GALLERY_LAYOUTS],
  ["test-classic", ["top"]],
  ["hundred-ball", ["bottom", "broadcast"]],
] as const)("the %s score bug closes the place it keeps for the next batter", (pkg, layouts) => {
  for (const layout of layouts) {
    expect(draw(pkg, "scoreBug", { layout }).boxes, layout).toBeLessThan(draw(pkg, "scoreBug", { layout, state: AWAITED }).boxes);
  }
});

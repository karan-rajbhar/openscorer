import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { withPlainLook } from "~/test/plain-look";
import {
  GALLERY_LAYOUTS,
  galleryColoursOf,
  galleryElementProps,
  OverlayGallery,
  type OverlayGalleryProps,
} from "./gallery";
import { GALLERY_DATA, GALLERY_STATES, galleryMatch } from "./gallery-data";
import { PACKAGE_MANIFEST } from "./manifest";
import { OVERLAY_ELEMENTS } from "./types";

const LOOKS = PACKAGE_MANIFEST.map((p) => p.id);

/** What a link of the gallery draws. */
function open(link: Partial<OverlayGalleryProps>) {
  const page = (more = {}) => <OverlayGallery packageId={LOOKS[0]!} element="scoreBug" {...link} {...more} />;
  const view = render(page());
  const drawn = () => view.container.querySelector<HTMLElement>("[data-package]");
  return { ...view, drawn, then: (more: Partial<OverlayGalleryProps>) => view.rerender(page(more)) };
}

describe.each(LOOKS)("the gallery of %s", (packageId) => {
  it("draws every element at a moment it has something to say", () => {
    for (const element of OVERLAY_ELEMENTS) {
      const { drawn, unmount } = open({ packageId, element });
      expect(drawn()?.dataset.package, element).toBe(packageId);
      expect(!!drawn()?.textContent?.trim() || !!drawn()?.querySelector("svg, img"), element).toBe(true);
      unmount();
    }
  });

  it("stands every element at every moment, with nothing to say too", () => {
    for (const element of OVERLAY_ELEMENTS) {
      for (const state of GALLERY_STATES) {
        const { drawn, unmount } = open({ packageId, element, state });
        expect(drawn()?.textContent, `${element} ${state}`).not.toMatch(/null|undefined|NaN/);
        unmount();
      }
    }
    // Hundreds of drawings: on a slow machine more than a test's ten seconds.
  }, 30_000);

  it.each([
    { element: "sting", kind: "hat_trick" },
    { element: "sting", kind: "five_for" },
    { element: "breakStrap", kind: "rain_delay", variant: "card" },
    { element: "message", variant: "single" },
    { element: "batterLowerThird", variant: "figures" },
    { element: "playingXi", variant: "team2" },
    { element: "playerProfile", variant: "tournament" },
  ])("draws $element $kind $variant", (link) => {
    expect(open({ packageId, ...link }).drawn()?.textContent).toBeTruthy();
  });
});

describe.each(LOOKS)("the picture %s is chosen by", (packageId) => {
  it("is its bar and one card, still, in the colours asked for", () => {
    const { container, drawn } = open({ packageId, element: "look", colours: "0f4c81-ffb020" });
    expect(drawn()?.dataset.package).toBe(packageId);
    expect(container.querySelector("[data-still]")).toContainElement(drawn());
    // The score is on both.
    const { total_runs } = galleryMatch("live", "normal").state!;
    expect(drawn()!.textContent!.split(String(total_runs)).length - 1).toBeGreaterThan(1);
  });
});

describe("what a link asks for", () => {
  withPlainLook();

  it("is the match at that moment, with that data", () => {
    for (const state of GALLERY_STATES) {
      for (const data of GALLERY_DATA) {
        const { sponsor, ...props } = galleryElementProps("toss", { state, data });
        const { sponsors, ...asked } = galleryMatch(state, data);
        expect(props, `${state} ${data}`).toMatchObject({ state: asked.state, match: asked.match, snapshots: asked.snapshots });
        expect(sponsor).toEqual(sponsors[0]);
      }
    }
  });

  it("is where the bar stands, at the bottom unless it says so", () => {
    const layoutOf = (layout: string | null) => {
      const { container, unmount } = open({ layout });
      const at = container.querySelector<HTMLElement>("[data-gallery-element]")!.dataset.layout;
      unmount();
      return at;
    };
    for (const layout of GALLERY_LAYOUTS) expect(layoutOf(layout)).toBe(layout);
    expect(layoutOf("sideways")).toBe("bottom");
    expect(layoutOf(null)).toBe("bottom");
  });

  it("is the producer's own two colours", () => {
    expect(galleryColoursOf("0F4c81-ffb020")).toEqual({ primary: "#0F4c81", accent: "#ffb020" });
    for (const none of [null, undefined, "", "0f4c81", "red-blue", "0f4c81-ffb020-ffffff"]) {
      expect(galleryColoursOf(none)).toBeNull();
    }
    const { drawn } = open({ colours: "0f4c81-ffb020" });
    expect(drawn()!.style.getPropertyValue("--ov-bar")).toBe("#0f4c81");
  });

  it("lets it leave the picture", () => {
    vi.useFakeTimers();
    try {
      const { drawn, then } = open({ element: "chase" });
      expect(drawn()!.querySelector("[data-element='chase']")).not.toBeNull();
      then({ gone: "1" });
      act(() => vi.advanceTimersByTime(0));
      expect(drawn()!.querySelector("[data-element]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("without an element, or with one there is not: a link to every element of every look, and to its picture", () => {
    for (const element of [null, "scorebug"]) {
      const { container, unmount } = open({ element });
      const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
      expect(new Set(links).size).toBe(LOOKS.length * (OVERLAY_ELEMENTS.length + 1));
      expect(links).toContain(`/overlay/gallery?package=${LOOKS[1]}&element=worm`);
      // `scripts/overlay-shots.mjs --looks` finds the looks by it.
      for (const id of LOOKS) expect(links).toContain(`/overlay/gallery?package=${id}&element=look`);
      unmount();
    }
  });
});

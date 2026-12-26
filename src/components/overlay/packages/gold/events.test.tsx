import { existsSync } from "node:fs";
import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OverlayElement } from "../element";
import { galleryElementProps } from "../gallery";
import { OverlayPackageScope } from "../registry";
import type { StingKind } from "../types";
import { loadPictures } from "./word";

/** The cards whose word is a picture. */
const CAST: StingKind[] = ["six", "wicket", "hundred", "five_for", "hat_trick", "four", "fifty", "free_hit", "three_for"];

function card(kind: StingKind) {
  const props = galleryElementProps("sting", { state: "live", kind });
  const { container } = render(
    <OverlayPackageScope theme="franchise-night" state={props.state}>
      <OverlayElement id="sting" present props={props} />
    </OverlayPackageScope>,
  );
  const pictures = () => [...container.querySelectorAll<HTMLImageElement>("img[src^='/overlay/gold/']")];
  /** The great word in letters: what is said beside it is there anyway. */
  const letters = () => container.querySelectorAll("section > div [aria-hidden='false']").length > 0;
  return { pictures, letters };
}

it.each(CAST)("the word of a %s is a picture that is there, and letters where it does not load", (kind) => {
  const { pictures, letters } = card(kind);
  expect(pictures().length).toBeGreaterThan(0);
  expect(letters()).toBe(false);
  for (const it of pictures()) expect(existsSync(`public${it.getAttribute("src")}`), it.src).toBe(true);
  // Without the internet none of them comes: no empty frame is left of any.
  pictures().forEach((it) => fireEvent.error(it));
  expect(pictures()).toEqual([]);
  expect(letters()).toBe(true);
});

it("a picture that is still on its way is not waited for, and one that did not come is asked for again", () => {
  vi.useFakeTimers();
  const asked: Array<{ src: string; onerror?: () => void; complete: boolean; naturalWidth: number }> = [];
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      complete = false;
      naturalWidth = 0;
      constructor() {
        asked.push(this);
      }
    },
  );
  loadPictures();
  loadPictures();
  expect(new Set(asked.map(({ src }) => src)).size).toBe(asked.length);
  expect(card("six").letters()).toBe(true);

  const six = asked.find(({ src }) => src.endsWith("six.webp"))!;
  const { src } = six;
  six.src = "";
  six.onerror!();
  vi.runAllTimers();
  expect(six.src).toBe(src);
  Object.assign(six, { complete: true, naturalWidth: 1478 });
  expect(card("six").letters()).toBe(false);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

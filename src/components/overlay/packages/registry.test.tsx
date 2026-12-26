import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLAIN_PARTS } from "~/test/plain-parts";
import { STANDARD_PALETTE } from "../overlay-themes";
import type { LiveMatchState } from "../types";
import { OverlayElement } from "./element";
import { galleryElementProps } from "./gallery";
import { PACKAGE_MANIFEST } from "./manifest";
import { AnimatedNumber, MOTION } from "./motion";
import { OVERLAY_PACKAGES, OverlayPackageScope, resolveOverlayPackage } from "./registry";
import type { BroadcastPackage, PackageElements } from "./types";

const [LOOK, OTHER] = PACKAGE_MANIFEST.map((p) => p.id) as [string, string];
const props = galleryElementProps("scoreBug", { state: "live" });
const LIVE = props.state;

/** Stands in for a look: its own colours, type and motion, and a bar. */
const STRIPES: BroadcastPackage = {
  id: LOOK,
  palette: ({ state, colours }) => ({
    ...STANDARD_PALETTE,
    bar: colours?.primary ?? "#123456",
    team1: state?.team_colors?.team1?.primary ?? "#000000",
  }),
  vars: () => ({ "--stripe": "#ff0066" }),
  fonts: { className: "font-stripes", display: "'Stripes', sans-serif" },
  motion: { scoreBug: { enter: MOTION.slideUp(300), exit: MOTION.slideDown(200) } },
  parts: PLAIN_PARTS,
  elements: { scoreBug: ({ state }) => <p>Stripes {state.total_runs}</p> } as PackageElements,
};

/** What the browser was asked to play, oldest first. */
let played: { keyframes: unknown; onfinish: null | (() => void) }[];

beforeEach(() => {
  played = [];
  HTMLElement.prototype.animate = function (keyframes) {
    const animation = { keyframes, onfinish: null, cancel: () => undefined };
    played.push(animation);
    return animation as unknown as Animation;
  };
});
afterEach(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  vi.unstubAllGlobals();
});

describe("the looks", () => {
  it("are the ones that are offered, each under its own id", () => {
    expect(Object.keys(OVERLAY_PACKAGES)).toEqual(PACKAGE_MANIFEST.map((p) => p.id));
    for (const { id } of PACKAGE_MANIFEST) expect(resolveOverlayPackage(id).id).toBe(id);
  });

  it("stand in for a former one, and for one nobody knows", () => {
    for (const id of ["standard", "hundred-ball", "nope", "", null, undefined]) {
      expect(OVERLAY_PACKAGES).toHaveProperty([resolveOverlayPackage(id).id]);
    }
  });
});

describe("the root of a look", () => {
  const real = OVERLAY_PACKAGES[LOOK]!;
  beforeEach(() => void (OVERLAY_PACKAGES[LOOK] = STRIPES));
  afterEach(() => void (OVERLAY_PACKAGES[LOOK] = real));

  const page = (scope: Partial<Parameters<typeof OverlayPackageScope>[0]> = {}, present = true) => (
    <OverlayPackageScope theme={LOOK} state={LIVE} {...scope}>
      <OverlayElement id="scoreBug" present={present} props={props} />
    </OverlayPackageScope>
  );
  const root = () => document.querySelector<HTMLElement>("[data-package]")!;
  const variable = (name: string) => root().style.getPropertyValue(name);

  it("has its colours, its own variables and its type", () => {
    render(page());
    expect(root().dataset.package).toBe(LOOK);
    expect(variable("--ov-bar")).toBe("#123456");
    expect(variable("--stripe")).toBe("#ff0066");
    expect(variable("--pkg-font-display")).toBe("'Stripes', sans-serif");
    expect(root()).toHaveClass("font-stripes");
    expect(screen.getByText(`Stripes ${LIVE.total_runs}`)).toBeInTheDocument();
  });

  it("follows the teams' colours and the producer's own", () => {
    const { rerender } = render(page());
    expect(variable("--ov-team1")).toBe("#0f766e");
    const repainted: LiveMatchState = { ...LIVE, team_colors: { team1: { primary: "#7c3aed", secondary: null }, team2: null } };
    rerender(page({ state: repainted, colours: { primary: "#0f4c81", accent: "#ffb020" } }));
    expect(variable("--ov-team1")).toBe("#7c3aed");
    expect(variable("--ov-bar")).toBe("#0f4c81");
  });

  it("gives its elements its motion", () => {
    const { rerender } = render(page());
    rerender(page({}, false));
    expect(played.map((p) => p.keyframes)).toEqual([MOTION.slideUp(300).keyframes, MOTION.slideDown(200).keyframes]);
    act(() => played.at(-1)!.onfinish!());
    expect(root()).toBeEmptyDOMElement();
  });

  it("changes with the look", () => {
    const { rerender } = render(page());
    rerender(page({ theme: OTHER }));
    expect(root().dataset.package).toBe(OTHER);
    expect(root()).not.toHaveClass("font-stripes");
    expect(variable("--stripe")).toBe("");
  });

  it("honours reduced motion in a preview; what is streamed always moves", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q }));
    render(page({ respectReducedMotion: true })).unmount();
    expect(played).toHaveLength(0);
    render(page());
    expect(played).toHaveLength(1);
  });

  it("is the app's navy for an auction's big screen, which draws its own parts", () => {
    render(
      <OverlayPackageScope theme="standard" state={null}>
        <p>Lot 12</p>
        <OverlayElement id="scoreBug" present props={props} />
      </OverlayPackageScope>,
    );
    expect(root().dataset.package).toBe("standard");
    expect(variable("--ov-bar")).toBe(STANDARD_PALETTE.bar);
    expect(root()).toHaveTextContent(/^Lot 12$/);
  });
});

it("a figure rolls into place when it changes, not when it first comes", () => {
  const { rerender } = render(<AnimatedNumber value={138} />);
  expect(played).toHaveLength(0);
  rerender(<AnimatedNumber value={142} />);
  expect(screen.getByText("142")).toBeInTheDocument();
  expect(played).toHaveLength(1);
  rerender(<AnimatedNumber value={142} />);
  expect(played).toHaveLength(1);
});

import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_MATCH_DETAILS } from "~/app/overlay/[matchId]/demo-data";
import { DEFAULT_SCENE, type OverlayScene } from "~/lib/overlay-state";
import { withPlainLook } from "~/test/plain-look";
import { OverlayStage } from "./overlay-stage";
import { galleryMatch } from "./packages/gallery-data";
import type { OverlayElementId } from "./packages/types";
import { stingFor } from "./stings";
import type { ActiveLowerThirdStrap, LiveMatchState } from "./types";
import type { OverlayLayers } from "./use-overlay-state";

const CHASE = galleryMatch("live", "normal").state;
const BAKERY = { id: "b", name: "Corner Bakery" };
const STRIKER: ActiveLowerThirdStrap = { id: "s", type: "batsman", title: "" };
const LUNCH: ActiveLowerThirdStrap = { id: "m", type: "message", form: "single", title: "Lunch" };

interface Shown extends Omit<Partial<OverlayLayers>, "scene"> {
  state?: LiveMatchState | null;
  scene?: Partial<OverlayScene>;
}

/** The stage, and the same page a moment after something else is wanted on it. */
function stage(first: Shown = {}) {
  const page = ({ state = CHASE, scene, ...layers }: Shown) => (
    <OverlayStage
      state={state}
      match={DEMO_MATCH_DETAILS}
      layers={{ sting: null, strap: null, card: "none", ...layers, scene: { ...DEFAULT_SCENE, ...scene } }}
    />
  );
  const view = render(page(first));
  return {
    ...view,
    then(next: Shown = {}) {
      view.rerender(page(next));
      // Nothing moves here: what leaves is gone at once.
      act(() => vi.advanceTimersByTime(0));
    },
  };
}

const element = (id: OverlayElementId) => document.querySelector<HTMLElement>(`[data-element="${id}"]`);
const onAir = () =>
  [...document.querySelectorAll("[data-element]")].map((e) => e.getAttribute("data-element")).sort();

withPlainLook();
beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

describe("what makes way for what", () => {
  const scene = { sponsors: [BAKERY] };

  it("a card over the whole picture sends the rest away, and all of it comes back", () => {
    const { then } = stage({ scene, strap: STRIKER });
    expect(onAir()).toEqual(["batterLowerThird", "scoreBug", "sponsors"]);
    then({ scene, strap: STRIKER, card: "toss" });
    expect(onAir()).toEqual(["toss"]);
    // One of the views does the same.
    then({ scene, strap: STRIKER, view: "21" });
    expect(onAir()).toEqual(["runsPerOver"]);
    then({ scene, strap: STRIKER });
    expect(onAir()).toEqual(["batterLowerThird", "scoreBug", "sponsors"]);
  });

  it("nothing makes way for a card that has nothing to show", () => {
    stage({ scene, card: "result", view: "29" });
    expect(onAir()).toEqual(["scoreBug", "sponsors"]);
  });

  it("a lower third stands beside the bar, one at a time, what was sent last over what stays", () => {
    const { then } = stage({ view: "18" });
    expect(onAir()).toEqual(["bowlerLowerThird", "scoreBug"]);
    then({ view: "18", strap: STRIKER });
    expect(onAir()).toEqual(["batterLowerThird", "scoreBug"]);
    then({ view: "18" });
    expect(onAir()).toEqual(["bowlerLowerThird", "scoreBug"]);
  });

  it("a message of one line takes the bar's place while it is there", () => {
    const { then } = stage({ strap: LUNCH });
    expect(onAir()).toEqual(["message"]);
    then({ strap: { ...LUNCH, form: "double" } });
    expect(onAir()).toEqual(["message", "scoreBug"]);
    then();
    expect(onAir()).toEqual(["scoreBug"]);
  });

  it("an event card has only the bar beside it, and what makes way for it comes back", () => {
    const sting = stingFor("six", CHASE, "6");
    const { then } = stage({ scene, strap: STRIKER });
    then({ scene, strap: STRIKER, sting });
    expect(onAir()).toEqual(["scoreBug", "sting"]);
    then({ scene, strap: LUNCH, sting });
    expect(onAir()).toEqual(["scoreBug", "sting"]);
    then({ scene, card: "toss", sting });
    expect(onAir()).toEqual(["scoreBug", "sting"]);
    // A four leaves the upper half of the picture free: the sponsor stays.
    then({ scene, strap: STRIKER, sting: stingFor("four", CHASE, "4") });
    expect(onAir()).toEqual(["scoreBug", "sponsors", "sting"]);
    then({ scene, card: "toss" });
    expect(onAir()).toEqual(["toss"]);
  });

  it("a ball that brings two event cards: the first leaves, and the second comes in as the first did", () => {
    const { then } = stage({ sting: stingFor("four", CHASE, "4") });
    const four = element("sting");
    then({ sting: { ...stingFor("milestone", CHASE, "50"), kind: "fifty" } });
    expect(element("sting")).not.toBe(four);
    expect(onAir()).toEqual(["scoreBug", "sting"]);
  });

  it("the producer can take the bar off", () => {
    stage({ scene: { ...scene, showBug: false } });
    expect(onAir()).toEqual(["sponsors"]);
  });

  it("the bar says who the link says brings the stream", () => {
    const { then } = stage({ scene: { sponsor: " With Corner Bakery " } });
    expect(element("scoreBug")).toHaveTextContent(/^138\/5 With Corner Bakery$/);
    then({ scene: { sponsor: "  " } });
    expect(element("scoreBug")).toHaveTextContent(/^138\/5$/);
  });
});

describe("while the score is corrected", () => {
  const all: Shown = {
    scene: { sponsors: [BAKERY], tickerVisible: true, tickerText: "Tea at four" },
    strap: STRIKER,
    sting: stingFor("four", CHASE, "4"),
  };

  it("black covers the picture and nothing else is there", () => {
    const { then } = stage(all);
    then({ ...all, hold: "black" });
    expect(onAir()).toEqual([]);
    expect(screen.getByLabelText("Holding")).toHaveClass("bg-black", "inset-0");
  });

  it("a clean picture has nothing on it, and a line says so only where that was asked for", () => {
    const { then, container } = stage(all);
    then({ ...all, card: "toss", hold: "clean" });
    expect(onAir()).toEqual([]);
    expect(container.textContent).toBe("");
    then({ ...all, hold: "card" });
    expect(onAir()).toEqual([]);
    expect(container.textContent).toBe("Score being updated");
  });

  it("the score is back when it is right again", () => {
    const { then } = stage();
    then({ hold: "card" });
    then({ hold: "card", state: { ...CHASE, total_runs: 999 } });
    then({ state: { ...CHASE, total_runs: 141 } });
    expect(onAir()).toEqual(["scoreBug"]);
    expect(element("scoreBug")).toHaveTextContent("141/5");
  });

  it("a page opened meanwhile holds too", () => {
    // As it opens: first nothing, then the score and the hold together.
    const { then } = stage({ state: null });
    then({ hold: "black" });
    expect(screen.getByLabelText("Holding")).toBeInTheDocument();
    then({ hold: "card" });
    expect(screen.getByText("Score being updated")).toBeInTheDocument();
  });
});

describe("a running text", () => {
  const TEXT = "Hillside Comets play Eastgate Owls on Saturday";
  const running = { tickerVisible: true, tickerText: ` ${TEXT} ` };
  /** How far something is lifted off the picture's edge, in px. */
  const lift = (id: OverlayElementId) =>
    Math.abs(Number(/translateY\((-?\d+)px\)/.exec(element(id)!.parentElement!.style.transform)![1]));

  it.each(["bottom", "top", "compact"] as const)("has the lower edge to itself, with the bar at the %s", (layout) => {
    stage({ scene: { ...running, layout }, strap: STRIKER });
    expect(onAir()).toEqual(["batterLowerThird", "scoreBug", "ticker"]);
    expect(element("ticker")).toHaveTextContent(TEXT);
    expect(lift("ticker")).toBe(0);
    // What stands at the foot makes room for it; a bar at the top has nothing under it.
    expect(lift("batterLowerThird")).toBe(20);
    expect(lift("scoreBug")).toBe(layout === "top" ? 0 : 20);
  });

  it("runs without a bar, and under a message in the bar's place", () => {
    const { then } = stage({ scene: { ...running, showBug: false } });
    expect(onAir()).toEqual(["ticker"]);
    then({ scene: running, strap: LUNCH });
    expect(onAir()).toEqual(["message", "ticker"]);
    expect(lift("message")).toBe(20);
    then({ scene: { ...running, layout: "top" }, strap: LUNCH });
    expect(lift("message")).toBe(0);
  });

  it("is not there without words, switched off, or under a card", () => {
    const { then } = stage({ scene: { ...running, tickerText: "  " } });
    expect(onAir()).toEqual(["scoreBug"]);
    then({ scene: { ...running, tickerVisible: false } });
    expect(onAir()).toEqual(["scoreBug"]);
    expect(lift("scoreBug")).toBe(0);
    then({ scene: running, card: "toss" });
    expect(onAir()).toEqual(["toss"]);
  });

  it("the producer's own lift is for all that stands at the foot, the text too", () => {
    const { then } = stage({ scene: { ...running, marginOffsetPx: 40 }, strap: STRIKER });
    expect([lift("ticker"), lift("scoreBug"), lift("batterLowerThird")]).toEqual([40, 60, 60]);
    then({ scene: { marginOffsetPx: 40, layout: "top" }, strap: STRIKER });
    expect([lift("scoreBug"), lift("batterLowerThird")]).toEqual([0, 40]);
  });
});

describe("the page itself", () => {
  it("wears the producer's own colours, or the look's", () => {
    const { then } = stage();
    const ground = () => document.querySelector<HTMLElement>("[data-package]")!.style.getPropertyValue("--ov-bar");
    const own = ground();
    then({ scene: { colours: { primary: "#0f4c81", accent: "#ffb020" } } });
    expect(ground()).toBe("#0f4c81");
    then();
    expect(ground()).toBe(own);
  });

  it("has nothing to press, and nothing at all while there is no score", () => {
    const { then, container } = stage({ card: "playing_xi" });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    then({ state: null });
    expect(container.textContent).toBe("");
  });

  it("says so where its link is none of a match", () => {
    const layers = { scene: DEFAULT_SCENE, sting: null, strap: null, card: "none" } as const;
    render(<OverlayStage state={null} match={null} layers={layers} notFound />);
    expect(screen.getByText(/does not match an OpenScorer match/)).toBeInTheDocument();
  });

  it("shows the guides for setting up only when asked", () => {
    const layers = { scene: DEFAULT_SCENE, sting: null, strap: null, card: "none" } as const;
    const { rerender } = render(<OverlayStage state={CHASE} match={null} layers={layers} />);
    expect(screen.queryByRole("img", { name: /Safe-zone/ })).toBeNull();
    rerender(<OverlayStage state={CHASE} match={null} layers={layers} showSafeZone />);
    expect(screen.getByRole("img", { name: /Safe-zone/ })).toBeInTheDocument();
  });
});

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { storiesOf } from "~/lib/ball-feed";
import { buildOverTable } from "~/lib/match-charts";
import { after, dots, log, out } from "~/test/ball-log";
import { makeMatch } from "~/test/factories";
import { OverBarsChart, WormChart } from "./charts";

const match = makeMatch();
// Six dots and a wicket; then a four, a six and four singles.
const balls = log(
  ...dots(5),
  out("caught", "mehta", { fielder_id: "wood" }),
  { batsman_id: "brook", runs_scored: 4 },
  { batsman_id: "brook", runs_scored: 6 },
  ...dots(4, { batsman_id: "field", runs_scored: 1 }),
);
const innings = after(balls);
const table = buildOverTable(balls, innings);
const side = {
  key: "inn-1",
  label: "RTG",
  name: "Royal Tigers",
  series: 1 as const,
};
const stories = storiesOf(match, innings, balls);
const points = table.map((o) => ({
  over: o.overNumber,
  runs: o.cumulativeRuns,
  wicketsSoFar: o.cumulativeWickets,
  wickets: o.wickets,
}));
const overs = table.map((o) => ({
  over: o.overNumber,
  runs: o.runs,
  wickets: o.wickets,
}));

/** The chart is 360 px wide: with 20 overs each is 15.6 px, and over 1 is at 52. */
const X = { one: 52, two: 67 };
/** How far down the screen the chart begins. */
let top = 400;

beforeEach(() => {
  top = 400;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(360);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
  vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, top, 360, 240),
  );
});

const worm = () =>
  render(
    <>
      <WormChart
        label="Run progression: Royal Tigers 14/1"
        maxOvers={20}
        series={[{ ...side, points, stories }]}
      />
      <p>Elsewhere</p>
    </>,
  );
const chart = () => screen.getByRole("slider");
const card = () => document.querySelector<HTMLElement>("[data-over-story]");
/** What the card says, without what only keeps its height. */
const said = () =>
  [...(card()?.querySelectorAll<HTMLElement>("*") ?? [])]
    .filter((el) => !el.closest(".invisible") && el.children.length === 0)
    .map((el) => el.textContent)
    .join(" ");

const mouse = (x: number) =>
  fireEvent.pointerMove(chart(), {
    pointerType: "mouse",
    clientX: x,
    clientY: 500,
  });
const click = (x: number) => {
  fireEvent.pointerDown(chart(), { pointerType: "mouse", clientX: x });
  fireEvent.click(chart(), { clientX: x, clientY: 500 });
};
const finger = {
  down: (x: number, y = 500) =>
    fireEvent.pointerDown(chart(), {
      pointerType: "touch",
      clientX: x,
      clientY: y,
    }),
  move: (x: number, y = 500) =>
    fireEvent.pointerMove(chart(), {
      pointerType: "touch",
      buttons: 1,
      clientX: x,
      clientY: y,
    }),
  up: (x: number, y = 500) => {
    fireEvent.pointerUp(chart(), { pointerType: "touch", clientX: x });
    fireEvent.pointerLeave(chart(), { pointerType: "touch" });
    fireEvent.click(chart(), { clientX: x, clientY: y });
  },
};
const tap = (x: number) => {
  finger.down(x);
  finger.up(x);
};

describe("an over of a chart", () => {
  it("says what happened in it while the mouse is on it", () => {
    worm();
    expect(card()).toBeNull();

    mouse(X.one);

    expect(said()).toContain("Over 1");
    expect(said()).toContain("RTG 0/1 Maiden, 1 wicket");
    expect(said()).toContain("W A Mehta 0 off 6, caught by R Wood");
    expect(said()).toContain("Bowling: M Stone 1/0 (1)");

    mouse(X.two);
    expect(said()).toContain("Over 2");
    expect(said()).toContain("RTG 14/1 14 runs");
    // Read from left to right, as they were bowled.
    expect(
      within(card()!)
        .getAllByRole("listitem")
        .filter((li) => !li.closest(".invisible"))
        .map((li) => li.firstElementChild!.firstElementChild!.textContent),
    ).toEqual(["4", "6", "1", "1", "1", "1"]);

    fireEvent.pointerLeave(chart(), { pointerType: "mouse" });
    expect(card()).toBeNull();
  });

  it("stays at a click, until the same over, its cross, Escape or a click elsewhere", () => {
    worm();
    mouse(X.one);
    click(X.one);
    fireEvent.pointerLeave(chart(), { pointerType: "mouse" });
    expect(said()).toContain("Over 1");
    // The mouse on its way to something else does not change it.
    mouse(X.two);
    expect(said()).toContain("Over 1");
    click(X.two);
    expect(said()).toContain("Over 2");
    click(X.two);
    expect(card()).toBeNull();

    click(X.one);
    const cross = screen.getByRole("button", { name: "Close" });
    act(() => cross.focus());
    fireEvent.click(cross);
    expect(card()).toBeNull();
    // A screen reader goes on at the chart, not at the top of the page.
    expect(chart()).toHaveFocus();

    click(X.one);
    fireEvent.pointerUp(card()!);
    expect(card()).not.toBeNull();
    fireEvent.pointerUp(screen.getByText("Elsewhere"));
    expect(card()).toBeNull();

    mouse(X.one);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(card()).toBeNull();
  });

  it("follows a finger along the chart, and stays when it is lifted", () => {
    worm();
    finger.down(X.one);
    // Not quite still is not a slide.
    finger.move(X.one + 3);
    expect(card()).toBeNull();
    finger.move(X.one + 8);
    expect(said()).toContain("Over 2");
    finger.move(X.one);
    expect(said()).toContain("Over 1");
    finger.up(X.one);
    expect(said()).toContain("Over 1");

    tap(X.one);
    expect(card()).toBeNull();
    tap(X.two);
    expect(said()).toContain("Over 2");
  });

  it("leaves a finger that scrolls the page alone", () => {
    worm();
    tap(X.one);
    finger.down(X.two, 500);
    finger.move(X.two + 7, 480);
    fireEvent.pointerCancel(chart(), { pointerType: "touch" });
    expect(said()).toContain("Over 1");

    // Sideways at first: what was open before is back.
    finger.down(X.one, 500);
    finger.move(X.two, 500);
    expect(said()).toContain("Over 2");
    fireEvent.pointerCancel(chart(), { pointerType: "touch" });
    expect(said()).toContain("Over 1");
  });

  it("goes over by over with the arrow keys, and is read out whole", () => {
    worm();
    expect(chart()).toHaveAccessibleName("Run progression: Royal Tigers 14/1");
    expect(chart()).toHaveAttribute("aria-valuetext", "All overs");

    fireEvent.keyDown(chart(), { key: "ArrowRight" });
    expect(said()).toContain("Over 1");
    expect(chart()).toHaveAttribute("aria-valuenow", "1");
    expect(chart()).toHaveAttribute(
      "aria-valuetext",
      expect.stringContaining(
        "Over 1. Royal Tigers: Maiden, 1 wicket. 0 for 1. A Mehta 0 off 6, caught by R Wood",
      ),
    );
    fireEvent.keyDown(chart(), { key: "End" });
    expect(said()).toContain("Over 2");
    fireEvent.keyDown(chart(), { key: "ArrowRight" });
    expect(said()).toContain("Over 2");
    fireEvent.keyDown(chart(), { key: "Home" });
    expect(said()).toContain("Over 1");
    fireEvent.keyDown(chart(), { key: "ArrowLeft" });
    expect(card()).toBeNull();

    fireEvent.keyDown(chart(), { key: "ArrowUp" });
    fireEvent.blur(chart(), { relatedTarget: document.body });
    expect(card()).toBeNull();
  });

  it("stands above the chart, and where there is no room never under the pointer", () => {
    worm();
    mouse(X.one);
    expect(card()!.style.top).toBe("");
    fireEvent.pointerLeave(chart());

    // Only 100 px above the chart: the card is 200 high.
    top = 100;
    mouse(X.one);
    expect(card()!.style.top).toBe("-92px");
    expect(parseFloat(card()!.style.left)).toBeGreaterThan(X.one);
    fireEvent.pointerLeave(chart());

    // By keys too: over the chart the card would hide the over it is about.
    fireEvent.keyDown(chart(), { key: "Home" });
    expect(card()!.style.top).toBe("-92px");
    expect(parseFloat(card()!.style.left)).toBeGreaterThan(X.one);
    fireEvent.keyDown(document.body, { key: "Escape" });

    // A finger low in the chart leaves room over the chart's upper part.
    finger.down(X.one, 320);
    finger.up(X.one, 320);
    expect(card()!.style.top).toBe("-92px");
    expect(parseFloat(card()!.style.left)).toBeLessThan(X.one);
  });

  it("stays on the screen when the phone is turned", () => {
    let turned = (_: number): void => undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(tell: (entries: object[]) => void) {
          turned = (width) => tell([{ contentRect: { width } }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    worm();
    act(() => turned(640));
    // Over 20 of 20, at the far end.
    finger.down(620);
    finger.up(620);
    fireEvent.keyDown(chart(), { key: "End" });
    const ends = () =>
      parseFloat(card()!.style.left) + parseFloat(card()!.style.width);
    expect(ends()).toBeLessThanOrEqual(640 + 8);
    act(() => turned(256));
    expect(ends()).toBeLessThanOrEqual(256 + 8);
    vi.unstubAllGlobals();
  });

  it("tells the same in the chart of the runs in each over", () => {
    render(
      <OverBarsChart
        label="Runs per over"
        maxOvers={20}
        series={[{ ...side, overs, stories }]}
      />,
    );
    // The first bar's slot: 32 to 48 px.
    mouse(34);
    expect(said()).toContain("Over 1");
    mouse(46);
    expect(said()).toContain("Over 1");
    mouse(50);
    expect(said()).toContain("Over 2");
  });
});

describe("a chart without balls to tell of (print, the overlay)", () => {
  it("is a picture with its figures at the mouse, as it was", () => {
    render(
      <WormChart label="Worm" maxOvers={20} series={[{ ...side, points }]} />,
    );
    const picture = screen.getByRole("img", { name: "Worm" });
    expect(picture).not.toHaveAttribute("tabindex");
    fireEvent.pointerMove(picture, { pointerType: "mouse", clientX: X.two });
    expect(screen.getByRole("status")).toHaveTextContent("Over 2RTG14/1");
    fireEvent.click(picture, { clientX: X.two });
    expect(card()).toBeNull();
    fireEvent.pointerLeave(picture);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { after, dots, log, out } from "~/test/ball-log";
import { makeMatch } from "~/test/factories";
import { storiesOf } from "./ball-feed";
import {
  fullestOver,
  overNear,
  oversTold,
  placeOf,
  stepOver,
  underFinger,
} from "./over-touch";

const stories = (balls: ReturnType<typeof log>) => ({
  stories: storiesOf(makeMatch(), after(balls), balls),
});

describe("which over a touch means", () => {
  const told = oversTold([
    stories([...log(...dots(12)), ...log(...dots(19)).slice(18)]),
    stories(
      log(...dots(8), ...dots(22)).filter(
        (b) =>
          b.over_number !== 0 && b.over_number !== 2 && b.over_number !== 3,
      ),
    ),
  ]);

  it("is the nearest one somebody batted in", () => {
    expect(told).toEqual([1, 2, 4, 5]);
    expect(
      [-3, 0.2, 1.4, 1.6, 2.9, 3.1, 4.4, 20].map((at) => overNear(told, at)),
    ).toEqual([1, 1, 1, 2, 2, 4, 4, 5]);
    // Both sides gave up an innings before a ball.
    expect(overNear([], 3)).toBeNull();
  });

  it("goes on and back one at a time, and before the first is none", () => {
    expect([null, 1, 2, 5].map((over) => stepOver(told, over, 1))).toEqual([
      1, 2, 4, 5,
    ]);
    expect([5, 4, 1, null].map((over) => stepOver(told, over, -1))).toEqual([
      4,
      2,
      null,
      null,
    ]);
    expect(stepOver([], null, 1)).toBeNull();
  });
});

describe("the over with most to tell", () => {
  const quiet = dots(6, { runs_scored: 1 });
  const wickets = [
    ...dots(4),
    out("bowled"),
    out("caught", "brook", { batsman_id: "brook", fielder_id: "wood" }),
  ];

  it("is the one with most lines, of both sides together", () => {
    const [one, two] = [
      stories(log(...quiet, ...wickets, ...quiet)),
      stories(log(...quiet, ...quiet, out("bowled"))),
    ];
    expect(fullestOver([1, 2, 3], [one, two])).toBe(2);
    expect(fullestOver([1, 2, 3], [two])).toBe(3);
    // Two sides with nothing to tell take more room than one that lost a wicket.
    expect(
      fullestOver(
        [1, 2, 3],
        [
          stories(log(...quiet, ...quiet, out("bowled"))),
          stories(log(...quiet)),
        ],
      ),
    ).toBe(1);
  });
});

/** A chart as it lies on a screen that wide, in a card of the app: its left edge 33 px in, its top `top` px under the tabs. */
const seenOn = (screen: number, top = 300) => ({
  left: -33,
  right: screen - 33,
  top: -top,
});
/** Where the first and the last over of a chart on that screen are, and some between. */
const oversOn = (screen: number) => [
  46,
  100,
  screen / 2 - 33,
  screen - 130,
  screen - 76,
];

describe("the card with what happened in an over", () => {
  it("lies over what is above the chart, and points at the over", () => {
    expect(
      placeOf({ x: 170, seen: seenOn(412), large: 1, tall: 180, aside: false }),
    ).toEqual({ left: 20, wide: 300, tip: 150, top: null });
    expect(
      placeOf({ x: 200, seen: seenOn(412), large: 1, tall: 180, aside: false }),
    ).toMatchObject({ left: 50, tip: 150 });
  });

  it("never leaves the screen, on the smallest phone and with the largest text", () => {
    for (const screen of [320, 360, 412, 768]) {
      for (const large of [1, 1.4]) {
        for (const aside of [false, true]) {
          for (const x of oversOn(screen)) {
            const { left, wide, tip } = placeOf({
              x,
              seen: seenOn(screen),
              large,
              tall: 180,
              aside,
            });
            expect(left).toBeGreaterThanOrEqual(-33 + 8);
            expect(left + wide).toBeLessThanOrEqual(screen - 33 - 8);
            expect(wide).toBeGreaterThanOrEqual(200);
            // Clear of the card's round corners.
            if (!aside) expect(Math.min(tip!, wide - tip!)).toBeGreaterThan(24);
          }
        }
      }
    }
  });

  it("is over the chart's top where there is less room, and still above the finger", () => {
    const place = (tall: number, top: number) =>
      placeOf({ x: 170, seen: seenOn(412, top), large: 1, tall, aside: false })
        .top;
    expect([
      place(284, 300),
      place(285, 300),
      place(180, 100),
      place(180, -20),
    ]).toEqual([null, -292, -92, 28]);
    // It ends at 88 then; a finger 28 px under that is clear of it.
    expect(
      [117, 116, 115].map((y) => underFinger(180, seenOn(412, 100), y)),
    ).toEqual([false, false, true]);
    // All of it above the chart: wherever the finger is.
    expect(underFinger(180, seenOn(412, 300), 0)).toBe(false);
  });

  it("goes to the other side of the chart only when the finger would be on it", () => {
    const aside = (x: number, screen = 360) =>
      placeOf({
        x,
        seen: seenOn(screen, 100),
        large: 1,
        tall: 220,
        aside: true,
      });
    expect(aside(250)).toEqual({ left: -25, wide: 200, tip: null, top: -92 });
    expect(aside(60)).toMatchObject({ left: 119, wide: 200 });
    // On a tablet the card and the finger have half of it each.
    expect(aside(60, 768)).toMatchObject({ wide: 300 });
  });
});

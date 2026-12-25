// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveMatchState } from "../../types";
import { galleryMatch, type GalleryData, type GalleryState } from "../gallery-data";
import { ballText, Numbers, trayOf, useBar, useBarLine, type Bar } from "./bar";
import { overBall } from "./derive";
import { INFO_TURN_MS, InfoTurnContext, type InfoNow, type InfoTurn } from "./info";

/** What the bar says at a moment of the demo match. */
function barAt(when: GalleryState, data: GalleryData = "normal", change: Partial<LiveMatchState> = {}, turn: number | null = null): Bar {
  const { state, match } = galleryMatch(when, data);
  let bar: Bar;
  function Look() {
    bar = useBar({ state: { ...state, ...change }, match, sponsorLine: null });
    return null;
  }
  render(
    <InfoTurnContext.Provider value={turn}>
      <Look />
    </InfoTurnContext.Provider>,
  );
  return bar!;
}

describe("while a ball is in play", () => {
  it("who bats stands at the left, who bowls at the right", () => {
    const { phase, left, right, play } = barAt("live");
    expect([phase, left.code, right.code]).toEqual(["live", "RIV", "HAW"]);
    expect(play).toMatchObject({ runs: 138, wickets: 5, overs: "18.4", of: 20, target: 157, alone: false, powerplay: false, freeHit: false });
    expect(play!.batters.map((b) => b?.name)).toEqual(["Ravi Iyer", "Ben Carter"]);
    expect(play!.bowler).toMatchObject({ name: "Faisal Khan", figures: "2-26", overs: "3.4" });
    expect(play!.balls.map(ballText)).toHaveLength(4);
    expect(play!.toCome).toBe(2);
  });

  it("what is needed is what the line under the score says first, then the rest in turns", () => {
    expect(barAt("live", "normal", {}, 0).line).toEqual({
      id: "now",
      strong: true,
      text: ["Need 19 from 8 balls"],
      facts: [
        { label: "Need", value: "19" },
        { label: "Balls", value: "8" },
      ],
    });
    expect(barAt("live", "normal", {}, 1).line).toMatchObject({
      id: "rates",
      strong: false,
      facts: [
        { label: "Target", value: "157" },
        { label: "Run rate", value: "7.39" },
        { label: "Needed", value: "14.25" },
      ],
    });
  });

  it("in a first innings the line begins with where it is going", () => {
    const { line, play } = barAt("first", "normal", {}, 0);
    expect(line).toMatchObject({ id: "rates", strong: false });
    expect(play!.target).toBeNull();
  });

  it("one who bats on alone, and the marks of the over", () => {
    expect(barAt("live", "alone").play).toMatchObject({ alone: true });
    expect(barAt("live", "normal", { free_hit: true, powerplay: { end_over: 6 } }).play).toMatchObject({ freeHit: true, powerplay: true });
  });

  it("at lunch in a match of two innings a side the score stands", () => {
    const bar = barAt("live", "normal", { innings_per_side: 2, status: "innings_break", play_break: "lunch" }, 0);
    expect(bar.play).toMatchObject({ runs: 138 });
    expect(bar.line).toMatchObject({ strong: true, text: ["Lunch"], facts: [] });
  });
});

describe("when no ball is in play", () => {
  it("before the match: the two sides, and nothing of a score", () => {
    const { phase, play, facing } = barAt("pre");
    expect([phase, play]).toEqual(["pre", null]);
    expect(facing).toMatchObject({ left: null, right: null, middle: ["v"] });
  });

  it("between two innings: who bats next at the left with what they need, the other's total at the right", () => {
    const { left, right, facing } = barAt("break");
    expect([left.code, right.code]).toEqual(["RIV", "HAW"]);
    expect(facing).toEqual({ left: null, right: "156-5", middle: ["Need 157 from 20 overs", "Need 157"] });
  });

  it("the break of a chase cut short by rain, and before a super over", () => {
    expect(barAt("break", "normal", { dls_overs: 12, target_runs: 98, runs_needed: 98 }).facing!.middle[0]).toBe("Need 98 from 12 overs");
    expect(barAt("break", "normal", { innings_number: 4, target_runs: 12, runs_needed: 12, balls_remaining: 6 }).facing!.middle[0]).toBe("Need 12 from 6 balls");
  });

  it("after the match: who won, both totals, in the match's order", () => {
    const { left, right, facing } = barAt("result");
    expect([left.code, right.code]).toEqual(["RIV", "HAW"]);
    expect(facing).toMatchObject({ right: "156-5", middle: ["Harbour Hawks won by 18 runs", "HAW won by 18 runs"] });
    expect(facing!.left).toMatch(/^138-\d+$/);
  });
});

describe("the line under the score", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const turn = (id: InfoTurn["id"]): InfoTurn => ({ id, facts: [{ value: id }] });
  const NEED: InfoNow = { text: "Need 9 from 6 balls", facts: [] };
  function Line({ now, turns }: { now: InfoNow | null; turns: InfoTurn[] }) {
    return <p>{useBarLine(now, turns)?.id ?? "nothing"}</p>;
  }
  const wait = () => act(() => void vi.advanceTimersByTime(INFO_TURN_MS));

  it("comes back to what matters after every other thing", () => {
    const { container } = render(<Line now={NEED} turns={[turn("rates"), turn("stand")]} />);
    const seen = [container.textContent];
    for (let i = 0; i < 5; i++) {
      wait();
      seen.push(container.textContent);
    }
    expect(seen).toEqual(["now", "rates", "now", "stand", "now", "rates"]);
  });

  it("goes round without it where nothing presses, and stays where there is one thing", () => {
    const { container, rerender } = render(<Line now={null} turns={[turn("rates"), turn("stand")]} />);
    wait();
    expect(container.textContent).toBe("stand");
    wait();
    expect(container.textContent).toBe("rates");
    rerender(<Line now={NEED} turns={[]} />);
    expect(container.textContent).toBe("now");
    rerender(<Line now={null} turns={[]} />);
    expect(container.textContent).toBe("nothing");
  });
});

it("the numbers of a sentence can stand out", () => {
  const { container } = render(<Numbers text="Need 19 from 8 balls" className="gold" />);
  expect(container.innerHTML).toBe('Need <b class="gold">19</b> from <b class="gold">8</b> balls');
});

describe("the balls of an over", () => {
  it("each says in three letters at the most what it was", () => {
    const tokens = ["0", "4", "W", "W+3", "W+wd", "wd", "wd+4", "nb+2b", "lb4", "p5", "bon6", "rh"];
    expect(tokens.map((token) => ballText(overBall(token)))).toEqual(["0", "4", "W", "W", "W", "wd", "wd4", "nb2", "lb4", "+5", "+6", "rh"]);
  });

  const balls = (tokens: string) => tokens.split(" ").map(overBall);
  const place = { room: 300, size: 34, least: 28, gap: 6, letter: 0.32 };

  it("a plain over is as large as it may be, a long one gets smaller", () => {
    expect(trayOf(balls("0 1 4 2"), 2, place).size).toBe(34);
    const long = trayOf(balls("0 1 4 2 wd nb+4 1 6"), 0, place);
    expect(long.shown).toHaveLength(8);
    expect(long.size).toBeLessThan(34);
  });

  it("of an over without an end the last balls stay", () => {
    const { shown, size } = trayOf(balls("0 1 wd wd wd wd nb+4 nb+4 wd+4 wd 1 6"), 2, place);
    expect(size).toBe(28);
    expect(shown.at(-1)!.token).toBe("6");
    expect(shown.length).toBeLessThan(12);
  });
});

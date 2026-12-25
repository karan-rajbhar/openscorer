// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveMatchState } from "../../types";
import { galleryMatch } from "../gallery-data";
import { INFO_TURN_MS, InfoTurnContext, infoPill, infoTurns, useInfoTurn, type InfoTurn } from "./info";

const said = (turns: InfoTurn[]) =>
  Object.fromEntries(
    turns.map((t) => [t.id, t.facts.map((f) => (f.label ? `${f.label} ${f.value}` : f.value))]),
  );

describe("what stays", () => {
  it("is the chase, the break, and nothing in a first innings", () => {
    const at = (when: Parameters<typeof galleryMatch>[0]) => {
      const g = galleryMatch(when, "normal");
      return infoPill(g.state, g.match);
    };
    expect(at("live")).toBe("Need 19 from 8 balls");
    expect(at("break")).toBe("Innings break");
    expect(at("first")).toBeNull();
    expect(at("pre")).toBeNull();
    expect(at("result")).toBeNull();
  });

  it("is only the runs where no overs limit the chase", () => {
    const { state, match } = galleryMatch("live", "normal");
    const open: LiveMatchState = { ...state, innings_per_side: 2, innings_number: 4, overs_per_innings: null, balls_remaining: null, required_run_rate: null };
    expect(infoPill(open, match)).toBe("Need 19 to win");
    expect(infoPill({ ...open, play_break: "tea" }, match)).toBe("Tea");
  });
});

describe("what takes turns", () => {
  it("says what a chase needs, who is in, and what the other side made", () => {
    const { state, match } = galleryMatch("live", "normal");
    expect(said(infoTurns(state, match, "Brought to you by Corner Bakery"))).toEqual({
      rates: ["Target 157", "Run rate 7.39", "Needed 14.25"],
      stand: ["Partnership 4 (5)", "Last wicket Leo Fernandes 31 (34)"],
      first: ["HAW 156/5 (20)"],
      place: ["Metro T20 League", "Victoria Park, Northfield"],
      sponsor: ["Brought to you by Corner Bakery"],
    });
  });

  it("says where a first innings is going", () => {
    const { state, match } = galleryMatch("first", "normal");
    expect(said(infoTurns(state, match)).rates).toEqual(["Run rate 8.19", "Projected 164", "At 10 an over 178"]);
  });

  it("makes nothing up: no rate before the first ball, no tournament, ground or toss that nobody typed", () => {
    const first = galleryMatch("first", "bare");
    expect(infoTurns(first.state, first.match)).toEqual([]);
    const chase = galleryMatch("live", "bare");
    expect(said(infoTurns(chase.state, chase.match))).toEqual({
      rates: ["Target 157", "Needed 7.85"],
      first: ["BLU 156/5 (20)"],
    });
  });

  it("names no partnership where one bats alone", () => {
    const { state, match } = galleryMatch("live", "alone");
    expect(said(infoTurns(state, match)).stand).toEqual(["Last wicket Leo Fernandes 31 (34)"]);
  });

  it("says that a super over is one, and what the other side made in it", () => {
    const { state, match } = galleryMatch("live", "normal");
    const over = { ...match.innings![0]!, id: "super", innings_number: 3, total_runs: 11, total_wickets: 1, total_balls: 6 };
    const both = { ...match, innings: [...match.innings!, over] };
    const first: LiveMatchState = { ...state, innings_number: 3, total_runs: 7, total_balls: 3, target_runs: null, runs_needed: null, balls_remaining: null, required_run_rate: null };
    expect(infoPill(first, both)).toBe("Super over");
    const chase: LiveMatchState = { ...first, innings_number: 4, target_runs: 12, runs_needed: 5, balls_remaining: 3, required_run_rate: 10 };
    expect(infoPill(chase, both)).toBe("Need 5 from 3 balls");
    expect(said(infoTurns(chase, both))).toMatchObject({ super: ["Super over"], first: ["HAW 11/1 (1)"] });
  });

  it("tells a Test's day and who leads, and projects nothing", () => {
    const { state, match } = galleryMatch("live", "normal");
    const test: LiveMatchState = {
      ...state,
      innings_per_side: 2,
      innings_number: 2,
      target_runs: null,
      runs_needed: null,
      balls_remaining: null,
      required_run_rate: null,
      overs_per_innings: null,
      day: 2,
    };
    const turns = said(infoTurns(test, { ...match, innings_per_side: 2 } as typeof match));
    expect(turns.day).toEqual(["Day 2", "Riverside Rangers trail by 18 runs"]);
    expect(turns.rates).toEqual(["Run rate 7.39"]);
  });

  it("goes on after the match: the result is in the row above", () => {
    const { state, match } = galleryMatch("result", "normal");
    expect(said(infoTurns(state, match)).best).toEqual(["Player of the match Ben Carter"]);
  });
});

describe("whose turn it is", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const turn = (id: InfoTurn["id"]): InfoTurn => ({ id, facts: [{ value: id }] });
  function Strip({ turns }: { turns: InfoTurn[] }) {
    return <p>{useInfoTurn(turns)?.id ?? "none"}</p>;
  }
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it("goes round, one after another", () => {
    const { container } = render(<Strip turns={[turn("rates"), turn("stand"), turn("place")]} />);
    const seen = [container.textContent];
    for (let i = 0; i < 3; i++) {
      wait(INFO_TURN_MS);
      seen.push(container.textContent);
    }
    expect(seen).toEqual(["rates", "stand", "place", "rates"]);
  });

  it("keeps its place, and its time, while the figures change", () => {
    const { container, rerender } = render(<Strip turns={[turn("rates"), turn("stand"), turn("place")]} />);
    wait(INFO_TURN_MS);
    wait(INFO_TURN_MS - 1000);
    rerender(<Strip turns={[turn("rates"), turn("stand"), turn("first"), turn("place")]} />);
    expect(container.textContent).toBe("stand");
    wait(1000);
    expect(container.textContent).toBe("first");
  });

  it("starts again where its turn has gone (a wicket ends the partnership)", () => {
    const { container, rerender } = render(<Strip turns={[turn("rates"), turn("stand")]} />);
    wait(INFO_TURN_MS);
    rerender(<Strip turns={[turn("rates")]} />);
    expect(container.textContent).toBe("rates");
  });

  it("stands still in the gallery", () => {
    const { container } = render(
      <InfoTurnContext.Provider value={1}>
        <Strip turns={[turn("rates"), turn("stand"), turn("place")]} />
      </InfoTurnContext.Provider>,
    );
    wait(INFO_TURN_MS * 2);
    expect(container.textContent).toBe("stand");
  });
});

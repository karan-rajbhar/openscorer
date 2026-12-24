import { beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MatchStats } from "./match-stats";
import type { BallEvent, Match } from "~/lib/match-types";
import { after, dots, log, out } from "~/test/ball-log";
import { makeInnings, makeMatch } from "~/test/factories";

const ballLog = vi.fn();
vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useMatchBallLogQuery: () => ballLog(),
}));

beforeEach(() => {
  ballLog.mockReturnValue({ data: [], isLoading: false, isError: false });
});

describe("MatchStats stacked layout", () => {
  const dummyMatch: Match = {
    id: "m-1",
    title: "Hawks vs Eagles",
    match_format: "t20",
    tournament_id: "t-1",
    team1_id: "team-a",
    team2_id: "team-b",
    status: "live",
    current_innings: 1,
    current_over: 5,
    current_ball: 2,
    overs_per_innings: 20,
    team1: { id: "team-a", name: "Hawks", short_name: "HWK" },
    team2: { id: "team-b", name: "Eagles", short_name: "EAG" },
    innings: [],
  };

  it("opens a folded section when the jump bar goes to it", () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    render(<MatchStats match={dummyMatch} />);
    const section = document.getElementById(
      "stats-breakdown",
    ) as HTMLDetailsElement;
    expect(section.open).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Deliveries" }));

    expect(section.open).toBe(true);
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("renders wagon wheel first, then worm, manhattan and breakdown one after another", () => {
    const { container } = render(<MatchStats match={dummyMatch} />);

    // No inner tabs anymore — everything stacked
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();

    // Wagon wheel on top
    expect(screen.getByText(/where the runs went/i)).toBeInTheDocument();

    // Sections follow in order: worm → manhattan → breakdown
    const text = container.textContent ?? "";
    const wagonIdx = text.indexOf("Where the runs went");
    const wormIdx = text.indexOf("Run progression");
    const manhattanIdx = text.indexOf("Runs per over");
    const breakdownIdx = text.indexOf("Delivery breakdown");
    expect(wagonIdx).toBeGreaterThanOrEqual(0);
    expect(wormIdx).toBeGreaterThan(wagonIdx);
    expect(manhattanIdx).toBeGreaterThan(wormIdx);
    expect(breakdownIdx).toBeGreaterThan(manhattanIdx);
  });

  it("tells balls with extras apart from runs from extras", () => {
    render(
      <MatchStats
        match={{
          ...dummyMatch,
          innings: [
            makeInnings({
              id: "i1",
              team_id: "team-a",
              total_runs: 40,
              extras_total: 6,
              extras_wides: 4,
              extras_byes: 2,
            }),
          ],
        }}
      />,
    );
    expect(screen.getByText("Balls with extras")).toBeInTheDocument();
    expect(screen.getByText("Extras (runs)")).toBeInTheDocument();
    // The extras' runs, in words.
    expect(screen.getByText("Wides 4")).toBeInTheDocument();
    expect(screen.getByText("Leg byes 0")).toBeInTheDocument();
  });
});

describe("the two charts of the runs", () => {
  // A maiden with a wicket, then a four and 5 runs to the other side.
  const balls = log(
    ...dots(5),
    out("bowled"),
    { batsman_id: "brook", runs_scored: 4 },
    {
      extra_type: "penalty",
      extras: 5,
      penalty_team_id: "t2",
    } as Partial<BallEvent>,
  );
  const match = makeMatch({ innings: [after(balls)] });
  const chart = (name: RegExp) => screen.getByRole("slider", { name });
  const said = (name: RegExp) => {
    fireEvent.keyDown(chart(name), { key: "End" });
    return chart(name).getAttribute("aria-valuetext");
  };

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(360);
  });

  it("tell the same of an over, and keep the final scores", () => {
    ballLog.mockReturnValue({ data: balls, isLoading: false, isError: false });
    render(<MatchStats match={match} />);

    const story =
      "Over 2. Royal Tigers: 4 runs. 4 for 1. 5 penalty runs to Coastal Kings. M Stone 1 for 4 in 1.1 overs. Balls: 4, p5";
    expect(said(/^Run progression: Royal Tigers 4\/1/)).toBe(story);
    expect(said(/^Runs per over: Royal Tigers 4\/1/)).toBe(story);
    // In both legends, and in the phases below.
    expect(screen.getAllByText("4/1").length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByText(/Pick an over to see what happened/),
    ).toHaveLength(2);
  });

  it("say when the balls could not be loaded, and try again", () => {
    const refetch = vi.fn();
    ballLog.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    });
    render(<MatchStats match={match} />);
    expect(screen.getAllByText("Could not load the balls")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]!);
    expect(refetch).toHaveBeenCalled();
  });
});

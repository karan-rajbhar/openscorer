import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MatchDetails } from "./match-details";
import { makeInnings, makeMatch } from "~/test/factories";

describe("MatchDetails", () => {
  it("lists format, overs, venue and toss", () => {
    render(
      <MatchDetails
        match={makeMatch({
          match_format: "T20",
          overs_per_innings: 20,
          venue: "Wankhede Stadium",
          scheduled_at: "2026-10-15T14:30:00Z",
          toss_winner_team_id: "t1",
          toss_decision: "bat",
        })}
      />,
    );
    expect(screen.getByText("T20")).toBeInTheDocument();
    expect(screen.getByText("20 overs per innings")).toBeInTheDocument();
    expect(screen.getByText("Wankhede Stadium")).toBeInTheDocument();
    expect(
      screen.getByText(/Royal Tigers won the toss and chose to bat/i),
    ).toBeInTheDocument();
  });

  it("speaks of one over as one", () => {
    render(
      <MatchDetails
        match={makeMatch({
          match_format: "Custom",
          overs_per_innings: 1,
          dls_revision: { innings_number: 2, target_runs: 9, overs: 1 },
        })}
      />,
    );
    expect(screen.getByText("1 over per innings")).toBeInTheDocument();
    expect(screen.getByText("9 runs in 1 over")).toBeInTheDocument();
  });

  it("says who created the match, first, with a link to their profile", () => {
    render(
      <MatchDetails
        match={makeMatch({ status: "live" })}
        creator={{ id: "u1", name: "Asha Rao" }}
      />,
    );
    expect(screen.getAllByRole("term")[0]).toHaveTextContent("Created by");
    expect(screen.getByText("Asha Rao").closest("a")).toHaveAttribute(
      "href",
      "/players/u1",
    );
    // Folded on phones, so the fold says it is in here.
    expect(
      screen.getByText("Who created it, toss, venue and more"),
    ).toBeInTheDocument();
  });

  it("does not speak of a creator it does not know", () => {
    render(<MatchDetails match={makeMatch()} creator={null} />);
    expect(screen.queryByText(/created/i)).toBeNull();
  });

  it("has no row for what the match does not hold", () => {
    render(
      <MatchDetails match={makeMatch({ match_format: "Custom", overs_per_innings: 8 })} />,
    );
    expect(screen.queryByText("Format")).toBeNull();
    expect(screen.queryByText("Venue")).toBeNull();
    expect(screen.queryByText("Toss")).toBeNull();
    expect(screen.queryByText("Not specified")).toBeNull();
  });

  it("says whether a revised target came from DLS or was set by hand", () => {
    const revision = { innings_number: 2, target_runs: 98, overs: 12 };
    const { unmount } = render(
      <MatchDetails match={makeMatch({ dls_revision: revision })} />,
    );
    expect(screen.getByText("Revised target (DLS)")).toBeInTheDocument();
    expect(screen.getByText("98 runs in 12 overs")).toBeInTheDocument();
    unmount();
    render(
      <MatchDetails
        match={makeMatch({ dls_revision: { ...revision, by_hand: true } })}
      />,
    );
    expect(screen.getByText("Revised target")).toBeInTheDocument();
    expect(screen.queryByText(/DLS/)).toBeNull();
  });

  it("has the par score of a match that rain ended, not a target nobody chased", () => {
    const revision = { innings_number: 2, target_runs: 66, overs: 10, by_hand: false, no_more_play: true };
    const chase = makeInnings({ innings_number: 2, team_id: "t2", total_balls: 56 });
    render(<MatchDetails match={makeMatch({ status: "completed", dls_revision: revision, innings: [chase] })} />);
    expect(screen.getByText("Par score (DLS)")).toBeInTheDocument();
    expect(screen.getByText("65 after 9.2 overs")).toBeInTheDocument();
    expect(screen.queryByText(/Revised target/)).toBeNull();
  });

  it("never shows the database id", () => {
    render(<MatchDetails match={makeMatch({ id: "d3623f89" })} />);
    expect(screen.queryByText("Match ID")).toBeNull();
    expect(screen.queryByText("d3623f89")).toBeNull();
  });

  it("explains a missing outside team, and is quiet when both count", () => {
    const club = { id: "c1", name: "Riverside CC" };
    const { unmount } = render(
      <MatchDetails match={makeMatch({ club_id: "c1", club })} />,
    );
    expect(screen.queryByText("Club stats count")).toBeNull();
    expect(screen.queryByText("Both teams")).toBeNull();
    unmount();

    render(
      <MatchDetails
        match={makeMatch({ club_id: "c1", club, club_side: "team2" })}
      />,
    );
    expect(screen.getByText("Club stats count")).toBeInTheDocument();
    expect(screen.getByText("Only Coastal Kings")).toBeInTheDocument();
    expect(screen.getByText("Royal Tigers: outside team")).toBeInTheDocument();
  });

  it("folds as reference, but is open before the start", () => {
    const { container, unmount } = render(
      <MatchDetails match={makeMatch({ status: "completed" })} />,
    );
    expect(container.querySelector("details")).not.toHaveAttribute("open");
    unmount();

    const upcoming = render(
      <MatchDetails match={makeMatch({ status: "scheduled" })} />,
    );
    expect(upcoming.container.querySelector("details")).toHaveAttribute("open");
  });
});

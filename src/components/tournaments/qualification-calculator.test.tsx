import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QualificationCalculator } from "./qualification-calculator";

/** An 8-team round robin after 4 rounds: 8, 6, 6, 4, 4, 2, 2, 0 points. */
const table = (remainingMatches: number) =>
  [8, 6, 6, 4, 4, 2, 2, 0].map((points, i) => ({
    teamId: `t${i + 1}`,
    teamName: `Team ${i + 1}`,
    matchesPlayed: 4,
    points,
    netRunRate: 0,
    remainingMatches,
  }));

const show = (teams: ReturnType<typeof table>) =>
  render(
    <QualificationCalculator
      open
      onOpenChange={() => {}}
      tournamentName="Summer league"
      teams={teams}
    />,
  );

describe("QualificationCalculator", () => {
  it("eliminates nobody while every team has 3 matches left", () => {
    show(table(3));
    expect(screen.queryByText(/Eliminated/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/3 games left · Most it can reach/)).toHaveLength(8);
  });

  it("eliminates the bottom five once no match is left", () => {
    show(table(0));
    expect(screen.getAllByText(/Eliminated/)).toHaveLength(5);
  });
});

describe("QualificationCalculator wording (T4)", () => {
  it("never tells a side with no games left that it needs a win", () => {
    const row = (teamId: string, points: number, remainingMatches: number) => ({
      teamId,
      teamName: teamId,
      matchesPlayed: 2,
      points,
      netRunRate: 0,
      remainingMatches,
    });
    show([row("Strikers", 4, 2), row("Thunder", 2, 0), row("Warriors", 2, 1), row("Titans", 0, 1)]);
    const thunder = screen.getByText("Thunder").closest("div.rounded-lg")!;
    expect(thunder).toHaveTextContent(/no games left and level on points/i);
    expect(thunder).not.toHaveTextContent(/needs \d+ win/i);
    const titans = screen.getByText("Titans").closest("div.rounded-lg")!;
    expect(titans).toHaveTextContent("Needs 1 win from 1 game");
    expect(
      screen.getByRole("heading", { name: "Qualification calculator" }),
    ).toBeInTheDocument();
  });
});

describe("QualificationCalculator before a ball is bowled", () => {
  it("does not put three teams level on 0 points all in the top 2", () => {
    const row = (teamId: string) => ({
      teamId,
      teamName: teamId,
      matchesPlayed: 0,
      points: 0,
      netRunRate: 0,
      remainingMatches: 2,
    });
    show([row("Ketan 11"), row("Vinayak 11"), row("Omkar 11")]);
    expect(screen.queryByText(/In the top 2 now/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Level on points with others for the top 2/)).toHaveLength(3);
  });
});

describe("QualificationCalculator and what the organisers set", () => {
  const row = (teamId: string, points: number, remainingMatches = 0, qualificationStatus = "in_contention") => ({
    teamId,
    teamName: teamId,
    matchesPlayed: 4 - remainingMatches,
    points,
    netRunRate: 0,
    remainingMatches,
    qualificationStatus,
  });
  const card = (team: string) => screen.getByText(team).closest("div.rounded-lg");

  it("gives the place of a team they put out to the others", () => {
    show([row("Lions", 8), row("Kings", 8, 0, "eliminated"), row("Tigers", 4, 1), row("Bears", 2, 1)]);
    expect(card("Lions")).toHaveTextContent(/Qualified \(Q\).*Top 2 is certain\.$/);
    expect(card("Kings")).toHaveTextContent(/Eliminated \(E\).*Set by the organiser\.$/);
    expect(card("Tigers")).toHaveTextContent(/In contention.*In the top 2 now, with 1 game left to stay there/);
    expect(card("Bears")).toHaveTextContent(/In contention.*Needs 1 win from 1 game/);
  });

  it("is sure of nobody whose place a team they put through may take", () => {
    show([row("Lions", 8), row("Kings", 6), row("Tigers", 4), row("Bears", 2, 0, "qualified")]);
    expect(card("Lions")).toHaveTextContent(/Qualified \(Q\).*Top 2 is certain\.$/);
    expect(card("Kings")).toHaveTextContent(/In contention.*reach: 6 pointsNo games left\.$/);
    expect(card("Tigers")).toHaveTextContent(/Eliminated \(E\).*Cannot reach the top 2\.$/);
    expect(card("Bears")).toHaveTextContent(/Qualified \(Q\).*Set by the organiser\.$/);
  });

  it("has the others play for the places that are left", () => {
    show([row("Lions", 6, 1), row("Kings", 4, 1), row("Bears", 2, 1, "qualified")]);
    expect(card("Lions")).toHaveTextContent(/In contention.*In the top 2 now, with 1 game left to stay there/);
    expect(card("Kings")).toHaveTextContent(/In contention.*Needs 1 win from 1 game/);
  });

  it("does not say what is needed for a place when all are given", () => {
    show([row("Lions", 6, 1), row("Kings", 4, 0, "qualified"), row("Bears", 2, 1, "qualified")]);
    expect(card("Lions")).toHaveTextContent(/In contention.*reach: 8 points1 game left\.$/);
  });
});

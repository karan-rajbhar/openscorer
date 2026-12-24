import { describe, expect, it } from "vitest";
import { sidesInBattingOrder } from "~/lib/cricket";
import type { MatchSide } from "~/lib/match-lines";
import type { Match } from "~/lib/match-types";
import { makeMatch } from "~/test/factories";
import { cardNote, cardSaid } from "../../../mobile/src/matches/card-words";

const inn = (team: "a" | "b", innings_number: number, runs: number, wickets: number, overs: number, more = {}) => ({
  id: `i${innings_number}`, team_id: team, innings_number, total_runs: runs, total_wickets: wickets, total_overs: overs, is_completed: false, ...more,
});

const said = (innings: ReturnType<typeof inn>[], note: string | null, more = {}, down = false) => {
  const match = {
    status: "live", balls_per_over: 6, team1_id: "a", team2_id: "b",
    team1: { id: "a", name: "Tigers" }, team2: { id: "b", name: "Lions" }, innings, ...more,
  } as unknown as Match;
  return cardSaid(match, sidesInBattingOrder(match) as MatchSide[], note, down);
};

describe("a match's card, read aloud by the phone", () => {
  it("says each side with its score, and that it is live", () => {
    expect(said([inn("a", 1, 145, 6, 20), inn("b", 2, 98, 4, 12.3)], "Lions need 48 runs from 45 balls"))
      .toBe("Live: Tigers 145 for 6 in 20 overs against Lions 98 for 4 in 12.3 overs. Lions need 48 runs from 45 balls");
  });

  it("does not say so while the score may be old", () => {
    expect(said([inn("b", 1, 9, 0, 1)], null, {}, true)).toBe("Reconnecting: Lions 9 for 0 in 1 over against Tigers");
  });

  it("begins with who bats first, and gives a side without a score by its name", () => {
    expect(said([inn("b", 1, 9, 0, 1)], "Run rate 9.00")).toBe("Live: Lions 9 for 0 in 1 over against Tigers. Run rate 9.00");
  });

  it("says a match to come and one that is over without Live", () => {
    expect(said([], "Sat 26 Dec, 4:00 pm", { status: "scheduled" })).toBe("Tigers against Lions. Sat 26 Dec, 4:00 pm");
    expect(said([], null, { status: "completed" })).toBe("Tigers against Lions");
  });

  it("says both innings of a side that batted twice", () => {
    const twice = [inn("a", 1, 245, 8, 70, { is_completed: true, declared: true }), inn("b", 2, 200, 10, 60, { is_completed: true }), inn("a", 3, 180, 4, 40)];
    expect(said(twice, null, { innings_per_side: 2, match_format: "Test" }))
      .toBe("Live: Tigers 245 for 8 declared and 180 for 4 in 40 overs against Lions 200 for 10 in 60 overs");
  });
});

describe("the line under the sides of a match", () => {
  const note = (match: Partial<Match>, ...more: [string?]) => cardNote(makeMatch(match), [], ...more);
  const day = new Date(2020, 0, 4, 9);

  it("says where one to come is played", () => {
    const next = new Date(Date.now() + 3_600_000).toISOString();
    expect(note({ status: "scheduled", scheduled_at: next, venue: " Oval " })).toMatch(/^\w{3} \d+ \w{3}.*, \d\d:\d\d, Oval$/);
    expect(note({ status: "scheduled", scheduled_at: next })).not.toMatch(/, $|Oval/);
    expect(note({ status: "scheduled", scheduled_at: day.toISOString(), venue: "Oval" })).toBe("Not started yet, Oval");
  });

  it("says it of others only when asked", () => {
    const over = { status: "completed", result_type: "win", result_description: "Royal Tigers won by 24 runs", venue: "Oval" };
    expect(note(over)).toBe("Royal Tigers won by 24 runs");
    expect(note(over, "Sat 4 Jan 2020, Oval")).toBe("Royal Tigers won by 24 runs, Sat 4 Jan 2020, Oval");
  });
});

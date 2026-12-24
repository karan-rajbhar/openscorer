import { describe, expect, it } from "vitest";
import { makeMatch } from "~/test/factories";
import {
  matchParts,
  partFigures,
  partInWords,
  playedForTeams,
  sideRuleOf,
  withPlayed,
} from "./match-players";

const match = makeMatch({
  team1_id: "t1",
  team2_id: "t2",
  team1: {
    id: "t1",
    name: "Lions",
    team_players: [
      { id: "x", team_id: "t1", user_id: "l1", user: { id: "l1", full_name: "Rahul Sharma" } },
    ],
  },
  team2: { id: "t2", name: "Tigers", team_players: [] },
  innings: [
    {
      id: "i1",
      match_id: "m1",
      innings_number: 1,
      team_id: "t1",
      batting_performances: [
        { user_id: "l1", runs_scored: 34, balls_faced: 22, is_out: true },
        { user_id: "l2", runs_scored: 10, balls_faced: 8, is_out: false, user: { id: "l2", full_name: "Arjun" } },
      ],
      bowling_performances: [
        { user_id: "t9", wickets_taken: 1, runs_conceded: 30, user: { id: "t9", full_name: "Dev" } },
      ],
      fall_of_wickets: [{ batsman_out_id: "l1", fielder_id: "t8", dismissal_type: "caught" }],
    },
    {
      id: "i2",
      match_id: "m1",
      innings_number: 2,
      team_id: "t2",
      batting_performances: [],
      bowling_performances: [
        { user_id: "l1", wickets_taken: 2, runs_conceded: 18 },
      ],
      fall_of_wickets: [],
    },
  ],
} as never);

describe("match parts", () => {
  it("lists everyone with a part, for the team they played for, with their figures", () => {
    const parts = matchParts(match);
    expect(parts.map((p) => [p.name, p.teamName])).toEqual([
      ["Rahul Sharma", "Lions"],
      ["Arjun", "Lions"],
      ["Dev", "Tigers"],
      ["Player", "Tigers"],
    ]);
    const rahul = parts[0]!;
    expect(partFigures(rahul)).toBe("34 (22) · 2/18");
    expect(partInWords(rahul)).toBe("34 runs and 2 wickets");
    expect(partFigures(parts[1]!)).toBe("10* (8)");
    expect(partFigures(parts[3]!)).toBe("1 ct");
    expect(partInWords(parts[3]!)).toBe("1 catch");
  });
});

describe("which side a player may play for", () => {
  it("knows the side each player has batted, bowled or fielded for", () => {
    const sides = playedForTeams(match);
    expect(sides.get("l1")).toBe("t1");
    expect(sides.get("t9")).toBe("t2");
    expect(sides.get("t8")).toBe("t2");
    expect(sides.has("nobody")).toBe(false);
  });

  it("rules a player out of a side only once they played for the other", () => {
    const forTigers = sideRuleOf(match, "t2");
    expect(forTigers("l1")).toBe("Played for Lions");
    // In both squads, no part yet: either side may use them.
    expect(forTigers("fresh")).toBeNull();
    expect(forTigers("t9")).toBeNull();
    const forLions = sideRuleOf(match, "t1");
    expect(forLions("t9")).toBe("Played for Tigers");
    // A catch binds nobody: a short side borrows its fielders.
    expect(forLions("t8")).toBeNull();
  });

  it("does not take somebody chosen to bowl, and changed before a ball, for a bowler", () => {
    const forLions = (bowler: object) =>
      sideRuleOf(
        {
          ...match,
          innings: [
            { ...match.innings![0]!, bowling_performances: [{ user_id: "p", overs_bowled: 0, runs_conceded: 0, ...bowler }] },
          ],
        } as never,
        "t1",
      )("p");
    expect(forLions({})).toBeNull();
    for (const bowls of [{ is_current_bowler: true }, { balls_bowled: 1 }, { wides: 1 }])
      expect(forLions(bowls)).toBe("Played for Tigers");
  });

  it("lets somebody on the scorecard of both sides go on for either", () => {
    const bothSides = {
      ...match,
      innings: [
        ...match.innings!,
        // The Lions bat again, and one of the Tigers bats for them.
        { id: "i3", match_id: "m1", innings_number: 3, team_id: "t1", batting_performances: [{ user_id: "t9" }], bowling_performances: [] },
      ],
    } as never;
    expect(sideRuleOf(bothSides, "t1")("t9")).toBeNull();
    expect(sideRuleOf(bothSides, "t2")("t9")).toBeNull();
    expect(sideRuleOf(bothSides, "t2")("l1")).toBe("Played for Lions");
  });

  it("goes on with whoever has played for it and is in no squad", () => {
    const squad = [
      { id: "x", team_id: "t1", user_id: "l1", user: { id: "l1", full_name: "Rahul Sharma" } },
    ];
    expect(withPlayed(squad, match, "t1").map((p) => p.user?.full_name)).toEqual([
      "Rahul Sharma",
      "Arjun",
    ]);
    const all = withPlayed(squad, match, "t1");
    expect(withPlayed(all, match, "t1")).toBe(all);
    expect(withPlayed(squad, null, "t1")).toBe(squad);
  });
});

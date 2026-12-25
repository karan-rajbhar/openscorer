import { describe, expect, it } from "vitest";
import { ballsSaid, rolesOf, waitingOf } from "../../../mobile/src/matches/scorecard-rows";
import { batterSaid } from "../../../mobile/src/matches/innings-card";
import { allInnings } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";
import { playedMatch, type PlayOptions } from "~/test/played-match";

const names = [["Asha Rao", "Meera Iyer", "Tara Bose", "Nila Sen", "Uma Das"], ["Lee Brook", "Jo Hill", "Max Stone", "Sam Field", "Kit Moor"]] as const;
const play = (more: PlayOptions = {}) => playedMatch({ players: 5, names, match: { overs_per_innings: 5 }, ...more });

describe("captain and keeper on a scorecard", () => {
  it("are marked behind their names, and nobody else is", () => {
    const { team1 } = play();
    const roles = rolesOf({ ...team1, team_players: team1.team_players!.map((p, i) => (i === 0 ? { ...p, role_in_team: "vice_captain" } : p)) });
    expect([...roles].map(([id, role]) => [id, role.mark])).toEqual([["Home-3", " (c)"], ["Home-5", " (wk)"]]);
    expect(rolesOf({ ...team1, team_players: undefined }).size).toBe(0);
  });

  it("are said in words to who hears the row", () => {
    const match = play();
    const batter = allInnings(match)[0]!.batters[0]!;
    expect(batterSaid({ ...batter, role: rolesOf(match.team1).get("Home-3") })).toMatch(/^Asha Rao, captain, \d+ off/);
  });

  it("are marked among those who did not bat, too", () => {
    const match = play({ begin: Array.from({ length: 30 }, () => ({ runs_scored: 1 })) });
    const [first] = allInnings(match);
    expect(first!.didNotBat).toEqual(["Tara Bose", "Nila Sen", "Uma Das"]);
    expect(waitingOf(first!, match.team1)).toEqual(["Tara Bose (c)", "Nila Sen", "Uma Das (wk)"]);
  });
});

describe("what a bowler's balls brought", () => {
  /** One over by the first to bowl for the other side: two dots, two fours, a six, a one, with a wide and a no-ball. */
  const over = [{}, { runs_scored: 4 }, { extras: 1, extra_type: "wide" }, { runs_scored: 4 }, { extras: 1, extra_type: "no_ball" }, { runs_scored: 6 }, {}, { runs_scored: 1 }];
  const match = play({ begin: over, match: { overs_per_innings: 1 } });
  const inn = match.innings![0]!;
  const bowler = allInnings(match)[0]!.bowlers[0]!;

  it("is said in one line, with what there was none of", () => {
    expect(ballsSaid(match, inn, undefined, bowler)).toBe("2 dots, 2 fours, 1 six, 1 wide, 1 no-ball");
    const plain = play({ begin: Array.from({ length: 6 }, () => ({ runs_scored: 1 })), match: { overs_per_innings: 1 } });
    expect(ballsSaid(plain, plain.innings![0]!, undefined, allInnings(plain)[0]!.bowlers[0]!)).toBe("0 dots, 0 fours, 0 sixes, 0 wides, 0 no-balls");
  });

  it("comes from the log, where the match does not bring its balls", () => {
    const bare = { ...inn, ball_by_ball: undefined };
    const log = match.innings!.flatMap((i) => i.ball_by_ball!);
    expect(ballsSaid(match, bare, log, bowler)).toBe("2 dots, 2 fours, 1 six, 1 wide, 1 no-ball");
  });

  it("is not said where nobody logged the balls, or some are missing: a 0 nobody counted is worse than none", () => {
    const bare = { ...inn, ball_by_ball: undefined };
    expect(ballsSaid(match, bare, undefined, bowler)).toBeNull();
    expect(ballsSaid(match, bare, [], bowler)).toBeNull();
    expect(ballsSaid(match, bare, match.innings![1]!.ball_by_ball, bowler)).toBeNull();
    expect(ballsSaid(match, { ...inn, ball_by_ball: inn.ball_by_ball!.slice(3) }, undefined, bowler)).toBeNull();
    // Nor before the first ball of theirs has come from the other phone.
    const running: Match = { ...match, status: "live" };
    expect(ballsSaid(running, { ...bare, is_completed: false }, match.innings![1]!.ball_by_ball, bowler)).toBeNull();
  });
});

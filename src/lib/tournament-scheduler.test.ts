import { describe, expect, it } from "vitest";
import {
  bracketMatches,
  finalByHand,
  generateGroupFixtures,
  generateRoundRobinFixtures,
  groupStandings,
  knockoutFirstRound,
  knockoutRoundLabel,
  missingFixtures,
  PLAY_ON,
  planNextRound,
  playOnWords,
  qualifiersFromGroups,
  remainingMatchesByTeam,
  splitIntoGroups,
  tableMatches,
  type BracketMatch,
  type KnockoutFixture,
  type NextRound,
  type PlanInput,
  type TableMark,
  type TournamentMatch,
} from "./tournament-scheduler";
import { nrrFigures } from "./tournament-standings";

const teams = (n: number) => Array.from({ length: n }, (_, i) => `t${i + 1}`);
const pairs = (fixtures: KnockoutFixture[]) =>
  fixtures.map((f) => `${f.homeTeamId}-${f.awayTeamId}`);

let nextId = 0;
function played(
  stage: "group" | "knockout",
  team1Id: string,
  team2Id: string,
  winnerId: string | null,
  extra: Partial<BracketMatch> = {},
): BracketMatch {
  nextId += 1;
  return {
    id: `m${nextId}`,
    stage,
    round: stage === "knockout" ? 1 : 1,
    group: null,
    team1Id,
    team2Id,
    status: "completed",
    winnerId,
    resultType: winnerId ? "win" : "tie",
    ...extra,
  };
}

/** Plays a planned knockout round: the home side (better seed) wins unless told. */
function playRound(
  fixtures: KnockoutFixture[],
  upsets: string[] = [],
): BracketMatch[] {
  return fixtures.map((f) =>
    played(
      "knockout",
      f.homeTeamId,
      f.awayTeamId,
      upsets.includes(f.awayTeamId) ? f.awayTeamId : f.homeTeamId,
      { round: f.round },
    ),
  );
}

describe("generateRoundRobinFixtures", () => {
  it("pairs every team once", () => {
    const fixtures = generateRoundRobinFixtures(teams(5));
    expect(fixtures).toHaveLength(10);
    const seen = new Set(
      fixtures.map((f) => [f.homeTeamId, f.awayTeamId].sort().join("-")),
    );
    expect(seen.size).toBe(10);
  });
});

describe("remainingMatchesByTeam", () => {
  const met = [
    { team1_id: "a", team2_id: "b", status: "completed", winning_team_id: "a" },
    { team1_id: "a", team2_id: "c", status: "live" },
    { team1_id: "b", team2_id: "a", status: "scheduled" },
    { team1_id: "b", team2_id: "c", status: "abandoned" },
  ];
  const left = (teamIds: string[], meetings: number) => {
    const found = remainingMatchesByTeam(teamIds, met, meetings);
    return found && Object.fromEntries(found);
  };

  it("counts those there are, and those nobody has made yet", () => {
    // Twice each: c has a second meeting with both to come.
    expect(left(["a", "b", "c"], 2)).toEqual({ a: 3, b: 2, c: 3 });
    // Of a league that is over: no more are made.
    expect(left([], Infinity)).toEqual({ a: 2, b: 1, c: 1 });
  });

  it("cannot tell once two meet more often than the format says", () => {
    expect(left(["a", "b", "c"], 1)).toBeNull();
  });
});

describe("knockoutRoundLabel", () => {
  it("names rounds by the teams in them", () => {
    expect(knockoutRoundLabel(2)).toBe("Final");
    expect(knockoutRoundLabel(4)).toBe("Semi-final");
    expect(knockoutRoundLabel(8)).toBe("Quarter-final");
    expect(knockoutRoundLabel(16)).toBe("Round of 16");
    expect(knockoutRoundLabel(6)).toBe("First round");
  });
});

describe("knockoutFirstRound", () => {
  it("pairs best against worst when the count is a power of two", () => {
    const { fixtures, byes } = knockoutFirstRound(teams(8));
    expect(byes).toEqual([]);
    expect(pairs(fixtures)).toEqual(["t1-t8", "t2-t7", "t3-t6", "t4-t5"]);
    expect(fixtures.map((f) => f.label)).toEqual([
      "Quarter-final 1",
      "Quarter-final 2",
      "Quarter-final 3",
      "Quarter-final 4",
    ]);
  });

  it("gives the top seeds byes down to a power of two", () => {
    expect(knockoutFirstRound(teams(6))).toMatchObject({
      byes: ["t1", "t2"],
    });
    expect(pairs(knockoutFirstRound(teams(6)).fixtures)).toEqual([
      "t3-t6",
      "t4-t5",
    ]);
    expect(knockoutFirstRound(teams(5)).byes).toEqual(["t1", "t2", "t3"]);
    expect(pairs(knockoutFirstRound(teams(5)).fixtures)).toEqual(["t4-t5"]);
    expect(knockoutFirstRound(teams(3)).byes).toEqual(["t1"]);
  });

  it("makes a two-team knockout the final", () => {
    const { fixtures } = knockoutFirstRound(teams(2));
    expect(fixtures).toEqual([
      {
        round: 1,
        slot: 1,
        label: "Final",
        homeTeamId: "t1",
        awayTeamId: "t2",
      },
    ]);
  });
});

describe("splitIntoGroups", () => {
  it("deals seeds in a snake so groups are balanced", () => {
    expect(splitIntoGroups(teams(8), 2)).toEqual([
      { name: "A", teamIds: ["t1", "t4", "t5", "t8"] },
      { name: "B", teamIds: ["t2", "t3", "t6", "t7"] },
    ]);
    const three = splitIntoGroups(teams(7), 3);
    expect(three.map((g) => g.teamIds.length)).toEqual([3, 2, 2]);
  });

  it("plays each group's rounds together", () => {
    const fixtures = generateGroupFixtures(splitIntoGroups(teams(8), 2));
    expect(fixtures).toHaveLength(12);
    expect(fixtures.slice(0, 4).map((f) => `${f.round}${f.group}`)).toEqual([
      "1A",
      "1A",
      "1B",
      "1B",
    ]);
  });
});

describe("groupStandings", () => {
  it("ranks by points, then net run rate", () => {
    const groups = [{ name: "A", teamIds: ["a", "b", "c"] }];
    // Innings in batting order: [team, runs, wickets, balls].
    type Inn = [string, number, number, number];
    const m = (x: string, y: string, w: string | null, innings: Inn[]) =>
      played("group", x, y, w, {
        group: "A",
        totals: nrrFigures(
          { overs_per_innings: 20, balls_per_over: 6 },
          innings.map(([team, runs, wickets, balls], i) => ({
            team_id: team,
            innings_number: i + 1,
            total_runs: runs,
            total_wickets: wickets,
            total_balls: balls,
          })),
        ),
        resultType: w ? "win" : "no_result",
      });
    const standings = groupStandings(groups, [
      m("a", "b", "a", [
        ["a", 180, 4, 120],
        ["b", 100, 10, 60],
      ]),
      m("b", "c", "b", [
        ["b", 150, 5, 120],
        ["c", 149, 5, 120],
      ]),
      m("c", "a", "c", [
        ["c", 160, 5, 120],
        ["a", 150, 5, 120],
      ]),
    ]).get("A")!;
    // Won with the last batter in, alone: not all out, so the overs they took.
    // Where nobody bats on alone, the last one was out on the winning runs.
    const chase = (last_man_stands: boolean) =>
      nrrFigures({ overs_per_innings: 8, wickets_per_innings: 5, last_man_stands }, [
        { team_id: "x", innings_number: 1, total_runs: 60, total_wickets: 6, total_balls: 40 },
        { team_id: "y", innings_number: 2, total_runs: 61, total_wickets: 5, total_balls: 30, target_runs: 61 },
      ]);
    expect(chase(true)).toEqual([
      { teamId: "x", runs: 60, overs: 8 },
      { teamId: "y", runs: 61, overs: 5 },
    ]);
    expect(chase(false)[1]).toEqual({ teamId: "y", runs: 61, overs: 8 });
    // All on 2 points: a has the best net run rate (b was all out, so
    // charged 20 overs, not 10).
    expect(standings.map((r) => [r.teamId, r.points])).toEqual([
      ["a", 2],
      ["c", 2],
      ["b", 2],
    ]);
    expect(standings[0]!.netRunRate).toBeCloseTo((330 / 40 - 260 / 40), 2);
  });

  it("gives a no result a point each and leaves net run rate alone", () => {
    const standings = groupStandings(
      [{ name: "A", teamIds: ["a", "b"] }],
      [
        played("group", "a", "b", null, {
          group: "A",
          status: "abandoned",
          resultType: "abandoned",
          totals: [{ teamId: "a", runs: 50, overs: 5 }],
        }),
      ],
    ).get("A")!;
    expect(standings.map((r) => [r.points, r.noResults, r.netRunRate])).toEqual([
      [1, 1, 0],
      [1, 1, 0],
    ]);
  });

  it("counts a drawn Test once, as a draw", () => {
    const standings = groupStandings(
      [{ name: "A", teamIds: ["a", "b"] }],
      [played("group", "a", "b", null, { group: "A", resultType: "draw" })],
    ).get("A")!;
    expect(standings.map((r) => [r.played, r.points, r.draws, r.noResults])).toEqual([
      [1, 1, 1, 0],
      [1, 1, 1, 0],
    ]);
  });

  it("leaves the runs of a match that was awarded out of net run rate, as the stored table does", () => {
    const [winner] = groupStandings(
      [{ name: "A", teamIds: ["a", "b"] }],
      [
        played("group", "a", "b", "a", {
          group: "A",
          status: "abandoned",
          totals: [
            { teamId: "a", runs: 90, overs: 10 },
            { teamId: "b", runs: 20, overs: 5 },
          ],
        }),
      ],
    ).get("A")!;
    expect(winner).toMatchObject({ teamId: "a", points: 2, netRunRate: 0 });
  });

  it("adds what the organisers gave or took before it ranks", () => {
    const table = groupStandings(
      [{ name: "A", teamIds: ["a", "b", "c"] }],
      [
        played("group", "a", "b", "a", { group: "A" }),
        played("group", "a", "c", "a", { group: "A" }),
        played("group", "b", "c", "b", { group: "A" }),
      ],
      [
        { team_id: "a", points_adjustment: -3 },
        { team_id: "c", points_adjustment: 1 },
      ],
    ).get("A")!;
    expect(table.map((r) => [r.teamId, r.points])).toEqual([["b", 2], ["a", 1], ["c", 1]]);
  });
});

/** A match as it is stored. */
const row = (
  team1_id: string,
  team2_id: string,
  more: Partial<TournamentMatch> = {},
): TournamentMatch => ({
  id: `${team1_id}${team2_id}`,
  status: "completed",
  result_type: "win",
  winning_team_id: team1_id,
  team1_id,
  team2_id,
  created_at: "2026-07-01T10:00:00.000Z",
  ...more,
});
const inGroup = (group_name: string) => ({ stage: "group", round: 1, group_name });

describe("bracketMatches", () => {
  const groups = [
    row("a1", "a2", inGroup("A")),
    row("a2", "a3", inGroup("A")),
    row("b1", "b2", inGroup("B")),
  ];
  const semi = row("a1", "b2", {
    stage: "knockout",
    round: 1,
    created_at: "2026-07-20T10:00:00.000Z",
  });
  const placeOf = (matches: TournamentMatch[], id: string) => {
    const found = bracketMatches(matches).find((m) => m.id === id);
    return found && [found.stage, found.group];
  };

  it("counts a match made by hand for the group both teams are in", () => {
    // Deleted and made again with New match, which asks for no group.
    expect(placeOf([...groups, row("a3", "a1")], "a3a1")).toEqual(["group", "A"]);
    expect(placeOf([...groups, row("a3", "b1")], "a3b1")).toEqual([null, null]);
    expect(placeOf([...groups, row("a3", "late")], "a3late")).toEqual([null, null]);
  });

  it("takes one made after the knockout for its group only when the group still lacks it", () => {
    const at = (created_at: string) => placeOf([...groups, semi, row("a2", "a1", { created_at })], "a2a1");
    // A second meeting made in time counts, as it does in the points table.
    expect(at("2026-07-19T10:00:00.000Z")).toEqual(["group", "A"]);
    // Later: a match for third place, or a final.
    const late = { created_at: "2026-07-21T10:00:00.000Z" };
    expect(at(late.created_at)).toEqual([null, null]);
    // Deleted after the semi-finals were made and made again; or washed out, and played now.
    expect(placeOf([...groups, semi, row("a3", "a1", late)], "a3a1")).toEqual(["group", "A"]);
    const washedOut = row("a1", "a3", { ...inGroup("A"), status: "abandoned", result_type: "abandoned", winning_team_id: null });
    expect(placeOf([...groups, semi, washedOut, row("a3", "a1", late)], "a3a1")).toEqual(["group", "A"]);
  });

  it("does not take a final drawn by hand for a match of the group both are from", () => {
    const byHand = [row("a1", "b2", { created_at: "2026-07-20T10:00:00.000Z" }), row("b1", "a2", { created_at: "2026-07-20T10:00:00.000Z", winning_team_id: "a2" })];
    const final = row("a2", "a1", { created_at: "2026-07-21T10:00:00.000Z" });
    expect(bracketMatches([...groups, ...byHand, final]).filter((m) => m.stage).map((m) => m.id)).toEqual(groups.map((m) => m.id));
  });

  it("lets a cup be played to its end whichever group match was made again by hand, and whoever won it", () => {
    const ends: Record<string, number> = {};
    for (const [n, groupCount, again] of [[6, 2, "before"], [8, 2, "before"], [12, 3, "before"], [8, 2, "after"]] as const) {
      const all = generateGroupFixtures(splitIntoGroups(teams(n), groupCount));
      const cups = all.flatMap((f, i) => [f.homeTeamId, f.awayTeamId].map((winner) => ({ i, winner })));
      for (const { i, winner } of cups) {
        const base = all.map((f, at) => row(f.homeTeamId, f.awayTeamId, at === i ? { winning_team_id: winner } : inGroup(f.group)));
        const planned = base.map((m, at) => (at === i ? { ...m, ...inGroup(all[i]!.group) } : m));
        const byHand = again === "before" ? base : base.map((m, at) => (at === i ? { ...m, created_at: "2026-07-25T10:00:00.000Z" } : m));
        const knockout: TournamentMatch[] = [];
        // Made after the semi-finals: until then the planner's own was there.
        const next = () => planNextRound({ format: "mixed", seeds: teams(n), matches: bracketMatches([...(knockout.length ? byHand : again === "before" ? base : planned), ...knockout]) });
        let plan = next();
        while (plan.kind === "knockout" && knockout.length < n) {
          knockout.push(...plan.fixtures.map((f) => row(f.homeTeamId, f.awayTeamId, { id: `k${knockout.length}${f.slot}`, stage: "knockout", round: f.round, created_at: "2026-07-20T10:00:00.000Z" })));
          plan = next();
        }
        const key = `${n} teams, ${again} the knockout: ${plan.kind}`;
        ends[key] = (ends[key] ?? 0) + 1;
      }
    }
    expect(ends).toEqual({
      "6 teams, before the knockout: complete": 12, "8 teams, before the knockout: complete": 24,
      "12 teams, before the knockout: complete": 36, "8 teams, after the knockout: complete": 24,
    });
  });
});

describe("tableMatches", () => {
  const on = (day: number) => ({ created_at: new Date(Date.UTC(2026, 6, day, 10)).toISOString() });
  const league = [row("a", "b", on(1)), row("a", "c", on(1)), row("b", "c", on(1))];
  const final = row("b", "a", { id: "final", stage: "knockout", round: 1, ...on(20) });
  const counted = (tournament_format: string, matches: TournamentMatch[], knockout_made_at?: string) =>
    tableMatches({ tournament_format, knockout_made_at }, matches).map((m) => m.id);

  it("are a league's without its final, and all of a cup's", () => {
    for (const format of ["league", "round_robin"]) expect(counted(format, [...league, final])).toEqual(["ab", "ac", "bc"]);
    for (const format of ["mixed", "knockout"]) expect(counted(format, [...league, final])).toEqual(["ab", "ac", "bc", "final"]);
    // No final was made: whoever meets again does so in the league.
    expect(counted("league", [...league, row("b", "a", on(2))])).toEqual(["ab", "ac", "bc", "ba"]);
  });

  it("leave out what was made by hand after the final: that one again, or a match for the third place", () => {
    const third = row("c", "b", { id: "third", ...on(21) });
    expect(counted("league", [...league, final, third])).toEqual(["ab", "ac", "bc"]);
    // The final itself was deleted, and made again with New match.
    expect(counted("league", [...league, row("b", "a", on(21)), third], on(20).created_at)).toEqual(["ab", "ac", "bc"]);
  });

  it("still have what the league lacked when its final was made", () => {
    const rained = row("b", "c", { ...on(1), status: "abandoned", result_type: "abandoned", winning_team_id: null });
    expect(counted("league", [row("a", "b", on(1)), rained, final, row("a", "c", on(21)), row("c", "b", on(22))])).toEqual(["ab", "bc", "ac", "cb"]);
    // Twice each: the second meeting is the league's, a third is not.
    expect(counted("round_robin", [...league, final, row("c", "b", on(21)), row("b", "c", { id: "again", ...on(22) })])).toEqual(["ab", "ac", "bc", "cb"]);
    // Rain in the league, and in the final: once that was over, the next is no match of the league.
    const wet = { status: "abandoned", result_type: "abandoned", winning_team_id: null };
    const over = { ...final, ...wet, actual_end_time: "2026-07-20T14:00:00.000Z" };
    expect(counted("league", [row("a", "b", { ...on(1), ...wet }), ...league.slice(1), over, row("b", "a", on(21))])).toEqual(["ab", "ac", "bc"]);
  });
});

describe("finalByHand", () => {
  const on = (day: number) => ({ created_at: new Date(Date.UTC(2026, 6, day, 10)).toISOString(), scheduled_at: new Date(Date.UTC(2026, 6, day + 1, 10)).toISOString() });
  const once = [row("a", "b", on(1)), row("a", "c", on(2)), row("b", "c", on(3))];
  const final = row("b", "a", { id: "final", ...on(9) });
  const found = (tournament_format: string, matches: TournamentMatch[], knockout_made_at?: string) => {
    const it = finalByHand({ tournament_format, knockout_made_at }, matches);
    return it && [it.match.id, it.marked];
  };

  it("is the last match of a league between two who had met as often as they do", () => {
    expect(found("league", once)).toBeNull();
    expect(found("league", [final, ...once])).toEqual(["final", false]);
    const twice = [...once, ...once.map((m) => row(m.team2_id, m.team1_id, on(5)))];
    expect(found("round_robin", twice)).toBeNull();
    expect(found("round_robin", [...twice, final])).toEqual(["final", false]);
    // A match that was put off until after it, and one for the third place before it.
    expect(found("league", [row("a", "b", on(1)), row("a", "c", on(12)), row("b", "c", on(3)), row("c", "b", { id: "third", ...on(8) }), final])).toEqual(["final", false]);
    expect(found("mixed", [...once, final])).toBeNull();
  });

  it("can be taken back when somebody said so of it, and not when it was made as the final", () => {
    const marked = { ...final, stage: "knockout", round: 1 };
    expect(found("league", [...once, marked], "2026-07-11T10:00:00.000Z")).toEqual(["final", true]);
    expect(found("league", [...once, marked], "2026-07-09T09:59:59.000Z")).toBeNull();
    expect(found("league", [...once, marked, { ...marked, id: "again" }], "2026-07-11T10:00:00.000Z")).toBeNull();
  });
});

describe("qualifiersFromGroups", () => {
  const row = (teamId: string, group: string) => ({
    teamId,
    group,
    played: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    draws: 0,
    noResults: 0,
    points: 0,
    netRunRate: 0,
    status: null,
  });

  it("lists winners first, then runners-up, so groups stay apart", () => {
    const seeds = qualifiersFromGroups(
      new Map([
        ["B", [row("b1", "B"), row("b2", "B"), row("b3", "B")]],
        ["A", [row("a1", "A"), row("a2", "A"), row("a3", "A")]],
      ]),
      2,
    );
    expect(seeds).toEqual(["a1", "b1", "a2", "b2"]);
    expect(pairs(knockoutFirstRound(seeds).fixtures)).toEqual(["a1-b2", "b1-a2"]);
  });

  it("puts no two of one group against each other at once, however many groups there are", () => {
    const standings = (groups: number) =>
      new Map(
        Array.from({ length: groups }, (_, g) => String.fromCharCode(65 + g)).map((group) => [
          group,
          [1, 2, 3, 4].map((place) => row(`${group}${place}`, group)),
        ]),
      );
    // A2 v B2 and C1 v C2, had they stayed as they stand in the tables.
    expect(qualifiersFromGroups(standings(3), 2)).toEqual(["A1", "B1", "C1", "A2", "C2", "B2"]);
    for (const groups of [2, 3, 4, 5, 6, 7, 8]) {
      for (const through of [1, 2, 3, 4]) {
        const seeds = qualifiersFromGroups(standings(groups), through);
        const places = seeds.map((t) => t[1]);
        // The winners first, then the runners-up, each once.
        expect(places).toEqual([...places].sort());
        expect(new Set(seeds).size).toBe(groups * through);
        const its = knockoutFirstRound(seeds).fixtures.filter((f) => f.homeTeamId[0] === f.awayTeamId[0]);
        expect(its, `${groups} groups, ${through} through`).toEqual([]);
      }
    }
  });
});

describe("planNextRound: knockout", () => {
  const seeds = teams(6);

  it("creates the first round with byes", () => {
    const plan = planNextRound({ format: "knockout", seeds, matches: [] });
    expect(plan).toMatchObject({ kind: "knockout", round: 1, byes: ["t1", "t2"] });
  });

  it("waits for the round to finish, and for ties to be decided", () => {
    const first = knockoutFirstRound(seeds).fixtures;
    const [a, b] = playRound(first);
    expect(
      planNextRound({
        format: "knockout",
        seeds,
        matches: [a!, { ...b!, status: "live", winnerId: null }],
      }),
    ).toEqual({ kind: "waiting", matchIds: [b!.id] });
    expect(
      planNextRound({
        format: "knockout",
        seeds,
        matches: [a!, { ...b!, winnerId: null, resultType: "tie" }],
      }),
    ).toEqual({ kind: "undecided", label: "First round", matchIds: [b!.id] });
  });

  it("re-seeds the survivors best against worst, through to the champion", () => {
    const round1 = playRound(knockoutFirstRound(seeds).fixtures, ["t6"]);
    const semis = planNextRound({ format: "knockout", seeds, matches: round1 });
    expect(semis).toMatchObject({ kind: "knockout", round: 2, label: "Semi-final" });
    // Alive in seed order: t1, t2 (byes), t4, t6 (upset).
    expect(pairs((semis as { fixtures: KnockoutFixture[] }).fixtures)).toEqual([
      "t1-t6",
      "t2-t4",
    ]);
    const round2 = playRound((semis as { fixtures: KnockoutFixture[] }).fixtures);
    const final = planNextRound({
      format: "knockout",
      seeds,
      matches: [...round1, ...round2],
    });
    expect(final).toMatchObject({ kind: "knockout", round: 3, label: "Final" });
    expect(pairs((final as { fixtures: KnockoutFixture[] }).fixtures)).toEqual([
      "t1-t2",
    ]);
    const round3 = playRound(
      (final as { fixtures: KnockoutFixture[] }).fixtures,
      ["t2"],
    );
    expect(
      planNextRound({
        format: "knockout",
        seeds,
        matches: [...round1, ...round2, ...round3],
      }),
    ).toEqual({ kind: "complete", championIds: ["t2"] });
  });

  it("refuses when the teams changed after the first round", () => {
    const round1 = playRound(knockoutFirstRound(seeds).fixtures);
    expect(
      planNextRound({ format: "knockout", seeds: teams(7), matches: round1 }),
    ).toMatchObject({ kind: "invalid" });
  });

  it("is none for a league without matches", () => {
    expect(
      planNextRound({ format: "league", seeds, matches: [] }),
    ).toMatchObject({ kind: "invalid" });
  });
});

describe("planNextRound: a match of the knockout that is gone", () => {
  /** So many minutes after the knockout was made. */
  const at = (minute: number) => new Date(Date.UTC(2026, 6, 10) + minute * 60_000).toISOString();
  /** A round as it was made in that minute, won by the better seeds. */
  const made = (fixtures: KnockoutFixture[], minute: number) =>
    playRound(fixtures).map((m, i) => ({ ...m, madeAt: at(minute), title: `${fixtures[i]!.label}: ${m.team1Id} vs ${m.team2Id}` }));
  const byHand = (a: string, b: string, minute: number, winnerId: string | null = a, more: Partial<BracketMatch> = {}) =>
    ({ ...played("knockout", a, b, winnerId), stage: null, round: null, madeAt: at(minute), ...more });
  const toPlay = { status: "scheduled", winnerId: null, resultType: null };
  const washedOut = { status: "abandoned", winnerId: null, resultType: "no_result" };
  const next = (n: number, matches: BracketMatch[], more: Partial<PlanInput> = {}) =>
    planNextRound({ format: "knockout", seeds: teams(n), knockoutSeeds: teams(n), knockoutMadeAt: at(0), matches, ...more });
  const [semi1, semi2] = made(knockoutFirstRound(teams(4)).fixtures, 0);
  const quarters = made(knockoutFirstRound(teams(8)).fixtures, 0);
  const semis = made(knockoutFirstRound(teams(4)).fixtures, 10).map((m) => ({ ...m, round: 2 }));
  const changed = { kind: "invalid", reason: "The teams no longer match the first round; schedule the next match by hand" };

  it("is offered again as it was, while others of its round are still to be played too", () => {
    const again = {
      kind: "knockout", round: 1, label: "Semi-final", byes: [], again: "Semi-final 2 was deleted",
      fixtures: [{ round: 1, slot: 2, label: "Semi-final 2", homeTeamId: "t2", awayTeamId: "t3" }],
    };
    expect(next(4, [semi1!])).toEqual(again);
    expect(next(4, [{ ...semi1!, ...toPlay }])).toEqual(again);
    expect(next(4, [{ ...semi1!, ...washedOut }])).toEqual(again);
    // Not those who had a bye: nothing is to be made for them.
    expect(next(6, made(knockoutFirstRound(teams(6)).fixtures, 0).slice(1))).toMatchObject({ label: "First round", byes: [], again: "First round 1 was deleted" });
  });

  it("is named with the others that are gone", () => {
    const gone = (...left: number[]) => next(8, left.map((i) => quarters[i - 1]!)) as { again?: string };
    expect(gone(2, 4).again).toBe("Quarter-final 1 and 3 were deleted");
    expect(gone(3).again).toBe("Quarter-final 1, 2 and 4 were deleted");
    // Whatever somebody called those that are left.
    expect(next(4, [{ ...semi1!, title: "The big one" }])).toMatchObject({ again: "Semi-final 2 was deleted" });
    expect(next(4, [{ ...semi2!, title: "The big one" }])).toMatchObject({ again: "Semi-final 1 was deleted" });
    // All of a round: it is the next one, as if it was never made.
    expect(next(8, quarters)).toMatchObject({ round: 2, label: "Semi-final", fixtures: [{}, {}] });
    expect(next(8, quarters)).toHaveProperty("again", undefined);
  });

  it("is played by those who are left over when a result was put right since", () => {
    const semi = (n: number, home: string, away: string) => ({ ...semis[0]!, title: `Semi-final ${n}: ${home} vs ${away}`, team1Id: home, team2Id: away, winnerId: home });
    const other = (...of: BracketMatch[]) => next(8, of) as Extract<NextRound, { kind: "knockout" }>;
    // t8 had won its quarter-final, and the semi-final it was to play in is deleted.
    const one = other(...quarters, semi(2, "t3", "t4"));
    expect([one.again, pairs(one.fixtures)]).toEqual(["Semi-final 1 was deleted", ["t1-t2"]]);
    // Now it is t8 that goes on, and not t1.
    const two = other({ ...quarters[0]!, winnerId: "t8" }, ...quarters.slice(1), semi(2, "t2", "t3"));
    expect([two.again, pairs(two.fixtures)]).toEqual(["Semi-final 1 was deleted", ["t4-t8"]]);
    // Two of sixteen: each match has a name of its own all the same.
    const lost = (m: BracketMatch) => ({ ...m, winnerId: m.team2Id });
    const [first, second, ...rest] = made(knockoutFirstRound(teams(16)).fixtures, 0);
    const quarter = { ...quarters[2]!, round: 2, madeAt: at(10) };
    expect(next(16, [lost(first!), lost(second!), ...rest, quarter])).toMatchObject({
      again: "Quarter-final 1, 2 and 4 were deleted",
      fixtures: [{ slot: 1, homeTeamId: "t4", awayTeamId: "t16" }, { slot: 2, homeTeamId: "t5", awayTeamId: "t15" }, { slot: 4, homeTeamId: "t7", awayTeamId: "t8" }],
    });
  });

  it("is not wanted once the round after it is there, and that round stays as it was made", () => {
    const final = { ...played("knockout", "t1", "t2", "t2"), round: 3, madeAt: at(20) };
    const over = { kind: "complete", championIds: ["t2"] };
    expect(next(8, [...quarters.slice(1), semis[1]!, final])).toEqual(over);
    expect(next(8, [...quarters, { ...semis[0]!, winnerId: "t4" }, semis[1]!, final])).toEqual(over);
    // Nobody can tell any more who won it.
    expect(next(8, [...quarters.slice(1), semis[1]!])).toEqual(changed);
    // All four of a semi-final play once more: two of them for the third place.
    const [first, third] = [["t3", "t1"], ["t4", "t2"]].map(([a, b]) => ({ ...played("knockout", a!, b!, a!), round: 2 }));
    expect(next(4, [semi1!, { ...semi2!, winnerId: "t3" }, first!, third!])).toEqual({ kind: "complete", championIds: ["t3"] });
    // One of them was made twice, and each side won once.
    expect(next(4, [semi1!, { ...semi1!, id: "twice", winnerId: "t4" }, semi2!])).toEqual(changed);
  });

  it("is not made for a team that was taken out", () => {
    expect(next(4, [semi1!], { seeds: ["t1", "t2", "t4"] })).toEqual(changed);
    expect(next(4, [semi1!], { seeds: ["t2", "t3"] })).toMatchObject({ again: "Semi-final 2 was deleted" });
  });

  it("is the one made by hand between the same two since the knockout was made", () => {
    const final = (home: string, away: string) => ({ kind: "knockout", round: 2, label: "Final", byes: [], fixtures: [{ round: 2, slot: 1, label: "Final", homeTeamId: home, awayTeamId: away }] });
    const replay = byHand("t3", "t2", 5);
    expect(next(4, [semi1!, { ...replay, ...toPlay }])).toEqual({ kind: "waiting", matchIds: [replay.id] });
    expect(next(4, [semi1!, replay])).toEqual(final("t1", "t3"));
    expect(next(4, [semi1!, { ...replay, ...washedOut }])).toEqual({ kind: "undecided", label: "Semi-final", matchIds: [replay.id] });
    // One they played before, or that others play.
    for (const other of [byHand("t3", "t2", -5), byHand("t3", "t2", 0), byHand("t3", "t4", 5), byHand("t3", "t2", 5, "t3", { madeAt: null })]) {
      expect(next(4, [semi1!, other])).toMatchObject({ again: "Semi-final 2 was deleted" });
    }
  });

  it("is the one with a round when there are both, unless that ended without a winner", () => {
    const replay = byHand("t2", "t3", 5, "t3");
    expect(next(4, [semi1!, { ...semi2!, madeAt: at(9), ...toPlay }, replay])).toEqual({ kind: "waiting", matchIds: [semi2!.id] });
    expect(next(4, [replay, semi1!, { ...semi2!, madeAt: at(9) }])).toMatchObject({ label: "Final", fixtures: [{ homeTeamId: "t1", awayTeamId: "t2" }] });
    expect(next(4, [semi1!, { ...semi2!, ...washedOut }])).toEqual({ kind: "undecided", label: "Semi-final", matchIds: [semi2!.id] });
    expect(next(4, [semi1!, { ...semi2!, ...washedOut }, replay])).toMatchObject({ label: "Final", fixtures: [{ homeTeamId: "t1", awayTeamId: "t3" }] });
    // Of those made by hand, the last one.
    const last = byHand("t2", "t3", 7, "t2");
    for (const both of [[replay, last], [last, replay]]) {
      expect(next(4, [semi1!, ...both])).toMatchObject({ fixtures: [{ homeTeamId: "t1", awayTeamId: "t2" }] });
      expect(next(4, [semi1!, ...both.map((m) => (m === last ? { ...m, ...washedOut } : m))])).toMatchObject({ fixtures: [{ homeTeamId: "t1", awayTeamId: "t3" }] });
    }
  });

  it("can be the final, made by hand after the round before", () => {
    const others = byHand("t3", "t4", 12);
    expect(next(4, [semi1!, semi2!, others])).toMatchObject({ kind: "knockout", label: "Final" });
    expect(next(4, [semi1!, semi2!, others, byHand("t2", "t1", 12)])).toEqual({ kind: "complete", championIds: ["t2"] });
    // They met before the semi-finals were made: that was no final.
    expect(next(8, [...quarters, ...semis, byHand("t2", "t1", 5)])).toMatchObject({ kind: "knockout", label: "Final" });
    // It can be all that is left of a knockout; then it has begun as long as somebody plays it.
    expect(next(2, [byHand("t2", "t1", 5)])).toEqual({ kind: "complete", championIds: ["t2"] });
    expect(next(2, [byHand("t2", "t1", 5)], { knockoutMadeAt: null })).toMatchObject({ kind: "knockout", label: "Final", seeds: ["t1", "t2"] });
    expect(next(4, [byHand("t2", "t3", 5)])).toMatchObject({ label: "Semi-final", fixtures: [{ label: "Semi-final 1" }] });
  });

  describe("and one that nobody won", () => {
    const wet = (m: BracketMatch, ...through: string[]) => ({ ...m, ...washedOut, endedAt: at(9), ...(through.length ? { through } : {}) });
    const final = (home: string, away: string) => ({ kind: "knockout", label: "Final", fixtures: [{ homeTeamId: home, awayTeamId: away }] });

    it("has go on whom the organisers put through, one of its two", () => {
      expect(next(4, [semi1!, wet(semi2!, "t2")])).toMatchObject(final("t1", "t2"));
      expect(next(4, [semi1!, wet(semi2!, "t3")])).toMatchObject(final("t1", "t3"));
      expect(next(4, [semi1!, { ...wet(semi2!, "t3"), status: "completed", resultType: "tie" }])).toMatchObject(final("t1", "t3"));
      // Somebody else, or both of them: that says nothing.
      expect(next(4, [semi1!, wet(semi2!, "t9")])).toMatchObject({ kind: "undecided", matchIds: [semi2!.id] });
      expect(next(4, [semi1!, wet(semi2!, "t2", "t3")])).toMatchObject({ kind: "undecided", matchIds: [semi2!.id] });
      // Two were washed out: the other is still asked about.
      const [q1, q2, ...rest] = quarters;
      expect(next(8, [wet(q1!, "t8"), wet(q2!), ...rest])).toEqual({ kind: "undecided", label: "Quarter-final", matchIds: [q2!.id] });
      // The best of those that are left still plays the worst.
      expect(next(8, [wet(q1!, "t8"), wet(q2!, "t7"), ...rest])).toMatchObject({ label: "Semi-final", fixtures: [{ homeTeamId: "t3", awayTeamId: "t8" }, { homeTeamId: "t4", awayTeamId: "t7" }] });
    });

    it("goes by who wins it after all, or when it is played again", () => {
      const chosen = wet(semi2!, "t3");
      expect(next(4, [semi1!, { ...chosen, status: "completed", resultType: "win", winnerId: "t2" }])).toMatchObject(final("t1", "t2"));
      expect(next(4, [semi1!, { ...chosen, ...toPlay, status: "live" }])).toEqual({ kind: "waiting", matchIds: [semi2!.id] });
      const replay = byHand("t2", "t3", 12, "t2");
      expect(next(4, [semi1!, chosen, { ...replay, ...toPlay }])).toEqual({ kind: "waiting", matchIds: [replay.id] });
      expect(next(4, [semi1!, chosen, replay])).toMatchObject(final("t1", "t2"));
      // Rain again: what was said still stands.
      expect(next(4, [semi1!, chosen, wet(replay)])).toMatchObject(final("t1", "t3"));
    });

    it("goes by who plays the round after it", () => {
      const inFinal = (a: string, b: string) => ({ ...played("knockout", a, b, null), round: 2, madeAt: at(20), ...toPlay });
      const made = inFinal("t1", "t2");
      expect(next(4, [semi1!, wet(semi2!, "t3"), made])).toEqual({ kind: "waiting", matchIds: [made.id] });
      // Made with New match since, for the other of the two.
      const hand = byHand("t2", "t1", 20, null, toPlay);
      expect(next(4, [semi1!, wet(semi2!, "t3"), hand])).toEqual({ kind: "waiting", matchIds: [hand.id] });
      // The two who are out play for the third place, though they are the better seeds.
      expect(next(4, [wet(semi1!, "t4"), wet(semi2!, "t3"), byHand("t1", "t2", 12)])).toMatchObject(final("t3", "t4"));
    });

    it("gives the cup to whom they say, or to both", () => {
      const last = { ...played("knockout", "t1", "t2", null), round: 2, madeAt: at(20) };
      expect(next(4, [semi1!, semi2!, wet(last)])).toEqual({ kind: "undecided", label: "Final", matchIds: [last.id] });
      expect(next(4, [semi1!, semi2!, wet(last, "t2")])).toEqual({ kind: "complete", championIds: ["t2"] });
      expect(next(4, [semi1!, semi2!, wet(last, "t2", "t1")])).toEqual({ kind: "complete", championIds: ["t1", "t2"] });
      // Played again after all.
      const replay = byHand("t1", "t2", 40, "t1");
      expect(next(4, [semi1!, semi2!, wet(last, "t1", "t2"), { ...replay, ...toPlay }])).toEqual({ kind: "waiting", matchIds: [replay.id] });
      expect(next(4, [semi1!, semi2!, wet(last, "t1", "t2"), replay])).toEqual({ kind: "complete", championIds: ["t1"] });
    });

    it("is no win in the tables: only the planner reads it", () => {
      const row = { id: "g", stage: "group", group_name: "A", team1_id: "t1", team2_id: "t2", status: "abandoned", result_type: "no_result", winning_team_id: null, through: { team_ids: ["t1"], cup: false } };
      const [match] = bracketMatches([row]);
      expect(match).toMatchObject({ winnerId: null, through: ["t1"] });
      expect(groupStandings([{ name: "A", teamIds: ["t1", "t2"] }], [match!]).get("A")).toMatchObject([
        { teamId: "t1", wins: 0, noResults: 1, points: 1 }, { teamId: "t2", losses: 0, noResults: 1, points: 1 },
      ]);
    });
  });

  it("is offered in a knockout whose teams were not kept only when the titles left tell which it was", () => {
    const older = { knockoutSeeds: null, knockoutMadeAt: null };
    expect(next(4, [semi1!], older)).toMatchObject({ again: "Semi-final 2 was deleted", fixtures: [{ homeTeamId: "t2", awayTeamId: "t3" }] });
    expect(next(4, [semi1!, byHand("t3", "t2", 5)], older)).toMatchObject({ label: "Final", fixtures: [{ homeTeamId: "t1", awayTeamId: "t3" }] });
    expect(next(4, [semi1!, byHand("t3", "t2", -5)], older)).toMatchObject({ again: "Semi-final 2 was deleted" });
    expect(next(4, [semi1!, byHand("t3", "t2", 5)], { knockoutMadeAt: null })).toMatchObject({ label: "Final" });
    expect(next(4, [{ ...semi1!, title: "The big one" }], older)).toEqual(changed);
    // A team came late: with it, the first round would have had one match more.
    expect(next(7, made(knockoutFirstRound(teams(6)).fixtures, 0), older)).toEqual(changed);
  });
});

describe("planNextRound: mixed", () => {
  const seeds = teams(8);

  it("creates the groups first", () => {
    const plan = planNextRound({ format: "mixed", seeds, matches: [], groupCount: 2 });
    expect(plan.kind).toBe("groups");
    if (plan.kind !== "groups") return;
    expect(plan.groups.map((g) => g.teamIds.length)).toEqual([4, 4]);
    expect(plan.fixtures).toHaveLength(12);
    expect(
      planNextRound({ format: "mixed", seeds: teams(3), matches: [], groupCount: 2 }),
    ).toMatchObject({ kind: "invalid" });
  });

  it("takes the top teams of each group into the knockout, then carries on", () => {
    const plan = planNextRound({ format: "mixed", seeds, matches: [], groupCount: 2 });
    if (plan.kind !== "groups") throw new Error("expected groups");
    // The better seed wins every group match.
    const rank = (t: string) => Number(t.slice(1));
    const groupMatches = plan.fixtures.map((f) => {
      const winner = rank(f.homeTeamId) < rank(f.awayTeamId) ? f.homeTeamId : f.awayTeamId;
      return played("group", f.homeTeamId, f.awayTeamId, winner, {
        group: f.group,
        round: f.round,
      });
    });
    expect(
      planNextRound({
        format: "mixed",
        seeds,
        matches: [{ ...groupMatches[0]!, status: "scheduled", winnerId: null }, ...groupMatches.slice(1)],
      }),
    ).toMatchObject({ kind: "waiting" });

    const semis = planNextRound({
      format: "mixed",
      seeds,
      matches: groupMatches,
      qualifiersPerGroup: 2,
    });
    // Group A: t1 t4 t5 t8, group B: t2 t3 t6 t7 -> A1 t1, B1 t2, A2 t4, B2 t3.
    expect(semis).toMatchObject({ kind: "knockout", round: 1, label: "Semi-final" });
    const semiFixtures = (semis as { fixtures: KnockoutFixture[] }).fixtures;
    expect(pairs(semiFixtures)).toEqual(["t1-t3", "t2-t4"]);

    // Later rounds work out who went through from the first round played,
    // whatever is passed now.
    const ko = playRound(semiFixtures);
    const final = planNextRound({
      format: "mixed",
      seeds,
      matches: [...groupMatches, ...ko],
      qualifiersPerGroup: 3,
    });
    expect(final).toMatchObject({ kind: "knockout", round: 2, label: "Final" });
    expect(pairs((final as { fixtures: KnockoutFixture[] }).fixtures)).toEqual([
      "t1-t2",
    ]);
  });
});

describe("planNextRound: what the organisers set in the table", () => {
  // Group A: a1 beats all, then a2, then a3; group B the same.
  const league = (g: string) => [
    played("group", `${g}1`, `${g}2`, `${g}1`, { group: g.toUpperCase() }),
    played("group", `${g}1`, `${g}3`, `${g}1`, { group: g.toUpperCase() }),
    played("group", `${g}2`, `${g}3`, `${g}2`, { group: g.toUpperCase() }),
  ];
  const groups = [...league("a"), ...league("b")];
  const seeds = ["a1", "b1", "a2", "b2", "a3", "b3"];
  const next = (matches: BracketMatch[], table: TableMark[] = [], qualifiersPerGroup = 2, knockoutSeeds?: string[]) =>
    planNextRound({ format: "mixed", seeds, matches, table, qualifiersPerGroup, knockoutSeeds });
  const planned = (...of: Parameters<typeof next>) => {
    const plan = next(...of);
    return plan.kind === "knockout" ? pairs(plan.fixtures) : plan;
  };
  const out = (team_id: string) => ({ team_id, qualification_status: "eliminated" });
  const through = (team_id: string) => ({ team_id, qualification_status: "qualified" });

  it("takes points off a team before it says who goes through", () => {
    expect(planned(groups)).toEqual(["a1-b2", "b1-a2"]);
    expect(planned(groups, [{ team_id: "a2", points_adjustment: -3 }])).toEqual(["a1-b2", "b1-a3"]);
  });

  it("leaves out a team that was put out, whatever its points", () => {
    expect(planned(groups, [out("a1")])).toEqual(["a2-b2", "b1-a3"]);
    expect(planned(groups, [out("a1")], 3)).toEqual({
      kind: "invalid",
      reason: "Choose 1 to 2 teams through from each group",
    });
  });

  it("takes a team that was put through before better ones, in the place it has", () => {
    expect(planned(groups, [through("a3")])).toEqual(["a1-b2", "b1-a3"]);
    // More of them than places: the best of them.
    expect(planned(groups, [through("a3"), through("a2")], 1)).toEqual(["a2-b1"]);
  });

  it("has nobody to choose from in a group where all are out", () => {
    expect(planned(groups, ["a1", "a2", "a3"].map(out))).toEqual({
      kind: "invalid",
      reason: "All teams of a group are out",
    });
  });

  it("makes no first round and no group with a team that is out", () => {
    const plan = planNextRound({ format: "knockout", seeds: teams(5), matches: [], table: [out("t2")] });
    expect(pairs((plan as { fixtures: KnockoutFixture[] }).fixtures)).toEqual(["t1-t5", "t3-t4"]);
    const groups = planNextRound({ format: "mixed", seeds: teams(5), matches: [], table: [out("t2")] });
    expect(groups).toMatchObject({ kind: "groups", groups: [{ teamIds: ["t1", "t5"] }, { teamIds: ["t3", "t4"] }] });
  });

  describe("once the knockout is made", () => {
    const semis = playRound([
      { round: 1, slot: 1, label: "", homeTeamId: "a1", awayTeamId: "b2" },
      { round: 1, slot: 2, label: "", homeTeamId: "b1", awayTeamId: "a2" },
    ]);
    const final = played("knockout", "a1", "b1", "b1", { round: 2 });
    const over = { kind: "complete", championIds: ["b1"] };

    it("stays as it was made, whatever is set after", () => {
      expect(next([...groups, ...semis, final])).toEqual(over);
      // Those who lost in it are marked as out; points are taken from one that went through.
      expect(next([...groups, ...semis, final], ["b2", "a2", "a1", "a3"].map(out))).toEqual(over);
      expect(next([...groups, ...semis, final], [{ team_id: "a2", points_adjustment: -4 }])).toEqual(over);
      expect(next([...groups, ...semis, final], [{ team_id: "a1", points_adjustment: -4 }])).toEqual(over);
      expect(planned([...groups, ...semis], [out("b2"), out("a2")])).toEqual(["a1-b1"]);
    });

    it("goes on from the first round that the organisers' word gave", () => {
      const other = playRound([
        { round: 1, slot: 1, label: "", homeTeamId: "a1", awayTeamId: "b2" },
        { round: 1, slot: 2, label: "", homeTeamId: "b1", awayTeamId: "a3" },
      ]);
      const kept = ["a1", "b1", "a3", "b2"];
      expect(planned([...groups, ...other], [out("a2")], 2, kept)).toEqual(["a1-b1"]);
      expect(planned([...groups, ...other], [out("a2"), out("a3"), out("b2")], 2, kept)).toEqual(["a1-b1"]);
    });

    it("stays as it was made when matches made by hand did not count yet", () => {
      // Made with New match before the knockout; then a3 would have been second.
      const wins = (winner: string, loser: string) => [1, 2].map(() => played("group", winner, loser, winner, { group: "A", round: null }));
      const byHand = wins("a3", "a2");
      expect(next([...groups, ...byHand, ...semis, final])).toEqual(over);
      // One of each of three groups: a1 went straight into the final, though by them a2 was first.
      const [first] = playRound([{ round: 1, slot: 1, label: "", homeTeamId: "b1", awayTeamId: "c1" }]);
      expect(planned([...groups, ...league("c"), ...wins("a2", "a1"), first!])).toEqual(["a1-b1"]);
      // One of them was never played: nobody waits for it now.
      const never = { ...byHand[0]!, status: "scheduled", winnerId: null, resultType: null };
      expect(planned([...groups, never])).toEqual({ kind: "waiting", matchIds: [never.id] });
      expect(next([...groups, never, ...semis, final])).toEqual(over);
    });

    it("never names a champion who did not win the final", () => {
      // Three groups, one of each: a1 goes straight into the final and wins it.
      const three = [...groups, ...league("c")];
      const [first] = playRound([{ round: 1, slot: 1, label: "", homeTeamId: "b1", awayTeamId: "c1" }]);
      const won = played("knockout", "a1", "b1", "a1", { round: 2 });
      const since = [{ team_id: "a1", points_adjustment: -4 }];
      const all = { format: "mixed", seeds, matches: [...three, first!, won] };
      expect(planNextRound(all)).toEqual({ kind: "complete", championIds: ["a1"] });
      expect(planNextRound({ ...all, table: since })).toEqual({ kind: "complete", championIds: ["a1"] });
      // Results of its group put right since: a2 was first, and never played on.
      const corrected = three.map((m) => (m.team1Id === "a1" ? { ...m, winnerId: m.team2Id } : m));
      expect(planNextRound({ ...all, matches: [...corrected, first!, won] })).toMatchObject({ kind: "invalid" });
    });

    it("keeps a knockout without groups too", () => {
      const first = playRound(knockoutFirstRound(teams(4)).fixtures);
      const last = played("knockout", "t1", "t2", "t2", { round: 2 });
      const all = { format: "knockout", seeds: teams(4), matches: [...first, last] };
      expect(planNextRound({ ...all, table: ["t4", "t3", "t1"].map(out) })).toEqual({ kind: "complete", championIds: ["t2"] });
    });
  });
});

describe("missingFixtures: everyone meets everyone twice", () => {
  const met = (home: string, away: string) => ({ team1_id: home, team2_id: away });
  const said = (left: ReturnType<typeof missingFixtures>) => left.map((f) => `${f.homeTeamId}-${f.awayTeamId}`);
  const other = (pair: string) => pair.split("-").reverse().join("-");
  const matchesOf = (left: ReturnType<typeof missingFixtures>) => left.map((f) => met(f.homeTeamId, f.awayTeamId));

  it("has the second half after the first, home and away swapped", () => {
    for (const n of [2, 3, 4, 7]) {
      const once = missingFixtures(teams(n), []);
      const twice = missingFixtures(teams(n), [], 2);
      const rounds = once.at(-1)!.round;
      expect(said(twice)).toEqual([...said(once), ...said(once).map(other)]);
      expect(twice.map((f) => f.round)).toEqual([...once.map((f) => f.round), ...once.map((f) => f.round + rounds)]);
      expect(twice.map((f) => f.turn)).toEqual(twice.map((f) => f.round));
    }
  });

  it("lacks one for two who met once, the other way round, and none for two who met twice", () => {
    expect(said(missingFixtures(["a", "b"], [met("b", "a")], 2))).toEqual(["a-b"]);
    expect(said(missingFixtures(["a", "b"], [met("a", "b")], 2))).toEqual(["b-a"]);
    // By hand both were put the same way: it is two all the same.
    expect(missingFixtures(["a", "b"], [met("a", "b"), met("a", "b")], 2)).toEqual([]);
    expect(missingFixtures(["a", "b"], [met("b", "a")])).toEqual([]);
    // Whoever made the first half, the second begins on the day that is chosen, with no more rounds than it needs.
    for (const first of [matchesOf(missingFixtures(teams(4), [])), [met("t1", "t2"), met("t3", "t1"), met("t1", "t4"), met("t2", "t3"), met("t4", "t2"), met("t3", "t4")]]) {
      const left = missingFixtures(teams(4), first, 2);
      expect(said(left).sort()).toEqual(first.map((m) => `${m.team2_id}-${m.team1_id}`).sort());
      expect(left.map((f) => f.turn)).toEqual([1, 1, 2, 2, 3, 3]);
    }
  });

  it("makes one that was deleted again as it was, whichever of the two", () => {
    const all = missingFixtures(teams(5), [], 2);
    for (const gone of all) {
      const rest = matchesOf(all.filter((f) => f !== gone));
      expect(missingFixtures(teams(5), rest, 2)).toEqual([{ ...gone, turn: 1 }]);
    }
  });
});

describe("planNextRound: a league", () => {
  const on = (day: number) => ({ created_at: new Date(Date.UTC(2026, 6, day, 10)).toISOString(), actual_end_time: new Date(Date.UTC(2026, 6, day, 14)).toISOString() });
  const rank = (t: string) => Number(t.slice(1));
  /** Everyone against everyone on that day: the better one wins. */
  const all = (ids: string[], day = 1) =>
    generateRoundRobinFixtures(ids).map(({ homeTeamId: a, awayTeamId: b }) => row(a, b, { id: `${a}${b}${day}`, winning_team_id: rank(a) < rank(b) ? a : b, ...on(day) }));
  const five = all(teams(5));
  const next = (seeds: string[], matches: TournamentMatch[], more: Partial<PlanInput> = {}) => {
    const format = more.format ?? "league";
    return planNextRound({ format, seeds, matches: bracketMatches(matches, { tournament_format: format, knockout_made_at: more.knockoutMadeAt }), ...more });
  };
  const planned = (...of: Parameters<typeof next>) => {
    const plan = next(...of);
    return plan.kind === "knockout" ? pairs(plan.fixtures) : plan;
  };
  const toPlay = { status: "scheduled", winning_team_id: null, result_type: null, actual_end_time: null };
  const washedOut = { status: "abandoned", winning_team_id: null, result_type: "abandoned" };

  it("goes on with its final, its first four or another number, from the table", () => {
    expect(next(teams(5), five)).toEqual({
      kind: "knockout", round: 1, label: "Final", byes: [], seeds: ["t1", "t2"], left: 0,
      fixtures: [{ round: 1, slot: 1, label: "Final", homeTeamId: "t1", awayTeamId: "t2" }],
    });
    expect(next(teams(5), five, { qualifiersPerGroup: 4 })).toMatchObject({ label: "Semi-final", byes: [] });
    expect(planned(teams(5), five, { qualifiersPerGroup: 4 })).toEqual(["t1-t4", "t2-t3"]);
    // The second and the third play for the final.
    expect(next(teams(5), five, { qualifiersPerGroup: 3 })).toMatchObject({ label: "First round", byes: ["t1"] });
    expect(planned(teams(5), five, { qualifiersPerGroup: 3 })).toEqual(["t2-t3"]);
    expect(planned(teams(5), five, { qualifiersPerGroup: 5 })).toEqual(["t4-t5"]);
    expect(planned(teams(5), five, { format: "round_robin" })).toEqual(["t1-t2"]);
  });

  it("goes by the order of the table that everybody sees", () => {
    // Level on points and on net run rate: by who it is, there and here.
    const level = [row("a", "b"), row("b", "c"), row("c", "a")];
    expect(planned(["c", "b", "a"], level)).toEqual(["a-b"]);
    const innings = (home: number, away: number) => ["b", "c"].map((team_id, i) => ({ team_id, innings_number: i + 1, total_runs: [home, away][i]!, total_wickets: 5, total_balls: 120 }));
    // Too close for the two figures it shows: 0.004 of a run an over.
    expect(planned(["c", "b", "a"], [level[0]!, { ...level[1]!, overs_per_innings: 20, innings: innings(100.08, 100) }, level[2]!])).toEqual(["a-b"]);
    expect(planned(["c", "b", "a"], [level[0]!, { ...level[1]!, overs_per_innings: 20, innings: innings(110, 100) }, level[2]!])).toEqual(["b-a"]);
  });

  it("does as the organisers set it there", () => {
    const set = (...table: TableMark[]) => planned(teams(5), five, { table });
    expect(set({ team_id: "t2", points_adjustment: -4 })).toEqual(["t1-t3"]);
    expect(set({ team_id: "t1", qualification_status: "eliminated" })).toEqual(["t2-t3"]);
    expect(set({ team_id: "t5", qualification_status: "qualified" })).toEqual(["t1-t5"]);
  });

  it("can be planned before its last match, and says how many are to come", () => {
    const [first, second, ...rest] = five;
    expect(next(teams(5), [{ ...first!, ...toPlay }, second!, ...rest])).toMatchObject({ label: "Final", left: 1 });
    // One that nobody has made yet is to come as well.
    expect(next(teams(5), [{ ...first!, ...toPlay }, ...rest])).toMatchObject({ label: "Final", left: 2 });
    // Rain ended one, and one was called off: they are over all the same.
    expect(next(teams(5), [{ ...first!, ...washedOut }, { ...second!, ...toPlay, status: "cancelled" }, ...rest])).toMatchObject({ left: 0 });
    // Twice each it is only half over.
    expect(next(teams(5), five, { format: "round_robin" })).toMatchObject({ label: "Final", left: 10 });
    expect(next(teams(5), [...five, ...all(teams(5), 5)], { format: "round_robin" })).toMatchObject({ label: "Final", left: 0 });
    // Nor does the final wait for matches that nobody made with a team that is out.
    const without = five.filter((m) => ![m.team1_id, m.team2_id].includes("t5"));
    expect(next(teams(5), without)).toMatchObject({ left: 4 });
    expect(next(teams(5), without, { table: [{ team_id: "t5", qualification_status: "eliminated" }] })).toMatchObject({ left: 0 });
  });

  it("says in whole sentences who plays on", () => {
    expect(PLAY_ON.map(playOnWords)).toEqual([
      "The first two play the final",
      "The first four play semi-finals",
      "The second and third play for a place in the final",
      "The first five go on",
      "The first six go on",
      "The first seven go on",
      "The first eight play quarter-finals",
    ]);
  });

  it("says what is missing", () => {
    const why = (...of: Parameters<typeof next>) => (next(...of) as { reason?: string }).reason;
    expect(why(teams(5), [])).toBe("Make the league's matches first");
    for (const n of [1, 6]) expect(why(teams(5), five, { qualifiersPerGroup: n })).toBe("Choose 2 to 5 teams");
    expect(why(["t1"], five)).toBe("At least 2 teams are needed for a knockout");
  });

  describe("once its final or semi-finals are made", () => {
    const made = { knockoutMadeAt: "2026-07-10T09:00:00.000Z" };
    const ko = (a: string, b: string, title: string, more: Partial<TournamentMatch> = {}) => row(a, b, { id: title, title: `${title}: ${a} vs ${b}`, stage: "knockout", round: 1, ...on(10), ...more });
    const final = ko("t1", "t2", "Final", { winning_team_id: "t2" });
    const two = { ...made, knockoutSeeds: ["t1", "t2"] };
    const four = { ...made, knockoutSeeds: teams(4) };
    const semis = [ko("t1", "t4", "Semi-final 1"), ko("t2", "t3", "Semi-final 2", { winning_team_id: "t3" })];

    it("goes on as every knockout does", () => {
      expect(next(teams(5), [...five, { ...final, ...toPlay }], two)).toEqual({ kind: "waiting", matchIds: ["Final"] });
      expect(next(teams(5), [...five, final], two)).toEqual({ kind: "complete", championIds: ["t2"] });
      expect(next(teams(5), [...five, { ...final, ...washedOut }], two)).toEqual({ kind: "undecided", label: "Final", matchIds: ["Final"] });
      expect(next(teams(5), [...five, { ...final, ...washedOut, through: { team_ids: ["t1", "t2"], cup: true, at: on(11).created_at } }], two)).toEqual({ kind: "complete", championIds: ["t1", "t2"] });
      expect(next(teams(5), [...five, ...semis], four)).toMatchObject({ kind: "knockout", round: 2, label: "Final", fixtures: [{ homeTeamId: "t1", awayTeamId: "t3" }] });
      expect(next(teams(5), [...five, ...semis], four)).not.toHaveProperty("left");
    });

    it("is made again where a match of it was deleted, and all of it as it was before", () => {
      expect(next(teams(5), [...five, semis[0]!], four)).toMatchObject({ again: "Semi-final 2 was deleted", fixtures: [{ homeTeamId: "t2", awayTeamId: "t3" }] });
      // Both are gone: the first four again, and by the table as it is now.
      const table = [{ team_id: "t1", points_adjustment: -7 }];
      expect(planned(teams(5), five, { ...four, table })).toEqual(["t2-t1", "t3-t4"]);
      expect(planned(teams(5), five, { ...two, table })).toEqual(["t2-t3"]);
      // Or with New match: the two had met in the league.
      expect(next(teams(5), [...five, row("t2", "t1", on(12))], two)).toEqual({ kind: "complete", championIds: ["t2"] });
    });

    it("does not wait for a match of the league, nor takes one for its own", () => {
      const [last, ...rest] = five;
      expect(next(teams(5), [{ ...last!, ...toPlay }, ...rest, final], two)).toEqual({ kind: "complete", championIds: ["t2"] });
      // Twice each, and the second meeting of the two was made after the final: rain ended that one.
      const second = row("t2", "t1", { id: "second", ...on(12) });
      const wet = { ...final, ...washedOut, actual_end_time: on(20).actual_end_time };
      expect(next(teams(5), [...five, second, wet], { ...two, format: "round_robin" })).toEqual({ kind: "undecided", label: "Final", matchIds: ["Final"] });
      // Once that was over, the next one between them is the final once more.
      expect(next(teams(5), [...five, wet, row("t2", "t1", on(21))], two)).toEqual({ kind: "complete", championIds: ["t2"] });
    });

    it("can be one of a cup that was made a league since", () => {
      expect(next(teams(5), [...five, final])).toEqual({ kind: "complete", championIds: ["t2"] });
      expect(next(teams(5), [final])).toMatchObject({ kind: "invalid" });
    });
  });
});

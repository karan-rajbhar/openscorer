import { describe, expect, it } from "vitest";
import {
  bracketMatches,
  generateGroupFixtures,
  generateRoundRobinFixtures,
  groupStandings,
  knockoutFirstRound,
  knockoutRoundLabel,
  planNextRound,
  qualifiersFromGroups,
  remainingMatchesByTeam,
  splitIntoGroups,
  type BracketMatch,
  type KnockoutFixture,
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
    expect(placeOf([...groups, row("a3", "b1")], "a3b1")).toBeUndefined();
    expect(placeOf([...groups, row("a3", "late")], "a3late")).toBeUndefined();
  });

  it("takes one made after the knockout for its group only when the group still lacks it", () => {
    const at = (created_at: string) => placeOf([...groups, semi, row("a2", "a1", { created_at })], "a2a1");
    // A second meeting made in time counts, as it does in the points table.
    expect(at("2026-07-19T10:00:00.000Z")).toEqual(["group", "A"]);
    // Later: a match for third place, or a final.
    const late = { created_at: "2026-07-21T10:00:00.000Z" };
    expect(at(late.created_at)).toBeUndefined();
    // Deleted after the semi-finals were made and made again; or washed out, and played now.
    expect(placeOf([...groups, semi, row("a3", "a1", late)], "a3a1")).toEqual(["group", "A"]);
    const washedOut = row("a1", "a3", { ...inGroup("A"), status: "abandoned", result_type: "abandoned", winning_team_id: null });
    expect(placeOf([...groups, semi, washedOut, row("a3", "a1", late)], "a3a1")).toEqual(["group", "A"]);
  });

  it("does not take a final drawn by hand for a match of the group both are from", () => {
    const byHand = [row("a1", "b2", { created_at: "2026-07-20T10:00:00.000Z" }), row("b1", "a2", { created_at: "2026-07-20T10:00:00.000Z", winning_team_id: "a2" })];
    const final = row("a2", "a1", { created_at: "2026-07-21T10:00:00.000Z" });
    expect(bracketMatches([...groups, ...byHand, final]).map((m) => m.id)).toEqual(groups.map((m) => m.id));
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
        while (plan.kind === "knockout") {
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

describe("qualifiersFromGroups", () => {
  it("lists winners first, then runners-up, so groups stay apart", () => {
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
    ).toEqual({ kind: "undecided", matchIds: [b!.id] });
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
    ).toEqual({ kind: "complete", championId: "t2" });
  });

  it("refuses when the teams changed after the first round", () => {
    const round1 = playRound(knockoutFirstRound(seeds).fixtures);
    expect(
      planNextRound({ format: "knockout", seeds: teams(7), matches: round1 }),
    ).toMatchObject({ kind: "invalid" });
  });

  it("is only for knockout and mixed tournaments", () => {
    expect(
      planNextRound({ format: "league", seeds, matches: [] }),
    ).toMatchObject({ kind: "invalid" });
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
    const over = { kind: "complete", championId: "b1" };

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
      expect(planNextRound(all)).toEqual({ kind: "complete", championId: "a1" });
      expect(planNextRound({ ...all, table: since })).toEqual({ kind: "complete", championId: "a1" });
      // Results of its group put right since: a2 was first, and never played on.
      const corrected = three.map((m) => (m.team1Id === "a1" ? { ...m, winnerId: m.team2Id } : m));
      expect(planNextRound({ ...all, matches: [...corrected, first!, won] })).toMatchObject({ kind: "invalid" });
    });

    it("keeps a knockout without groups too", () => {
      const first = playRound(knockoutFirstRound(teams(4)).fixtures);
      const last = played("knockout", "t1", "t2", "t2", { round: 2 });
      const all = { format: "knockout", seeds: teams(4), matches: [...first, last] };
      expect(planNextRound({ ...all, table: ["t4", "t3", "t1"].map(out) })).toEqual({ kind: "complete", championId: "t2" });
    });
  });
});

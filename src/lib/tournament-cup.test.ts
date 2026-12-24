import { describe, expect, it } from "vitest";
import {
  bracketMatches,
  generateGroupFixtures,
  knockoutFirstRound,
  planNextRound,
  splitIntoGroups,
  type KnockoutFixture,
  type NextRound,
  type TableMark,
  type TournamentMatch,
} from "./tournament-scheduler";

/**
 * Cups of every shape, each played from its groups to its winner. As in a real
 * one, every team has a row in the points table, and what comes next is told
 * from what is stored.
 */

interface Cup {
  teams: number;
  groups: number;
  through: number;
}

/** 2 to 8 groups, 1 to 4 through: nobody left over, one team more, and groups of two sizes. */
const CUPS = [2, 3, 4, 5, 6, 7, 8].flatMap((groups) =>
  [1, 2, 3, 4].flatMap((through) => {
    const least = groups * Math.max(through, 2);
    return [least, least + 1, least + 2 * groups - 1].map((teams): Cup => ({ teams, groups, through }));
  }),
);

interface Round {
  label: string;
  fixtures: KnockoutFixture[];
  /** The match of each. */
  made: TournamentMatch[];
  /** Those who play in it or have a bye. */
  inIt: string[];
  left: string[];
}

interface Way {
  /** Its teams were kept with its first round. If not, what the organisers had set did not count for it either, and two of one group could meet at once. */
  kept: boolean;
  /** Before the knockout the organisers put one team out, one through, and take points from a third. */
  marks?: boolean;
  /** Every third match of the groups is rained off. */
  wet?: boolean;
  /** What is changed after each round. */
  since?: (round: Round, table: TableMark[], rows: TournamentMatch[]) => void;
  /** What becomes of a title. */
  titled?: (title: string, i: number) => string;
  /** One match of every round is washed out, and the organisers say who goes on from it. */
  said?: boolean;
  /** Matches of every round are deleted once they are played, and made again: one as it is offered, one with New match, or all of them so. */
  again?: "offered" | "by hand" | "all by hand";
}

const CHANGED = { kind: "invalid", reason: "The teams no longer match the first round; schedule the next match by hand" };
const sorted = (teams: string[]) => [...teams].sort().join(" ");
const nameOf = (cup: Cup) => `${cup.teams} teams, ${cup.groups} groups, ${cup.through} through`;

const inKnockout = (m: TournamentMatch) => m.stage === "knockout";

/** The cup with its groups played, and a way to play on. */
function begin({ teams, groups, through }: Cup, { kept, marks, wet, said, again, titled = (t) => t }: Way) {
  const seeds = Array.from({ length: teams }, (_, i) => `t${i + 1}`);
  const drawn = splitIntoGroups(seeds, groups);
  const table = seeds.map((team_id): TableMark => ({ team_id, points_adjustment: 0, qualification_status: "in_contention" }));
  const rows: TournamentMatch[] = [];
  let [knockoutSeeds, knockoutMadeAt]: (string[] | string | null)[] = [null, null];
  let [n, rounds] = [0, 0];
  const now = () => new Date(Date.UTC(2026, 6, 1) + ++n * 60_000).toISOString();
  /** A match and its result: two in five are won by the side that comes second. */
  const play = (home: string, away: string, more: Partial<TournamentMatch> = {}) => {
    const created_at = now();
    // Ids are in no order.
    const id = String((n * 7919) % 10007).padStart(5, "0");
    const match: TournamentMatch = { id, status: "completed", result_type: "win", winning_team_id: (n * 7919) % 5 < 2 ? away : home, team1_id: home, team2_id: away, created_at, actual_end_time: created_at.replace(":00.000Z", ":30.000Z"), ...more };
    rows.push(match);
    return match;
  };
  for (const [i, f] of generateGroupFixtures(drawn).entries()) {
    const rainedOff = wet && i % 3 === 0 ? { status: "abandoned", result_type: "no_result", winning_team_id: null } : {};
    play(f.homeTeamId, f.awayTeamId, { stage: "group", round: f.round, group_name: f.group, ...rainedOff });
  }
  if (marks) {
    const rowOf = (group: number, place: number) => table.find((t) => t.team_id === drawn.at(group)!.teamIds.at(place))!;
    // One out only where another can take its place.
    if (drawn[0]!.teamIds.length > through) rowOf(0, 0).qualification_status = "eliminated";
    rowOf(1, -1).qualification_status = "qualified";
    rowOf(-1, 1).points_adjustment = -2;
  }
  /** The database gives the site the matches by their ids, and the app the first played first. */
  const next = (matches = rows, order: "site" | "app" = "site") =>
    planNextRound({
      format: "mixed", seeds, knockoutSeeds: knockoutSeeds as string[] | null, knockoutMadeAt: knockoutMadeAt as string | null, qualifiersPerGroup: through,
      table: kept || matches.some(inKnockout) ? table : [],
      matches: bracketMatches(order === "app" ? matches : [...matches].sort((a, b) => (a.id < b.id ? -1 : 1))),
    });
  /** What the server makes of a plan, played. */
  const make = (plan: Extract<NextRound, { kind: "knockout" }>) => {
    if (kept && plan.seeds) [knockoutSeeds, knockoutMadeAt] = [plan.seeds, now()];
    return plan.fixtures.map((f) => play(f.homeTeamId, f.awayTeamId, { stage: "knockout", round: f.round, title: titled(`${f.label}: ${f.homeTeamId} vs ${f.awayTeamId}`, f.slot - 1) }));
  };
  /** Those who go through as the groups' tables have them, the winners first. */
  const asTheyStood = (those: string[]) => {
    const groupOf = (t: string) => drawn.findIndex((g) => g.teamIds.includes(t));
    const ranks = Array.from({ length: those.length / groups }, (_, rank) => those.slice(rank * groups, (rank + 1) * groups));
    return ranks.flatMap((rank) => rank.sort((a, b) => groupOf(a) - groupOf(b)));
  };
  /** The next round, made and played. */
  const playRound = (): Round | null => {
    const now = next();
    if (now.kind !== "knockout") return null;
    const plan = now.seeds && !kept ? { ...now, ...knockoutFirstRound(asTheyStood(now.seeds)) } : now;
    // 32 teams need five: one that never ends is to fail, not to hang.
    expect(++rounds, nameOf({ teams, groups, through })).toBeLessThan(6);
    const { label, round, fixtures, byes } = plan;
    const made = make(plan);
    const gone = again === "all by hand" ? fixtures : again ? [fixtures[round % made.length]!] : [];
    for (const f of gone) rows.splice(rows.indexOf(made[f.slot - 1]!), 1);
    for (const [i, f] of gone.entries()) {
      const offered = next() as typeof plan;
      expect(offered, nameOf({ teams, groups, through })).toMatchObject({ kind: "knockout", label, fixtures: gone.slice(i) });
      made[f.slot - 1] = again !== "offered" && tellsWhoIsIn(kept, rows) ? play(f.awayTeamId, f.homeTeamId) : make(offered)[0]!;
    }
    const on = made.map((m) => m.winning_team_id!);
    if (said) {
      const slot = round % made.length;
      const washedOut = Object.assign(made[slot]!, { status: "abandoned", result_type: "no_result", winning_team_id: null });
      expect(next(), nameOf({ teams, groups, through })).toEqual({ kind: "undecided", label, matchIds: [washedOut.id] });
      washedOut.through = { team_ids: [on[slot]!], cup: label === "Final" };
    }
    return { label, fixtures, made, inIt: [...byes, ...fixtures.flatMap((f) => [f.homeTeamId, f.awayTeamId])], left: [...byes, ...on] };
  };
  return { table, rows, next, playRound };
}

/** A cup whose teams were not kept has only the matches of its knockout to tell them from. */
const tellsWhoIsIn = (kept: boolean, rows: TournamentMatch[]) => kept || rows.some(inKnockout);

/** Plays it to its end. Where it goes wrong, or null. */
function faultOf(cup: Cup, way: Way): string | null {
  const { table, rows, next, playRound } = begin(cup, way);
  let left: string[] = [];
  for (let round = playRound(); round; round = playRound()) {
    if (left.length && sorted(left) !== sorted(round.inIt)) return `${nameOf(cup)}: ${sorted(left)} are left, and the ${round.label} has ${sorted(round.inIt)}`;
    left = round.left;
    way.since?.(round, table, rows);
  }
  const end = next();
  const right = left.length === 1 && end.kind === "complete" && end.championIds.join() === left[0];
  return right ? null : `${nameOf(cup)}: ends with ${JSON.stringify(end)}`;
}

const faults = (way: Way) => CUPS.map((cup) => faultOf(cup, way)).filter(Boolean);

const losersOut: Way["since"] = ({ inIt, left }, table) => {
  for (const t of table) if (inIt.includes(t.team_id!) && !left.includes(t.team_id!)) t.qualification_status = "eliminated";
};
const onlyThoseLeftIn: Way["since"] = ({ left }, table) => {
  for (const t of table) t.qualification_status = left.includes(t.team_id!) ? "qualified" : "eliminated";
};
const groupResultsTurned: Way["since"] = (_, __, rows) => {
  for (const m of rows) if (m.stage === "group") m.winning_team_id = m.winning_team_id === m.team1_id ? m.team2_id : m.team1_id;
};
const renamed = (title: string, i: number) => title.replace(/^[^:]+/, `Eliminator ${i + 1}`);

describe.each([
  { made: "with its teams kept", kept: true },
  { made: "before they were kept", kept: false },
])("a cup made $made, from its groups to its winner", ({ kept }) => {
  it("forgets nobody, however many groups there are and teams go through", () => {
    expect(faults({ kept })).toEqual([]);
  });

  it("goes on as it was made, whatever the organisers set before and since", () => {
    expect(faults({ kept, marks: true })).toEqual([]);
    expect(faults({ kept, since: losersOut })).toEqual([]);
    expect(faults({ kept, since: onlyThoseLeftIn })).toEqual([]);
  });

  it("goes on whatever its matches are called", () => {
    expect(faults({ kept, titled: (t, i) => (i === 0 ? renamed(t, i) : t) })).toEqual([]);
    expect(faults({ kept, titled: renamed })).toEqual([]);
    expect(faults({ kept, titled: (t) => t.replace(/^[^:]+: /, "") })).toEqual([]);
  });

  it("is made afresh when all of its first round is gone", () => {
    for (const cup of CUPS) {
      const { rows, next, playRound } = begin(cup, { kept });
      const first = next();
      playRound();
      expect(next(rows.filter((m) => !inKnockout(m))), nameOf(cup)).toEqual(first);
    }
  });

  it("offers a match that is gone again as it was, and takes one made by hand in its place", () => {
    for (const cup of CUPS) {
      const { rows, next, playRound } = begin(cup, { kept });
      for (let round = playRound(); round; round = playRound()) {
        const { label, fixtures, made } = round;
        const after = next();
        for (const [i, m] of made.entries()) {
          const rest = rows.filter((x) => x !== m);
          expect(next(rest), nameOf(cup)).toMatchObject({ kind: "knockout", label, fixtures: [fixtures[i]] });
          if (!tellsWhoIsIn(kept, rest)) continue;
          const byHand = { ...m, stage: null, round: null, title: "Once more", created_at: "2026-12-01T00:00:00.000Z" };
          expect(next([...rest, { ...byHand, status: "scheduled", winning_team_id: null, result_type: null }]), nameOf(cup)).toEqual({ kind: "waiting", matchIds: [m.id] });
          expect(next([...rest, byHand]), nameOf(cup)).toEqual(after);
        }
      }
    }
  });

  it("goes on to the right winner though one match of every round is made again, whoever wins it then", () => {
    expect(faults({ kept, again: "offered" })).toEqual([]);
    expect(faults({ kept, again: "by hand" })).toEqual([]);
    expect(faults({ kept, again: "by hand", since: losersOut })).toEqual([]);
    expect(faults({ kept, again: "by hand", wet: true })).toEqual([]);
  });

  it("goes on with those the organisers put through, though a match of every round is washed out", () => {
    expect(faults({ kept, said: true })).toEqual([]);
    expect(faults({ kept, said: true, marks: true, since: losersOut })).toEqual([]);
    expect(faults({ kept, said: true, again: "offered" })).toEqual([]);
  });

  it("offers nothing of a round once a later one is there", () => {
    for (const cup of CUPS) {
      const { rows, next, playRound } = begin(cup, { kept });
      const before: TournamentMatch[] = [];
      for (let round = playRound(); round; round = playRound()) {
        const after = next();
        for (const m of before) {
          const rest = rows.filter((x) => x !== m);
          const ofFirst = rest.some((x) => inKnockout(x) && x.round === 1);
          expect(next(rest), nameOf(cup)).toEqual(kept || ofFirst ? after : CHANGED);
        }
        before.push(...round.made);
      }
    }
  });

  it("is the same on the site and in the app, which read the matches in another order", () => {
    for (const cup of CUPS) {
      const { rows, next, playRound } = begin(cup, { kept });
      do expect(next(rows, "app"), nameOf(cup)).toEqual(next());
      while (playRound());
    }
  });
});

it("the quarter-finals that are left when others are gone are not taken for a first round with byes", () => {
  /** Those of the two group winners were washed out, and deleted to be played again. */
  const without = (way: Way) => {
    const { rows, next, playRound } = begin({ teams: 8, groups: 2, through: 4 }, way);
    const { fixtures, made } = playRound()!;
    return [next(rows.filter((m) => m !== made[0] && m !== made[1])), fixtures.slice(0, 2)];
  };
  for (const way of [{ kept: false }, { kept: true, titled: renamed }]) {
    const [plan, fixtures] = without(way);
    expect(plan).toMatchObject({ kind: "knockout", label: "Quarter-final", fixtures });
  }
  // One of those left has another title, and nobody knows whose they are.
  expect(without({ kept: false, titled: (t, i) => (i === 2 ? renamed(t, i) : t) })[0]).toEqual(CHANGED);
});

it("a cup with its teams kept goes on when whole rounds are rained off and made again by hand", () => {
  expect(faults({ kept: true, again: "all by hand" })).toEqual([]);
  expect(faults({ kept: true, again: "all by hand", marks: true, since: losersOut })).toEqual([]);
});

it("a match of a group made again by hand while the knockout is on is not one of the knockout, though those two meet there", () => {
  let met = 0;
  for (const cup of CUPS) {
    const { rows, next, playRound } = begin(cup, { kept: true });
    while (playRound()) {
      const plan = next();
      for (const f of plan.kind === "knockout" ? plan.fixtures : []) {
        const its = rows.find((m) => m.stage === "group" && [m.team1_id, m.team2_id].sort().join() === [f.homeTeamId, f.awayTeamId].sort().join());
        // A group of two is gone with its only match.
        if (!its || !rows.some((m) => m !== its && m.group_name === its.group_name)) continue;
        met += 1;
        const again = { ...its, id: "again", stage: null, round: null, group_name: null, created_at: "2026-12-01T00:00:00.000Z" };
        expect(next([...rows.filter((m) => m !== its), again]), nameOf(cup)).toEqual(plan);
        // The group has its own: this is the one of the knockout.
        expect(next([...rows, again]), nameOf(cup)).not.toEqual(plan);
        expect(next([...rows.filter((m) => m !== its), { ...its, result_type: "no_result", winning_team_id: null }, again]), nameOf(cup)).not.toEqual(plan);
      }
    }
  }
  expect(met).toBeGreaterThan(20);
});

it("a cup with its teams kept goes on when results of its groups are put right, or a round gets another one's name", () => {
  expect(faults({ kept: true, since: groupResultsTurned })).toEqual([]);
  expect(faults({ kept: true, titled: (t, i) => t.replace(/^[^:]+/, `Quarter-final ${i + 1}`) })).toEqual([]);
});

/**
 * Tournament Fixture Scheduling Algorithm.
 * Generates round-robin fixtures using the polygon / circle rotation method.
 * Guarantees each pair of teams meets exactly once.
 */

import { resultsOf } from "./table-check";
import {
  nrrFigures,
  type NrrFigure,
  type NrrInnings,
  type NrrMatch,
} from "./tournament-standings";

export interface ScheduledFixture {
  round: number;
  homeTeamId: string;
  awayTeamId: string;
}

export function generateRoundRobinFixtures(
  teamIds: string[],
): ScheduledFixture[] {
  if (teamIds.length < 2) return [];

  const teams = [...teamIds];
  const isOdd = teams.length % 2 !== 0;
  if (isOdd) {
    teams.push("__BYE__");
  }

  const n = teams.length;
  const totalRounds = n - 1;
  const matchesPerRound = n / 2;
  const fixtures: ScheduledFixture[] = [];

  // Circle method: Fix index 0, rotate indices 1 to n-1
  for (let round = 1; round <= totalRounds; round++) {
    for (let i = 0; i < matchesPerRound; i++) {
      const home = teams[i];
      const away = teams[n - 1 - i];

      // Ignore byes and undefined
      if (home && away && home !== "__BYE__" && away !== "__BYE__") {
        // Alternate home and away across rounds
        if (round % 2 === 1) {
          fixtures.push({ round, homeTeamId: home, awayTeamId: away });
        } else {
          fixtures.push({ round, homeTeamId: away, awayTeamId: home });
        }
      }
    }

    // Rotate array keeping teams[0] fixed
    const last = teams.pop()!;
    teams.splice(1, 0, last);
  }

  return fixtures;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

interface Entered {
  id: string;
  registered_at?: string | null;
}

/**
 * The order teams came in: a knockout's seeds, and who meets whom in which
 * round of a league.
 */
export const byEntry = (a: Entered, b: Entered): number =>
  String(a.registered_at ?? "").localeCompare(String(b.registered_at ?? "")) ||
  a.id.localeCompare(b.id);

/**
 * The matches a league still lacks: every pair without one, either way
 * round. `turn` counts the rounds that are left, from 1 and without gaps:
 * whichever match is missing, the first is on the day the organiser chose.
 */
export function missingFixtures(
  teamIds: string[],
  matches: readonly { team1_id: string | null; team2_id: string | null }[],
): (ScheduledFixture & { turn: number })[] {
  const taken = new Set(
    matches.map((m) => pairKey(String(m.team1_id), String(m.team2_id))),
  );
  const left = generateRoundRobinFixtures(teamIds).filter(
    (f) => !taken.has(pairKey(f.homeTeamId, f.awayTeamId)),
  );
  const rounds = [...new Set(left.map((f) => f.round))];
  return left.map((f) => ({ ...f, turn: rounds.indexOf(f.round) + 1 }));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** When the round at `turn` is played, the first being at `first`. */
export const roundAt = (
  first: string | Date,
  turn: number,
  every: "day" | "week",
): string =>
  new Date(
    new Date(first).getTime() + (turn - 1) * (every === "week" ? 7 : 1) * DAY_MS,
  ).toISOString();

/**
 * Each team's matches still to come: those there are, and those of
 * `teamIds` nobody has made yet, as every two of them meet `meetings` times.
 * Null when it cannot be told: two have met more often than that (one
 * without a winner may be played again), so more may come for the others.
 */
export function remainingMatchesByTeam(
  teamIds: readonly string[],
  matches: readonly {
    team1_id: string | null;
    team2_id: string | null;
    status: string | null;
    winning_team_id?: string | null;
  }[],
  meetings: number,
): Map<string, number> | null {
  const left = new Map(teamIds.map((t) => [t, 0]));
  const met = new Map<string, number>();
  const settled = new Map<string, number>();
  const add = (to: Map<string, number>, key: string, n = 1) =>
    to.set(key, (to.get(key) ?? 0) + n);
  for (const m of matches) {
    if (!m.team1_id || !m.team2_id) continue;
    const pair = pairKey(m.team1_id, m.team2_id);
    const toCome = m.status === "scheduled" || m.status === "live";
    add(met, pair);
    if (toCome || m.winning_team_id) add(settled, pair);
    if (toCome) for (const t of [m.team1_id, m.team2_id]) add(left, t);
  }
  if ([...settled.values()].some((n) => n > meetings)) return null;
  teamIds.forEach((a, i) => {
    for (const b of teamIds.slice(i + 1)) {
      const missing = Math.max(0, meetings - (met.get(pairKey(a, b)) ?? 0));
      for (const t of [a, b]) add(left, t, missing);
    }
  });
  return left;
}

// ---------------------------------------------------------------------------
// Groups and knockouts
//
// A knockout is single elimination, re-seeded each round: the best seed
// left plays the worst. When the number of teams is not a power of two the
// first round has byes: the top seeds go straight to the second round, the
// rest play down to a power of two. "Mixed" plays round-robin groups first,
// then the top teams of each group go into the knockout.
//
// No match is created with undecided teams: the organiser creates each next
// round once the previous one has results (`planNextRound`).
// ---------------------------------------------------------------------------

export const GROUP_NAMES = "ABCDEFGH".split("");
export const MAX_GROUPS = GROUP_NAMES.length;

export interface GroupFixture extends ScheduledFixture {
  group: string;
}

export interface KnockoutFixture {
  round: number;
  /** 1-based position in the round, best seed's match first. */
  slot: number;
  /** "Semi-final 1", "Final". */
  label: string;
  homeTeamId: string;
  awayTeamId: string;
}

/** Groups of teams in seed order, dealt in a snake (A B B A A B ...). */
export function splitIntoGroups(
  seeds: string[],
  groupCount: number,
): { name: string; teamIds: string[] }[] {
  const count = Math.max(1, Math.min(groupCount, MAX_GROUPS, seeds.length));
  const groups = Array.from({ length: count }, (_, i) => ({
    name: GROUP_NAMES[i]!,
    teamIds: [] as string[],
  }));
  seeds.forEach((team, i) => {
    const lap = Math.floor(i / count);
    const pos = i % count;
    groups[lap % 2 === 0 ? pos : count - 1 - pos]!.teamIds.push(team);
  });
  return groups;
}

/** Round-robin fixtures within each group; groups play their rounds together. */
export function generateGroupFixtures(
  groups: { name: string; teamIds: string[] }[],
): GroupFixture[] {
  return groups
    .flatMap((g) =>
      generateRoundRobinFixtures(g.teamIds).map((f) => ({ ...f, group: g.name })),
    )
    .sort((a, b) => a.round - b.round || a.group.localeCompare(b.group));
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/** "Final", "Semi-final", "Quarter-final", "Round of 16"; "First round" with byes. */
export function knockoutRoundLabel(teamsInRound: number): string {
  if (!isPowerOfTwo(teamsInRound)) return "First round";
  if (teamsInRound === 2) return "Final";
  if (teamsInRound === 4) return "Semi-final";
  if (teamsInRound === 8) return "Quarter-final";
  return `Round of ${teamsInRound}`;
}

/** Best against worst among `teams` (in seed order). */
function pairBestWorst(
  teams: string[],
  round: number,
  label: string,
): KnockoutFixture[] {
  const fixtures: KnockoutFixture[] = [];
  const count = teams.length / 2;
  for (let i = 0; i < count; i += 1) {
    fixtures.push({
      round,
      slot: i + 1,
      label: count > 1 ? `${label} ${i + 1}` : label,
      homeTeamId: teams[i]!,
      awayTeamId: teams[teams.length - 1 - i]!,
    });
  }
  return fixtures;
}

/**
 * The first knockout round for teams in seed order. With n teams and P the
 * largest power of two <= n, the top 2P - n seeds have byes and the other
 * 2(n - P) play, so P teams reach round 2.
 */
export function knockoutFirstRound(seeds: string[]): {
  fixtures: KnockoutFixture[];
  byes: string[];
} {
  const n = seeds.length;
  if (n < 2) return { fixtures: [], byes: [...seeds] };
  const p = 2 ** Math.floor(Math.log2(n));
  if (p === n) {
    return { fixtures: pairBestWorst(seeds, 1, knockoutRoundLabel(n)), byes: [] };
  }
  const byeCount = 2 * p - n;
  return {
    fixtures: pairBestWorst(seeds.slice(byeCount), 1, knockoutRoundLabel(n)),
    byes: seeds.slice(0, byeCount),
  };
}

/** A match of a tournament as it is stored, with its innings. */
export interface TournamentMatch extends NrrMatch {
  id: string;
  title?: string | null;
  status: string;
  team1_id: string;
  team2_id: string;
  stage?: string | null;
  round?: number | null;
  group_name?: string | null;
  winning_team_id?: string | null;
  result_type?: string | null;
  created_at?: string | null;
  innings?: readonly NrrInnings[] | null;
}

const HAS_RESULT = new Set<string | null | undefined>(["win", "tie", "draw"]);

/**
 * The matches, those made by hand with the group they count for. New match
 * asks for none: between two teams of one group it is that group's, as the
 * points table has it. Once the knockout has begun (with the first match
 * between two groups, whoever made it), it is only when the group lacks it:
 * its own was deleted, or had no result.
 */
export function withGroups<
  M extends Pick<
    TournamentMatch,
    | "stage"
    | "group_name"
    | "team1_id"
    | "team2_id"
    | "result_type"
    | "created_at"
  >,
>(matches: readonly M[]): M[] {
  const groupOf = new Map<string, string>();
  for (const m of matches) {
    if (m.stage !== "group" || !m.group_name) continue;
    groupOf.set(m.team1_id, m.group_name);
    groupOf.set(m.team2_id, m.group_name);
  }
  const made = (m: M) => m.created_at ?? "";
  const begun = matches
    .filter((m) => {
      const [a, b] = [groupOf.get(m.team1_id), groupOf.get(m.team2_id)];
      return m.stage === "knockout" || (!m.stage && a && b && a !== b);
    })
    .map(made)
    .sort()[0];
  const settled = (m: M) =>
    matches.some(
      (o) =>
        o.stage !== "knockout" &&
        made(o) < made(m) &&
        pairKey(o.team1_id, o.team2_id) === pairKey(m.team1_id, m.team2_id) &&
        HAS_RESULT.has(o.result_type),
    );
  return matches.map((m) => {
    const group = groupOf.get(m.team1_id);
    if (m.stage || !group || group !== groupOf.get(m.team2_id)) return m;
    if (begun && made(m) > begun && settled(m)) return m;
    return { ...m, stage: "group", group_name: group };
  });
}

/** The matches of the groups and of the knockout, as the planner takes them. */
export function bracketMatches(
  matches: readonly TournamentMatch[],
): BracketMatch[] {
  return withGroups(matches).flatMap((m) =>
    m.stage === "group" || m.stage === "knockout"
      ? [
          {
            id: m.id,
            title: m.title ?? null,
            stage: m.stage,
            round: m.round ?? null,
            group: m.group_name ?? null,
            team1Id: m.team1_id,
            team2Id: m.team2_id,
            status: m.status,
            winnerId: m.winning_team_id ?? null,
            resultType: m.result_type ?? null,
            totals: nrrFigures(m, m.innings ?? []),
          },
        ]
      : [],
  );
}

/** A tournament match as the planner sees it. */
export interface BracketMatch {
  id: string;
  title?: string | null;
  stage: "group" | "knockout";
  /** Null for a group's match made by hand. */
  round: number | null;
  group: string | null;
  team1Id: string;
  team2Id: string;
  /** "scheduled", "live", "completed", "abandoned". */
  status: string;
  winnerId: string | null;
  /** "win", "tie", "draw", "no_result", "abandoned". */
  resultType: string | null;
  /** Each innings' runs and overs (`nrrFigures`), for group net run rate. */
  totals?: NrrFigure[];
}

/** What the organisers set for a team in the points table (a row of it). */
export interface TableMark {
  team_id: string | null;
  points_adjustment?: number | null;
  /** "qualified": it goes through; "eliminated": it is out. */
  qualification_status?: string | null;
}

export interface GroupStanding {
  teamId: string;
  group: string;
  played: number;
  wins: number;
  losses: number;
  ties: number;
  draws: number;
  noResults: number;
  /** With what the organisers added or took. */
  points: number;
  /** Not rounded. */
  netRunRate: number;
  /** What the organisers set (`TableMark.qualification_status`). */
  status: string | null;
}

/** Runs an over scored less runs an over conceded, in the matches played out. */
function netRunRateOf(teamId: string, matches: BracketMatch[]): number {
  let [scored, faced, conceded, bowled] = [0, 0, 0, 0];
  for (const m of matches) {
    if (m.status !== "completed") continue;
    if (m.team1Id !== teamId && m.team2Id !== teamId) continue;
    for (const t of m.totals ?? []) {
      if (t.teamId === teamId) {
        scored += t.runs;
        faced += t.overs;
      } else {
        conceded += t.runs;
        bowled += t.overs;
      }
    }
  }
  return faced > 0 && bowled > 0 ? scored / faced - conceded / bowled : 0;
}

/** Closer than this, two rates are the same. */
const rateRank = (row: GroupStanding) => Math.round(row.netRunRate * 1000);

/**
 * Standings of each group from its finished matches, counted as the stored
 * table counts all of them (`resultsOf`), with what the organisers added or
 * took (`table`): points, then net run rate, then wins.
 */
export function groupStandings(
  groups: { name: string; teamIds: string[] }[],
  matches: BracketMatch[],
  table: readonly TableMark[] = [],
): Map<string, GroupStanding[]> {
  const marks = new Map(table.map((t) => [t.team_id, t]));
  const out = new Map<string, GroupStanding[]>();
  for (const { name, teamIds } of groups) {
    const its = matches.filter((m) => m.stage === "group" && m.group === name);
    const results = its.map((m) => ({
      status: m.status,
      team1_id: m.team1Id,
      team2_id: m.team2Id,
      winning_team_id: m.winnerId,
      result_type: m.resultType,
    }));
    const rows = teamIds.map((teamId): GroupStanding => {
      const mark = marks.get(teamId);
      const { points, ...counted } = resultsOf(teamId, results);
      return {
        teamId,
        group: name,
        ...counted,
        points: points + (mark?.points_adjustment ?? 0),
        netRunRate: netRunRateOf(teamId, its),
        status: mark?.qualification_status ?? null,
      };
    });
    rows.sort(
      (x, y) =>
        y.points - x.points ||
        rateRank(y) - rateRank(x) ||
        y.wins - x.wins ||
        teamIds.indexOf(x.teamId) - teamIds.indexOf(y.teamId),
    );
    out.set(name, rows);
  }
  return out;
}

const playsOn = (row: GroupStanding) => row.status !== "eliminated";

/**
 * Who goes through from a group, in the table's order: those the organisers
 * put through, then the best of the rest that are not out.
 */
function throughFrom(rows: GroupStanding[], places: number): GroupStanding[] {
  const inIt = rows.filter(playsOn);
  const put = (row: GroupStanding) => Number(row.status === "qualified");
  const first = [...inIt].sort((x, y) => put(y) - put(x)).slice(0, places);
  return inIt.filter((row) => first.includes(row));
}

/**
 * Knockout seeds from group standings: group winners in group order, then
 * runners-up, ... so best-against-worst keeps teams of a group apart
 * (A1 v B2, B1 v A2).
 */
export function qualifiersFromGroups(
  standings: Map<string, GroupStanding[]>,
  perGroup: number,
): string[] {
  const seeds: string[] = [];
  const groups = [...standings.keys()]
    .sort()
    .map((name) => throughFrom(standings.get(name) ?? [], perGroup));
  for (let rank = 0; rank < perGroup; rank += 1) {
    for (const group of groups) {
      const row = group[rank];
      if (row) seeds.push(row.teamId);
    }
  }
  return seeds;
}

/**
 * Groups as the group-stage matches recorded them. Their teams' order parts
 * those level on everything: by the matches' ids, whatever order they come in.
 */
export function groupsOfMatches(
  matches: BracketMatch[],
): { name: string; teamIds: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const m of [...matches].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (m.stage !== "group" || !m.group) continue;
    const teams = groups.get(m.group) ?? [];
    for (const t of [m.team1Id, m.team2Id]) if (!teams.includes(t)) teams.push(t);
    groups.set(m.group, teams);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, teamIds]) => ({ name, teamIds }));
}

export type NextRound =
  | {
      kind: "groups";
      groups: { name: string; teamIds: string[] }[];
      fixtures: GroupFixture[];
    }
  | {
      kind: "knockout";
      round: number;
      label: string;
      /** Who is still in it, best seed first. */
      seeds: string[];
      fixtures: KnockoutFixture[];
      byes: string[];
    }
  /** The current round has matches still to finish. */
  | { kind: "waiting"; matchIds: string[] }
  /** Finished without a winner (tie, no result): decide them first. */
  | { kind: "undecided"; matchIds: string[] }
  | { kind: "complete"; championId: string }
  | { kind: "invalid"; reason: string };

export interface PlanInput {
  format: string | null | undefined;
  /** Confirmed teams, best seed first. */
  seeds: string[];
  matches: BracketMatch[];
  /** The points table: what the organisers set in it decides who goes on. */
  table?: readonly TableMark[];
  /** The knockout's teams, kept when its first round was made. */
  knockoutSeeds?: string[] | null;
  /** Mixed: groups to create (default 2). */
  groupCount?: number;
  /** Mixed: teams from each group into the knockout (default 2). */
  qualifiersPerGroup?: number;
}

const isFinished = (m: BracketMatch) =>
  m.status === "completed" || m.status === "abandoned";

/**
 * Whether these entrants produce exactly the first round there is, and all
 * who play in a later one are among them.
 */
function matchesFirstRound(entrants: string[], knockout: BracketMatch[]): boolean {
  const played = new Set(
    knockout
      .filter((m) => (m.round ?? 1) === 1)
      .map((m) => pairKey(m.team1Id, m.team2Id)),
  );
  const planned = knockoutFirstRound(entrants).fixtures;
  return (
    planned.length === played.size &&
    planned.every((f) => played.has(pairKey(f.homeTeamId, f.awayTeamId))) &&
    knockout.every(
      (m) => entrants.includes(m.team1Id) && entrants.includes(m.team2Id),
    )
  );
}

const CHANGED =
  "The teams no longer match the first round; schedule the next match by hand";

function nextKnockoutRound(
  entrants: string[],
  knockout: BracketMatch[],
): NextRound {
  if (knockout.length === 0) {
    if (entrants.length < 2) {
      return { kind: "invalid", reason: "At least 2 teams are needed for a knockout" };
    }
    const first = knockoutFirstRound(entrants);
    return {
      kind: "knockout",
      round: 1,
      label: knockoutRoundLabel(entrants.length),
      seeds: entrants,
      fixtures: first.fixtures,
      byes: first.byes,
    };
  }
  const current = Math.max(...knockout.map((m) => m.round ?? 1));
  const inRound = knockout.filter((m) => (m.round ?? 1) === current);
  const unfinished = inRound.filter((m) => !isFinished(m));
  if (unfinished.length > 0) {
    return { kind: "waiting", matchIds: unfinished.map((m) => m.id) };
  }
  const undecided = inRound.filter(
    (m) => m.winnerId !== m.team1Id && m.winnerId !== m.team2Id,
  );
  if (undecided.length > 0) {
    return { kind: "undecided", matchIds: undecided.map((m) => m.id) };
  }
  const losers = new Set(
    knockout
      .filter((m) => m.winnerId === m.team1Id || m.winnerId === m.team2Id)
      .map((m) => (m.winnerId === m.team1Id ? m.team2Id : m.team1Id)),
  );
  const alive = entrants.filter((t) => !losers.has(t));
  if (alive.length === 1) return { kind: "complete", championId: alive[0]! };
  if (alive.length < 2 || !isPowerOfTwo(alive.length)) {
    return {
      kind: "invalid",
      reason: "The knockout results do not fit a bracket; schedule the next match by hand",
    };
  }
  const label = knockoutRoundLabel(alive.length);
  return {
    kind: "knockout",
    round: current + 1,
    label,
    seeds: alive,
    fixtures: pairBestWorst(alive, current + 1, label),
    byes: [],
  };
}

/** A round's name at the head of a title, unless somebody edited it. */
const ROUND_NAME =
  /^(Final|Semi-final|Quarter-final|Round of \d+|First round)(?: \d+)?: /;

/**
 * Who a knockout made before its teams were kept may have begun with, the
 * likeliest first: what the organisers set did not count then, nor a match
 * made by hand (one may stand in for a match that is gone). How many they were
 * is in the name of its first round: with matches gone, the pairs that are
 * left can be those of a smaller knockout.
 */
function guessesOf(
  { format, seeds, matches }: PlanInput,
  knockout: BracketMatch[],
): string[][] {
  const names = knockout
    .filter((m) => (m.round ?? 1) === 1)
    .flatMap((m) => ROUND_NAME.exec(m.title ?? "")?.[1] ?? []);
  const its = matches.filter((m) => m.stage === "group");
  const fields =
    format === "knockout"
      ? [seeds]
      : [its.filter((m) => m.round !== null), its].flatMap((played) => {
          const groups = groupsOfMatches(played);
          const standings = groupStandings(groups, played);
          const smallest = Math.min(...groups.map((g) => g.teamIds.length));
          return Array.from({ length: smallest }, (_, i) =>
            qualifiersFromGroups(standings, i + 1),
          );
        });
  return fields.filter(
    (f) => !names.length || names.includes(knockoutRoundLabel(f.length)),
  );
}

/**
 * The next round of a knockout that has begun. It stays as it was made,
 * whatever was set or put right since.
 */
function carryOn(input: PlanInput, knockout: BracketMatch[]): NextRound {
  const fields = input.knockoutSeeds?.length
    ? [input.knockoutSeeds]
    : guessesOf(input, knockout);
  const entrants = fields.find((f) => matchesFirstRound(f, knockout));
  const next = entrants && nextKnockoutRound(entrants, knockout);
  // A team that was taken out since does not play on.
  const gone =
    next?.kind === "knockout" &&
    next.seeds.some((t) => !input.seeds.includes(t));
  return next && !gone ? next : { kind: "invalid", reason: CHANGED };
}

/** What "Create next round" creates for a knockout or mixed tournament. */
export function planNextRound(input: PlanInput): NextRound {
  const groupMatches = input.matches.filter((m) => m.stage === "group");
  const knockout = input.matches.filter((m) => m.stage === "knockout");
  const out = new Set(
    (input.table ?? [])
      .filter((t) => t.qualification_status === "eliminated")
      .map((t) => t.team_id),
  );
  const seeds = input.seeds.filter((t) => !out.has(t));
  if (input.format === "knockout") {
    return knockout.length > 0
      ? carryOn(input, knockout)
      : nextKnockoutRound(seeds, knockout);
  }
  if (input.format !== "mixed") {
    return {
      kind: "invalid",
      reason: "Rounds are created for knockout and mixed tournaments only",
    };
  }
  if (groupMatches.length === 0) {
    const groupCount = input.groupCount ?? 2;
    if (groupCount < 2 || groupCount > MAX_GROUPS) {
      return { kind: "invalid", reason: `Choose 2 to ${MAX_GROUPS} groups` };
    }
    if (seeds.length < groupCount * 2) {
      return {
        kind: "invalid",
        reason: `${groupCount} groups need at least ${groupCount * 2} confirmed teams`,
      };
    }
    const groups = splitIntoGroups(seeds, groupCount);
    return { kind: "groups", groups, fixtures: generateGroupFixtures(groups) };
  }
  const planned = groupMatches.filter((m) => m.round !== null);
  // One made by hand holds up the knockout only until it is made.
  const unfinished = (knockout.length > 0 ? planned : groupMatches).filter(
    (m) => !isFinished(m),
  );
  if (unfinished.length > 0) {
    return { kind: "waiting", matchIds: unfinished.map((m) => m.id) };
  }
  if (knockout.length > 0) return carryOn(input, knockout);
  const groups = groupsOfMatches(groupMatches);
  const standings = groupStandings(groups, groupMatches, input.table);
  const perGroup = input.qualifiersPerGroup ?? 2;
  const most = Math.min(
    ...[...standings.values()].map((rows) => rows.filter(playsOn).length),
  );
  if (most === 0) {
    return { kind: "invalid", reason: "All teams of a group are out" };
  }
  if (perGroup < 1 || perGroup > most) {
    return {
      kind: "invalid",
      reason: `Choose ${most === 1 ? "1 team" : `1 to ${most} teams`} through from each group`,
    };
  }
  if (perGroup * groups.length < 2) {
    return { kind: "invalid", reason: "At least 2 teams must go through" };
  }
  return nextKnockoutRound(qualifiersFromGroups(standings, perGroup), knockout);
}

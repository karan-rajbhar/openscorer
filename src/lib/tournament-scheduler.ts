/**
 * Tournament Fixture Scheduling Algorithm.
 * Generates round-robin fixtures using the polygon / circle rotation method.
 * Guarantees each pair of teams meets exactly once.
 */

import { isBracketFormat, meetingsOf } from "~/app/tournaments/rules";
import type { PutThrough } from "./firebase/types";
import { resultsOf } from "./table-check";
import {
  inTableOrder,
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
 * round. Where two meet twice (`meetings`), the second half comes after the
 * first, home and away swapped. `turn` counts the rounds that are left, from
 * 1 and without gaps: whichever match is missing, the first is on the day the
 * organiser chose. Two who play the final have not met for that; every other
 * match is there, though the table may leave it out (`tableMatches`): else it
 * would be made once more each time.
 */
export function missingFixtures(
  teamIds: string[],
  matches: readonly {
    team1_id: string | null;
    team2_id: string | null;
    stage?: string | null;
  }[],
  meetings = 1,
): (ScheduledFixture & { turn: number })[] {
  /** Who was at home each time the two met. */
  const met = new Map<string, string[]>();
  for (const m of matches) {
    if (m.stage === "knockout") continue;
    const pair = pairKey(String(m.team1_id), String(m.team2_id));
    met.set(pair, [...(met.get(pair) ?? []), String(m.team1_id)]);
  }
  const once = generateRoundRobinFixtures(teamIds);
  const rounds = once.at(-1)?.round ?? 0;
  const left = Array.from({ length: meetings }, (_, before) =>
    once.flatMap(({ round, homeTeamId: a, awayTeamId: b }) => {
      const homes = met.get(pairKey(a, b)) ?? [];
      if (homes.length > before) return [];
      // The other way round than the first time; so one that was deleted is
      // made again as it was, whichever of the two it is.
      const swap = before > 0 && (homes[0] ?? a) === a;
      return {
        after: round + before * rounds,
        round: round + (swap ? rounds : 0),
        homeTeamId: swap ? b : a,
        awayTeamId: swap ? a : b,
      };
    }),
  ).flat();
  const turns = [...new Set(left.map((f) => f.after))];
  return left.map(({ after, ...f }) => ({ ...f, turn: turns.indexOf(after) + 1 }));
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
// then the top teams of each group go into the knockout. A league can go on
// in the same way, with a final or semi-finals: it is one group.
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
  through?: PutThrough | null;
  created_at?: string | null;
  actual_end_time?: string | null;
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

/** What tells of a tournament which of its matches are the league's. */
export interface LeagueOf {
  tournament_format?: string | null;
  knockout_made_at?: string | null;
}

interface CountedMatch {
  stage?: string | null;
  team1_id?: string | null;
  team2_id?: string | null;
  result_type?: string | null;
  scheduled_at?: string | null;
  created_at?: string | null;
  actual_end_time?: string | null;
}

const createdAt = (m: CountedMatch) => m.created_at ?? "";
const twoOf = (m: CountedMatch) =>
  pairKey(String(m.team1_id), String(m.team2_id));

/**
 * The matches that a tournament's one table counts: all of a cup's, and of a
 * league's only its own, not the final or the semi-finals after it. New match
 * asks for no stage. Made since the first of those, one is the league's only
 * when the league lacks it, and until one of those was played: else it is the
 * final once more, or for the third place.
 */
export function tableMatches<M extends CountedMatch>(
  { tournament_format, knockout_made_at }: LeagueOf,
  matches: readonly M[],
): M[] {
  if (isBracketFormat(tournament_format)) return [...matches];
  const after = matches.filter((m) => m.stage === "knockout");
  const own = matches.filter((m) => m.stage !== "knockout");
  const begun = knockout_made_at ?? after.map(createdAt).sort()[0];
  if (!begun) return own;
  const played = after.flatMap((m) => m.actual_end_time ?? []).sort()[0] ?? "~";
  const lacked = (m: M) =>
    own.filter(
      (o) =>
        createdAt(o) < createdAt(m) &&
        twoOf(o) === twoOf(m) &&
        HAS_RESULT.has(o.result_type),
    ).length < meetingsOf(tournament_format);
  return own.filter(
    (m) =>
      createdAt(m) <= begun || (createdAt(m) < played && lacked(m)),
  );
}

/**
 * The match of a league that may be its final, made with New match: the last
 * between two who meet more often than a league has it. That it is one, only
 * its organisers can say (`markFinal`). `marked`: they have, which was after it
 * was made. Null where none can be, or the final was made as one.
 */
export function finalByHand<M extends CountedMatch>(
  { tournament_format, knockout_made_at }: LeagueOf,
  matches: readonly M[],
): { match: M; marked: boolean } | null {
  if (isBracketFormat(tournament_format)) return null;
  const [final, ...others] = matches.filter((m) => m.stage === "knockout");
  if (final) {
    const marked = createdAt(final) < (knockout_made_at ?? "");
    return marked && !others.length ? { match: final, marked } : null;
  }
  const met = (m: M) => matches.filter((o) => twoOf(o) === twoOf(m)).length;
  const playedAt = (m: M) => m.scheduled_at ?? createdAt(m);
  const match = matches
    .filter((m) => met(m) > meetingsOf(tournament_format))
    .sort(
      (a, b) =>
        playedAt(a).localeCompare(playedAt(b)) ||
        createdAt(a).localeCompare(createdAt(b)),
    )
    .at(-1);
  return match ? { match, marked: false } : null;
}

/** The one group that a league is. */
const LEAGUE = "League";

/** A league's own matches as those of one group, the rest of no group. */
function inOneGroup(
  tournament: LeagueOf,
  matches: readonly TournamentMatch[],
): TournamentMatch[] {
  const own = new Set(tableMatches(tournament, matches));
  return matches.map((m) =>
    own.has(m)
      ? { ...m, stage: "group", group_name: LEAGUE }
      : { ...m, stage: m.stage === "knockout" ? m.stage : null },
  );
}

type StagedMatch = Pick<TournamentMatch, "stage" | "round" | "title">;

/** "Group stage", "Semi-final", "Final", as the server put it in the title. Null for a match outside the rounds. */
export function stageOf({ stage, round, title }: StagedMatch): string | null {
  if (stage === "group") return "Group stage";
  if (stage !== "knockout") return null;
  return /^(.+?)(?: \d+)?: /.exec(title ?? "")?.[1] ?? `Round ${round ?? 1}`;
}

/**
 * Matches under the round each belongs to, rounds and matches in the order
 * given. In a tournament (`of`, with all its matches) that is a league, its
 * own stand under "League" once a final or semi-finals are there; until then
 * they are one part, without a name.
 */
export function byStage<M extends StagedMatch & CountedMatch>(
  matches: readonly M[],
  of?: { tournament: LeagueOf; matches: readonly M[] },
): { stage: string | null; matches: M[] }[] {
  const goesOn =
    of &&
    !isBracketFormat(of.tournament.tournament_format) &&
    of.matches.some((m) => m.stage === "knockout");
  const own = new Set(goesOn ? tableMatches(of.tournament, of.matches) : []);
  const stages = new Map<string | null, M[]>();
  for (const m of matches) {
    const stage = own.has(m) ? LEAGUE : stageOf(m);
    stages.set(stage, [...(stages.get(stage) ?? []), m]);
  }
  return [...stages].map(([stage, listed]) => ({ stage, matches: listed }));
}

/** The matches as the planner takes them. `tournament`: whose they are, to plan what comes after a league. */
export function bracketMatches(
  matches: readonly TournamentMatch[],
  tournament?: LeagueOf,
): BracketMatch[] {
  const placed =
    tournament && !isBracketFormat(tournament.tournament_format)
      ? inOneGroup(tournament, matches)
      : withGroups(matches);
  return placed.map((m) => ({
    id: m.id,
    title: m.title ?? null,
    stage: m.stage === "group" || m.stage === "knockout" ? m.stage : null,
    round: m.round ?? null,
    group: m.group_name ?? null,
    team1Id: m.team1_id,
    team2Id: m.team2_id,
    status: m.status,
    winnerId: m.winning_team_id ?? null,
    through: m.through?.team_ids,
    throughAt: m.through?.at,
    resultType: m.result_type ?? null,
    madeAt: m.created_at ?? null,
    endedAt: m.actual_end_time ?? null,
    totals: nrrFigures(m, m.innings ?? []),
  }));
}

/** A tournament match as the planner sees it. */
export interface BracketMatch {
  id: string;
  title?: string | null;
  /** Null for one made by hand that is no group's. */
  stage: "group" | "knockout" | null;
  /** Null for one made by hand. */
  round: number | null;
  group: string | null;
  team1Id: string;
  team2Id: string;
  /** "scheduled", "live", "completed", "abandoned". */
  status: string;
  winnerId: string | null;
  /** Who goes on though nobody won it, as the organisers say (`PutThrough`). */
  through?: readonly string[];
  /** Since when they say so. */
  throughAt?: string;
  /** "win", "tie", "draw", "no_result", "abandoned". */
  resultType: string | null;
  madeAt?: string | null;
  endedAt?: string | null;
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

/** Who goes through: the group winners in group order, then the runners-up, ... */
function throughByRank(
  standings: Map<string, GroupStanding[]>,
  perGroup: number,
): GroupStanding[][] {
  const groups = [...standings.keys()]
    .sort()
    .map((name) => throughFrom(standings.get(name) ?? [], perGroup));
  return Array.from({ length: perGroup }, (_, rank) =>
    groups.flatMap((group) => group[rank] ?? []),
  );
}

const idsOf = (ranks: GroupStanding[][]) =>
  ranks.flat().map((row) => row.teamId);

/** `ranks` with two teams of one rank changed over, each way to do so; the lowest first. */
function changedOver(ranks: GroupStanding[][]): GroupStanding[][][] {
  return ranks
    .flatMap((rows, rank) =>
      rows.flatMap((_, i) =>
        rows.slice(0, i).map((_, j) => {
          const changed = [...rows];
          [changed[i], changed[j]] = [changed[j]!, changed[i]!];
          return ranks.map((r, k) => (k === rank ? changed : r));
        }),
      ),
    )
    .reverse();
}

/**
 * Knockout seeds from group standings: group winners in group order, then
 * runners-up, ... Best against worst keeps teams of a group apart (A1 v B2,
 * B1 v A2), but not with every number of groups (three: C1 v C2). Then two of
 * one rank change places.
 */
export function qualifiersFromGroups(
  standings: Map<string, GroupStanding[]>,
  perGroup: number,
): string[] {
  let ranks = throughByRank(standings, perGroup);
  const groupOf = new Map(ranks.flat().map((row) => [row.teamId, row.group]));
  const clashes = (of: GroupStanding[][]) =>
    knockoutFirstRound(idsOf(of)).fixtures.filter(
      (f) => groupOf.get(f.homeTeamId) === groupOf.get(f.awayTeamId),
    ).length;
  for (let left = clashes(ranks); left > 0; left = clashes(ranks)) {
    const better = changedOver(ranks).find((next) => clashes(next) < left);
    if (!better) break;
    ranks = better;
  }
  return idsOf(ranks);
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
      /** Those that are still to be made. */
      fixtures: KnockoutFixture[];
      byes: string[];
      /** Who begins, best seed first: only with a new first round, to be kept. */
      seeds?: string[];
      /** "Semi-final 2 was deleted", while others of the round are there. */
      again?: string;
      /** The matches of the league before it that are still to come: only with its first round. */
      left?: number;
    }
  /** The current round has matches still to finish. */
  | { kind: "waiting"; matchIds: string[] }
  /** Finished without a winner (tie, no result), and nobody said who goes on. */
  | { kind: "undecided"; label: string; matchIds: string[] }
  /** Two of them where they share the cup. */
  | { kind: "complete"; championIds: string[] }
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
  /** When that was. */
  knockoutMadeAt?: string | null;
  /** Mixed: groups to create (default 2). */
  groupCount?: number;
  /** Teams from each group, or from the league, into the knockout (default {@link usualThrough}). */
  qualifiersPerGroup?: number;
}

const isFinished = (m: BracketMatch) =>
  m.status === "completed" || m.status === "abandoned";

const teamsOf = (m: BracketMatch) => [m.team1Id, m.team2Id];
const pairOf = (m: BracketMatch) => pairKey(m.team1Id, m.team2Id);
const winnerOf = (m: BracketMatch) => teamsOf(m).find((t) => t === m.winnerId);
/** Who goes on from it though nobody won it. */
const chosenOf = (m: BracketMatch) =>
  isFinished(m) && m.through?.length === 1
    ? teamsOf(m).find((t) => t === m.through![0])
    : undefined;
const roundOf = (m: BracketMatch) => m.round ?? 1;
const madeAt = (m: BracketMatch) => m.madeAt ?? "";
const latest = (times: string[]) => [...times].sort().at(-1) ?? "";
/** When it was over; when it was made, where that is not known. */
const overAt = (m: BracketMatch) => latest([madeAt(m), m.endedAt ?? ""]);
/** Since when its winner is through: one that was put through may have played for the third place before. */
const throughAt = (m: BracketMatch) =>
  latest([overAt(m), winnerOf(m) ? "" : (m.throughAt ?? "")]);

const CHANGED: NextRound = {
  kind: "invalid",
  reason:
    "The teams no longer match the first round; schedule the next match by hand",
};

/** Two teams of a round: who is through, and the match that tells or is waited for. */
interface Place {
  teams: string[];
  match?: BracketMatch;
  winner?: string;
  /** The match to make for them, where theirs is gone. */
  fixture?: KnockoutFixture;
}

/**
 * The places of a round that `alive` play, best seed first: those that have
 * their match, then those whose match is gone. One made by hand (`byHand`, the
 * latest first) counts where it is gone, and where it ended without a winner.
 * If none has a winner, the one of the two that was put against a team already
 * through went on without (a walkover, or the better seed after rain), or else
 * the one that the organisers put through.
 */
function placesOf(
  alive: string[],
  round: number,
  knockout: BracketMatch[],
  byHand: BracketMatch[],
): Place[] {
  const { fixtures: planned, byes } = knockoutFirstRound(alive);
  const its = knockout.filter((m) => roundOf(m) === round);
  const later = knockout.filter((m) => roundOf(m) > round).flatMap(teamsOf);

  const placeOf = (a: string, b: string, own: BracketMatch[]): Place => {
    const teams = [a, b];
    // Who plays in a later round has won, whatever became of the match since.
    const on = teams.filter((t) => later.includes(t));
    if (on.length === 1) return { teams, winner: on[0] };
    const played = [
      ...own,
      ...byHand.filter((m) => pairOf(m) === pairKey(a, b)),
    ];
    const match =
      played.find((m) => !isFinished(m) || winnerOf(m)) ??
      played.find(chosenOf) ??
      played[0];
    return {
      teams,
      match,
      winner: match && (winnerOf(match) ?? chosenOf(match)),
    };
  };

  // Those in none of its matches meet as planned, or as it is left to them
  // when a result was put right since, under the names that are free.
  const free = alive.filter(
    (t) => !byes.includes(t) && !its.some((m) => teamsOf(m).includes(t)),
  );
  const names = planned.filter(
    (f) =>
      !its.some(
        (m) =>
          pairOf(m) === pairKey(f.homeTeamId, f.awayTeamId) ||
          m.title?.startsWith(`${f.label}: `),
      ),
  );
  const gone = pairBestWorst(free, round, knockoutRoundLabel(alive.length));
  const places: Place[] = [
    ...its.map((m) => placeOf(m.team1Id, m.team2Id, [m])),
    ...gone.map((f, i) => {
      const { slot, label } = names[i] ?? f;
      return {
        ...placeOf(f.homeTeamId, f.awayTeamId, []),
        fixture: { ...f, slot, label },
      };
    }),
  ];

  // Since when each is through, and since when one of two without a winner may be.
  const through = new Map(byes.map((t) => [t, ""]));
  const undecided = new Map<string, string>();
  const lower: string[] = [];
  for (const { teams, match, winner } of places) {
    if (winner) through.set(winner, match ? throughAt(match) : "");
    else if (match && isFinished(match)) {
      for (const t of teams) undecided.set(t, overAt(match));
      lower.push(...alive.filter((t) => teams.includes(t)).slice(1));
    }
  }
  const nextOnes = byHand.filter((m) => {
    // One that a group lacks (`withGroups`) may be no more than the group's.
    if (m.stage === "group") return false;
    const teams = teamsOf(m);
    const by = (since: Map<string, string>) => (t: string) =>
      madeAt(m) > (since.get(t) ?? "~");
    // The lower seeds of two matches without a winner play for the third place.
    return (
      teams.some(by(through)) ||
      (teams.every(by(undecided)) && !teams.every((t) => lower.includes(t)))
    );
  });
  return places.map((p) => {
    const { match, winner } = p;
    if (match ? !isFinished(match) || winnerOf(match) : winner) return p;
    const others = nextOnes.filter(
      (m) => !teamsOf(m).every((t) => p.teams.includes(t)),
    );
    const on = p.teams.filter((t) => others.flatMap(teamsOf).includes(t));
    return on.length === 1 ? { ...p, winner: on[0] } : p;
  });
}

/**
 * What comes next in a knockout that `entrants` began, best seed first: told
 * round by round from its own matches and from those made by hand since.
 */
function nextKnockoutRound(
  entrants: string[],
  knockout: BracketMatch[] = [],
  byHand: BracketMatch[] = [],
): NextRound {
  if (entrants.length < 2) {
    return { kind: "invalid", reason: "At least 2 teams are needed for a knockout" };
  }
  let alive = entrants;
  /** When the round before was made: nothing older is a match of this one. */
  let before = "";
  /** When it was over: until then a match its group lacked was the group's. */
  let over = "";
  for (let round = 1; alive.length > 1; round += 1) {
    const { fixtures: planned, byes } = knockoutFirstRound(alive);
    const since = byHand.filter(
      (m) => madeAt(m) > (m.stage === "group" ? over : before),
    );
    const places = placesOf(alive, round, knockout, since);
    const open = places.flatMap((p) =>
      p.fixture && !p.match && !p.winner ? p.fixture : [],
    );
    if (open.length > 0) {
      // Too late: the round after it is there.
      if (knockout.some((m) => roundOf(m) > round)) return CHANGED;
      const label = knockoutRoundLabel(alive.length);
      const whole = open.length === planned.length;
      const slots = open.map((f) => f.slot).join(", ");
      const which = `${label} ${slots.replace(/, (\d+)$/, " and $1")}`;
      const deleted = `${which} ${open.length === 1 ? "was" : "were"} deleted`;
      return {
        kind: "knockout",
        round,
        label,
        fixtures: open,
        byes: whole ? byes : [],
        seeds: whole && round === 1 ? entrants : undefined,
        again: knockout.some((m) => roundOf(m) === round) ? deleted : undefined,
      };
    }
    const left = places.flatMap((p) => (p.match && !p.winner ? p.match : []));
    const unfinished = left.filter((m) => !isFinished(m));
    if (unfinished.length > 0) {
      return { kind: "waiting", matchIds: unfinished.map((m) => m.id) };
    }
    if (left.length > 0) {
      // The two of the final share the cup.
      if (alive.length === 2 && left[0]!.through?.length === 2) break;
      return {
        kind: "undecided",
        label: knockoutRoundLabel(alive.length),
        matchIds: left.map((m) => m.id),
      };
    }
    const on = [...byes, ...places.map((p) => p.winner)];
    alive = alive.filter((t) => on.includes(t));
    if (alive.length !== byes.length + planned.length) return CHANGED;
    const pairs = places.map((p) => pairKey(p.teams[0]!, p.teams[1]!));
    const its = [
      ...knockout.filter((m) => roundOf(m) === round),
      ...places.flatMap((p) => p.match ?? []),
      // Those made by hand too, where a later round tells who went on.
      ...since.filter((m) => m.stage !== "group" && pairs.includes(pairOf(m))),
    ];
    // By the first of them: one can have been made again since.
    before = latest([before, its.map(madeAt).sort()[0] ?? ""]);
    over = latest([over, ...its.map(overAt)]);
  }
  return { kind: "complete", championIds: alive };
}

/** The pairs of these teams' first round, and what the match of each is called. */
const firstPairs = (entrants: string[]) =>
  new Map(
    knockoutFirstRound(entrants).fixtures.map((f) => [
      pairKey(f.homeTeamId, f.awayTeamId),
      `${f.label}: `,
    ]),
  );

/**
 * Whether the first round there is, or what is left of it, is that of these
 * entrants, and all who play in a later one are among them.
 */
function matchesFirstRound(
  entrants: string[],
  knockout: BracketMatch[],
): boolean {
  const pairs = firstPairs(entrants);
  return knockout.every((m) =>
    roundOf(m) === 1
      ? pairs.has(pairOf(m))
      : teamsOf(m).every((t) => entrants.includes(t)),
  );
}

/** A round's name at the head of a title, unless somebody edited it. */
export const ROUND_NAME =
  /^(Final|Semi-final|Quarter-final|Round of \d+|First round)(?: \d+)?: /;

/**
 * Who a knockout made before its teams were kept began with: what the
 * organisers set did not count then, nor a match made by hand (one may stand
 * in for a match that is gone). The pairs that are left of a first round can
 * be all there were of a smaller one: the numbers in their titles tell. With
 * those edited, nothing is taken to be missing.
 */
function guessOf(
  { format, seeds, matches }: PlanInput,
  knockout: BracketMatch[],
): string[] | undefined {
  const first = knockout.filter((m) => roundOf(m) === 1);
  const names = first.flatMap((m) => ROUND_NAME.exec(m.title ?? "")?.[1] ?? []);
  const its = matches.filter((m) => m.stage === "group");
  const fields =
    format === "knockout"
      ? [seeds]
      : [its.filter((m) => m.round !== null), its].flatMap((played) => {
          if (played.length === 0) return [];
          const groups = groupsOfMatches(played);
          const standings = groupStandings(groups, played);
          const smallest = Math.min(...groups.map((g) => g.teamIds.length));
          // Before the teams were kept, two of one group could meet at once.
          return Array.from({ length: smallest }, (_, i) => i + 1).flatMap(
            (n) => [
              idsOf(throughByRank(standings, n)),
              qualifiersFromGroups(standings, n),
            ],
          );
        });
  const likely = fields.filter((f) => matchesFirstRound(f, knockout));
  const numbered = likely.find((f) => {
    const pairs = firstPairs(f);
    return first.every((m) => m.title?.startsWith(pairs.get(pairOf(m))!));
  });
  if (numbered && first.length > 0) return numbered;
  const pairs = new Set(first.map(pairOf));
  return likely.find(
    (f) =>
      firstPairs(f).size === pairs.size &&
      (!names.length || names.includes(knockoutRoundLabel(f.length))),
  );
}

/**
 * The next round of a knockout that has begun; null when nothing of it is
 * there. It stays as it was made, whatever was set or put right since.
 */
function carryOn(input: PlanInput): NextRound | null {
  const knockout = input.matches.filter((m) => m.stage === "knockout");
  const kept = input.knockoutSeeds?.length ? input.knockoutSeeds : null;
  if (!kept && knockout.length === 0) return null;
  const entrants = kept ?? guessOf(input, knockout);
  if (!entrants || !matchesFirstRound(entrants, knockout)) return CHANGED;
  const begun = input.knockoutMadeAt ?? knockout.map(madeAt).sort()[0];
  // Two of one group can meet again here, but their first match is the group's.
  const isFirst = (m: BracketMatch) =>
    !input.matches.some(
      (o) => pairOf(o) === pairOf(m) && madeAt(o) < madeAt(m),
    );
  // A league's own match is only ever the league's (`tableMatches`).
  const inGroups = input.format === "mixed";
  const byHand = input.matches
    .filter(
      (m) =>
        m.stage === null || (inGroups && m.stage === "group" && !isFirst(m)),
    )
    .filter((m) => begun && madeAt(m) > begun)
    .sort((a, b) => (madeAt(a) < madeAt(b) ? 1 : -1));
  const next = nextKnockoutRound(entrants, knockout, byHand);
  if (next.kind !== "knockout") return next;
  if (next.seeds) return null;
  // A team that was taken out since does not play on.
  const playing = next.fixtures.flatMap((f) => [f.homeTeamId, f.awayTeamId]);
  return playing.every((t) => input.seeds.includes(t)) ? next : CHANGED;
}

/**
 * How many of each group go on when nobody chose: as many as in the first
 * round that was made before and is gone, else two.
 */
export function usualThrough(
  groups: number,
  knockoutSeeds?: readonly string[] | null,
): number {
  const before = (knockoutSeeds?.length ?? 0) / groups;
  return before > 0 && Number.isInteger(before) ? before : 2;
}

/** How many can play on after a league, the usual ones first. */
export const PLAY_ON = [2, 4, 3, 5, 6, 7, 8] as const;

/** What it comes to when so many of a league play on. */
export function playOnWords(n: number): string {
  if (n === 2) return "The first two play the final";
  // The first waits there for one of them.
  if (n === 3) return "The second and third play for a place in the final";
  const many = ["four", "five", "six", "seven", "eight"][n - 4] ?? n;
  return `The first ${many} ${n === 4 ? "play semi-finals" : n === 8 ? "play quarter-finals" : "go on"}`;
}

/**
 * What comes after a league: the first of its table, in the order everybody
 * sees it, play on. Not all of its matches need to be played (`left`).
 */
function afterLeague(input: PlanInput, seeds: string[]): NextRound {
  const its = input.matches.filter((m) => m.stage === "group");
  if (its.length === 0) {
    return { kind: "invalid", reason: "Make the league's matches first" };
  }
  const most = seeds.length;
  const through =
    input.qualifiersPerGroup ?? usualThrough(1, input.knockoutSeeds);
  if (most > 1 && (through < 2 || through > most)) {
    const choice = most > 2 ? `2 to ${most}` : "2";
    return { kind: "invalid", reason: `Choose ${choice} teams` };
  }
  const group = { name: LEAGUE, teamIds: seeds };
  const table = inTableOrder(
    (groupStandings([group], its, input.table).get(LEAGUE) ?? []).map(
      (row) => ({
        ...row,
        team_id: row.teamId,
        net_run_rate: Math.round(row.netRunRate * 100) / 100,
      }),
    ),
  );
  const next = nextKnockoutRound(idsOf([throughFrom(table, through)]));
  if (next.kind !== "knockout") return next;
  const made = its.map((m) => ({ team1_id: m.team1Id, team2_id: m.team2Id }));
  const toCome = its.filter((m) => m.status === "scheduled" || m.status === "live");
  // Nobody will make one now for a team that is out.
  const missing = missingFixtures(seeds, made, meetingsOf(input.format));
  return { ...next, left: toCome.length + missing.length };
}

/** What "Create next round" creates for a knockout, a mixed tournament, or after a league. */
export function planNextRound(input: PlanInput): NextRound {
  const groupMatches = input.matches.filter((m) => m.stage === "group");
  const going = carryOn(input);
  const out = new Set(
    (input.table ?? [])
      .filter((t) => t.qualification_status === "eliminated")
      .map((t) => t.team_id),
  );
  const seeds = input.seeds.filter((t) => !out.has(t));
  if (input.format === "knockout") return going ?? nextKnockoutRound(seeds);
  if (input.format !== "mixed") return going ?? afterLeague(input, seeds);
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
  const unfinished = (going ? planned : groupMatches).filter(
    (m) => !isFinished(m),
  );
  if (unfinished.length > 0) {
    return { kind: "waiting", matchIds: unfinished.map((m) => m.id) };
  }
  if (going) return going;
  const groups = groupsOfMatches(groupMatches);
  const standings = groupStandings(groups, groupMatches, input.table);
  const perGroup =
    input.qualifiersPerGroup ?? usualThrough(groups.length, input.knockoutSeeds);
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
  return nextKnockoutRound(qualifiersFromGroups(standings, perGroup));
}

"use server";

import { revalidatePath } from "next/cache";
import { allowanceRefusal } from "~/lib/allowance";
import { endWithoutWinner, formatStatus } from "~/lib/cricket";
import type {
  MatchChangeReply,
  MatchChangeRequest,
} from "~/lib/firebase/rpc/match-changes";
import { refreshLiveState } from "~/lib/firebase/live-sync";
import { createServerClient, type ServerClient } from "~/lib/firebase/server";
import { isClubAdminOf } from "~/lib/firebase/permissions";
import { mayOrganise } from "~/lib/firebase/who-may";
import { teamSnapshot } from "~/lib/firebase/team-snapshot";
import type { TeamSnapshot } from "~/lib/firebase/types";
import { inTurn } from "~/lib/made-once";
import { invalidateMatchCache } from "~/lib/match-cache";
import { NOTHING_TO_CHOOSE } from "~/lib/match-changes";
import { withTimes, type TimetablePlan } from "~/lib/timetable";
import {
  bracketMatches,
  byEntry,
  finalByHand,
  groupsOfMatches,
  planNextRound,
  ROUND_NAME,
  usualThrough,
  type BracketMatch,
  type LeagueOf,
  type NextRound,
  type TableMark,
  type TournamentMatch,
} from "~/lib/tournament-scheduler";
import type { TournamentRulesSource } from "~/app/matches/create/match-setup";
import { checked, timetablePlanInput } from "~/app/matches/input";
import { fixtureRulesOf, isBracketFormat, isTournamentOver } from "./rules";

/**
 * "Create next round" for knockout and mixed tournaments: the groups, the
 * first knockout round (with byes), then each next round from the results.
 * And after a league, its final or a round before that: the first of its
 * table play on.
 * Matches are created only between known teams (no "winner of" slots), so
 * the organiser runs this again after each round. Reads: the tournament, its
 * confirmed registrations, its matches and its points table (what the
 * organisers set in it); writes: the new matches, and with the first knockout
 * round its teams (`knockout_seeds`), which the rounds after it go by. A
 * match of the knockout that was deleted is made again before anything else.
 * From one that nobody won goes on whom the organisers put through
 * (`putThrough`).
 */

export interface NextRoundOptions {
  groupCount?: number;
  qualifiersPerGroup?: number;
}

/** A match of the knockout that nobody won: the organisers say who goes on. */
export interface UndecidedMatch {
  id: string;
  /** "Semi-final 2". */
  label: string;
  /** "Abandoned", "Tied". */
  ended: string;
  /** Then it is about the cup, which the two can share. */
  final: boolean;
  teams: TeamSnapshot[];
  /** Whom they chose, so far. */
  chosen: readonly string[];
}

export interface NextRoundPreview {
  kind: NextRound["kind"];
  /** "Group stage", "Semi-final". */
  label: string | null;
  /** `teams`: their ids, with which the page works out the timetable. */
  matches: {
    label: string;
    home: string;
    away: string;
    teams: [string, string];
    round: number;
  }[];
  byes: string[];
  /** Also those that are answered: that can be changed until the next round is made. */
  undecided: UndecidedMatch[];
  /** Why nothing can be created yet, who won, what was deleted, or what is still to be played. */
  message: string | null;
  /** Inputs this step needs (mixed tournaments; after a league, how many play on). */
  needsGroupCount: boolean;
  needsQualifiers: boolean;
  /** How many of each group, or of the league, go on, as chosen or as it was before. */
  qualifiersPerGroup: number;
  /** Those the organisers have not put out: a round can be made of so many. */
  teamCount: number;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Loaded {
  db: ServerClient;
  userId: string;
  tournament: Record<string, unknown> & LeagueOf & { id: string };
  seeds: string[];
  teams: Map<string, TeamSnapshot>;
  matches: BracketMatch[];
  table: TableMark[];
  latestScheduled: string | null;
}

const str = (v: unknown) => (typeof v === "string" ? v : null);

interface RegistrationRow {
  id: string;
  team_id: string | null;
  registered_at?: string | null;
  team?: unknown;
}

/** Seeds in registration order (earliest first) and the teams' snapshots. */
function seedsOf(regs: RegistrationRow[]): {
  seeds: string[];
  teams: Map<string, TeamSnapshot>;
} {
  const ordered = [...regs].sort(byEntry);
  const teams = new Map<string, TeamSnapshot>();
  for (const r of ordered) {
    const team = Array.isArray(r.team) ? r.team[0] : r.team;
    if (r.team_id && team) teams.set(r.team_id, teamSnapshot(team as TeamSnapshot));
  }
  const seeds = ordered.map((r) => r.team_id).filter((t): t is string => !!t);
  return { seeds, teams };
}

type Opened = Pick<Loaded, "db" | "userId" | "tournament">;

/** The tournament, for those who may make its rounds. */
async function open(
  tournamentId: string,
): Promise<{ data: Opened | null; error: string | null }> {
  if (!UUID_RE.test(tournamentId)) return { data: null, error: "Tournament not found" };
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { data: null, error: "You must be logged in" };

  const { data: tournament } = await db
    .from("tournaments")
    .select(
      "id, name, status, tournament_format, match_format, overs_per_innings, custom_overs, match_days, venue, start_date, club_id, season_id, wickets_per_innings, last_man_stands, golden_ball, created_by, knockout_seeds, knockout_made_at",
    )
    .eq("id", tournamentId)
    .maybeSingle();
  if (!tournament) return { data: null, error: "Tournament not found" };
  const isAdmin = await mayOrganise(tournament, user.id, (clubId) =>
    isClubAdminOf(db, clubId, user.id),
  );
  if (!isAdmin) {
    return { data: null, error: "Only tournament organisers can create rounds" };
  }
  return {
    data: { db, userId: user.id, tournament: tournament as Opened["tournament"] },
    error: null,
  };
}

/**
 * Does `work` when it is the request's turn, with the tournament as it is by
 * then: the one before it may have begun its knockout.
 */
const inItsTurn = <T>(
  { db, tournament: { id } }: Opened,
  work: (its: Opened) => Promise<T>,
): Promise<T | { data: null; error: string | null }> =>
  inTurn(db, `matches-${id}`, async () => {
    const { data: its, error } = await open(id);
    return its ? work(its) : { data: null, error };
  });

async function load({
  db,
  userId,
  tournament,
}: Opened): Promise<{ data: Loaded | null; error: string | null }> {
  const tournamentId = tournament.id;

  const [
    { data: regs, error: regError },
    { data: rows, error: matchError },
    { data: table, error: tableError },
  ] = await Promise.all([
    db
      .from("tournament_registrations")
      .select("id, team_id, registered_at, team:teams(id, name, short_name, logo_url)")
      .eq("tournament_id", tournamentId)
      .eq("status", "confirmed"),
    db
      .from("matches")
      .select(
        "id, title, status, stage, round, group_name, team1_id, team2_id, winning_team_id, result_type, through, scheduled_at, created_at, actual_end_time, balls_per_over, overs_per_innings, innings_per_side, wickets_per_innings, last_man_stands, dls_revision, innings_summary",
      )
      .eq("tournament_id", tournamentId),
    db
      .from("tournament_standings")
      .select("team_id, points_adjustment, qualification_status")
      .eq("tournament_id", tournamentId),
  ]);
  const failed = regError ?? matchError ?? tableError;
  if (failed) return { data: null, error: failed.message };

  const { seeds, teams } = seedsOf((regs ?? []) as RegistrationRow[]);
  const all = (rows ?? []) as Array<Record<string, unknown>>;
  const latestScheduled =
    all
      .map((m) => str(m.scheduled_at))
      .filter((at): at is string => !!at)
      .sort()
      .at(-1) ?? null;
  const matches = bracketMatches(
    all.map((m) => ({ ...m, innings: m.innings_summary })) as TournamentMatch[],
    tournament,
  );
  return {
    data: {
      db,
      userId,
      tournament,
      seeds,
      teams,
      matches,
      table: (table ?? []) as TableMark[],
      latestScheduled,
    },
    error: null,
  };
}

function plan(loaded: Loaded, options: NextRoundOptions): NextRound {
  // A tournament that is over takes no new fixtures.
  if (isTournamentOver(loaded.tournament.status as string | null)) {
    return { kind: "invalid", reason: "This tournament is over" };
  }
  return planNextRound({
    format: loaded.tournament.tournament_format as string | null,
    seeds: loaded.seeds,
    matches: loaded.matches,
    table: loaded.table,
    knockoutSeeds: loaded.tournament.knockout_seeds as string[] | null,
    knockoutMadeAt: str(loaded.tournament.knockout_made_at),
    groupCount: options.groupCount,
    qualifiersPerGroup: options.qualifiersPerGroup,
  });
}

function nameOf(loaded: Loaded, teamId: string): string {
  return loaded.teams.get(teamId)?.name ?? "Team";
}

/**
 * What the round of this match is called, where it is for the organisers to
 * say who goes on from it: nobody won it, and no match made since tells. Null
 * for all others. What they said of it already is left aside: it can be
 * changed.
 */
function askedIn(loaded: Loaded, match: BracketMatch): string | null {
  // Of the groups' only those that were planned: one made by hand that its
  // group lacked can be the knockout's. A league's own never are.
  const planned =
    match.stage === "group" &&
    (match.round !== null ||
      !isBracketFormat(loaded.tournament.tournament_format));
  if (match.winnerId || planned) return null;
  const matches = loaded.matches.map((m) =>
    m === match ? { ...m, through: undefined } : m,
  );
  const next = plan({ ...loaded, matches }, {});
  return next.kind === "undecided" && next.matchIds.includes(match.id)
    ? next.label
    : null;
}

function undecidedOf(loaded: Loaded): UndecidedMatch[] {
  return loaded.matches
    .flatMap((m) => {
      const round = askedIn(loaded, m);
      if (!round) return [];
      const { id, title, status, resultType, through = [] } = m;
      return {
        id,
        label: title?.startsWith(round) ? title.split(": ")[0]! : round,
        ended:
          endWithoutWinner({ status, result_type: resultType }) ??
          formatStatus(status),
        final: round === "Final",
        teams: [m.team1Id, m.team2Id].map(
          (t) =>
            loaded.teams.get(t) ?? {
              id: t,
              name: nameOf(loaded, t),
              short_name: null,
              logo_url: null,
            },
        ),
        chosen: through,
      };
    })
    .sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true }),
    );
}

/** What to know before a round is made ahead of a league's last matches. */
const toCome = (matches: number): string | null =>
  matches > 0
    ? `${matches} ${matches === 1 ? "match is" : "matches are"} still to play, so the table can change.`
    : null;

function previewOf(
  loaded: Loaded,
  options: NextRoundOptions,
): NextRoundPreview {
  const next = plan(loaded, options);
  const format = loaded.tournament.tournament_format;
  const groupStage = loaded.matches.some((m) => m.stage === "group");
  const knockout = loaded.matches.some((m) => m.stage === "knockout");
  const out = loaded.table.filter((t) => t.qualification_status === "eliminated");
  const base: NextRoundPreview = {
    kind: next.kind,
    label: null,
    matches: [],
    byes: [],
    undecided: undecidedOf(loaded),
    message: null,
    needsGroupCount: format === "mixed" && !groupStage,
    // Not when one of its matches was made by hand, and the others are missing.
    needsQualifiers:
      format !== "knockout" &&
      groupStage &&
      !knockout &&
      (next.kind !== "knockout" || !!next.seeds),
    qualifiersPerGroup:
      options.qualifiersPerGroup ??
      usualThrough(
        groupsOfMatches(loaded.matches).length,
        loaded.tournament.knockout_seeds as string[] | null,
      ),
    teamCount: loaded.seeds.filter((t) => !out.some((o) => o.team_id === t)).length,
  };
  switch (next.kind) {
    case "groups":
      return {
        ...base,
        label: "Group stage",
        matches: next.fixtures.map((f) => ({
          label: `Group ${f.group}`,
          home: nameOf(loaded, f.homeTeamId),
          away: nameOf(loaded, f.awayTeamId),
          teams: [f.homeTeamId, f.awayTeamId],
          round: f.round,
        })),
      };
    case "knockout":
      return {
        ...base,
        label: next.label,
        matches: next.fixtures.map((f) => ({
          label: f.label,
          home: nameOf(loaded, f.homeTeamId),
          away: nameOf(loaded, f.awayTeamId),
          teams: [f.homeTeamId, f.awayTeamId],
          round: f.round,
        })),
        byes: next.byes.map((t) => nameOf(loaded, t)),
        message: next.again ?? toCome(next.left ?? 0),
      };
    case "waiting":
      return {
        ...base,
        message: `${next.matchIds.length} ${next.matchIds.length === 1 ? "match" : "matches"} of the current round still to finish.`,
      };
    case "undecided":
      return {
        ...base,
        message: `${next.matchIds.length} ${next.matchIds.length === 1 ? "match has" : "matches have"} no winner yet. Decide ${next.matchIds.length === 1 ? "it" : "them"} (a super over or a replay) first.`,
      };
    case "complete": {
      const names = next.championIds.map((t) => nameOf(loaded, t));
      return {
        ...base,
        message:
          names.length > 1
            ? `${names.join(" and ")} share the cup.`
            : `${names[0]} won the tournament.`,
      };
    }
    case "invalid":
      return { ...base, message: next.reason };
  }
}

/** What "Create next round" would create (nothing is written). */
export async function previewNextRound(
  tournamentId: string,
  options: NextRoundOptions = {},
): Promise<{ data: NextRoundPreview | null; error: string | null }> {
  try {
    const { data: its, error: refusal } = await open(tournamentId);
    if (!its) return { data: null, error: refusal };
    const { data: loaded, error } = await load(its);
    if (!loaded) return { data: null, error };
    return { data: previewOf(loaded, options), error: null };
  } catch (err) {
    console.error("previewNextRound failed:", err);
    return { data: null, error: "Could not work out the next round" };
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When the round starts: `firstMatchAt` (an ISO timestamp the organiser's
 * browser builds from their local day and time), else the day after the
 * latest fixture, else the start date at 10:00 UTC, else tomorrow. Null
 * when `firstMatchAt` cannot be read.
 */
function firstDay(loaded: Loaded, firstMatchAt: string | undefined): number | null {
  if (firstMatchAt) {
    const chosen = Date.parse(firstMatchAt);
    return Number.isNaN(chosen) ? null : chosen;
  }
  if (loaded.latestScheduled) {
    const t = Date.parse(loaded.latestScheduled);
    if (!Number.isNaN(t)) return t + DAY_MS;
  }
  const start = Date.parse(`${String(loaded.tournament.start_date)}T10:00:00.000Z`);
  return Number.isNaN(start) ? Date.now() + DAY_MS : start;
}

/** What every match of a round shares: the tournament's rules and links. */
function commonFields(loaded: Loaded) {
  const t = loaded.tournament;
  return {
    ...fixtureRulesOf(t as TournamentRulesSource),
    tournament_id: t.id,
    club_id: (t.club_id as string | null) ?? null,
    season_id: (t.season_id as string | null) ?? null,
    last_man_stands: (t.last_man_stands as boolean | null) ?? false,
    golden_ball: (t.golden_ball as boolean | null) ?? false,
    venue: (t.venue as string | null) ?? null,
    status: "scheduled",
    created_by: loaded.userId,
    match_admins: [loaded.userId],
  };
}

/**
 * Creates the next round's matches, from `firstMatchAt` (see `firstDay`), as
 * `plan` has them follow each other. Without one (an app that does not ask):
 * group rounds a day apart, a knockout round's matches together.
 */
export async function createNextRound(
  tournamentId: string,
  options: NextRoundOptions = {},
  firstMatchAt?: string,
  plan?: TimetablePlan,
): Promise<{ data: { count: number; label: string } | null; error: string | null }> {
  try {
    const { data: its, error } = await open(tournamentId);
    if (!its) return { data: null, error };
    const asked = plan && checked(timetablePlanInput, plan);
    if (asked && "error" in asked) return { data: null, error: asked.error };
    // As a league's matches (`generateTournamentFixtures`).
    return await inItsTurn(its, (now) =>
      makeRound(now, options, firstMatchAt, asked?.value),
    );
  } catch (err) {
    console.error("createNextRound failed:", err);
    return { data: null, error: "Could not create the next round" };
  }
}

/**
 * Keeps the teams of a knockout as its first round is made: before its
 * matches, for once they are there the rounds after it go by these. Why it
 * could not, or null.
 */
async function keepSeeds(
  { db, tournament }: Loaded,
  next: NextRound,
): Promise<string | null> {
  if (next.kind !== "knockout" || !next.seeds) return null;
  const { error } = await db
    .from("tournaments")
    .update({
      knockout_seeds: next.seeds,
      knockout_made_at: new Date().toISOString(),
    })
    .eq("id", tournament.id);
  return error?.message ?? null;
}

/** What `createNextRound` does when it is its turn. */
async function makeRound(
  its: Opened,
  options: NextRoundOptions,
  firstMatchAt: string | undefined,
  timetable: TimetablePlan | undefined,
): Promise<{ data: { count: number; label: string } | null; error: string | null }> {
  const { data: loaded, error } = await load(its);
  if (!loaded) return { data: null, error };
  const next = plan(loaded, options);
  if (next.kind !== "groups" && next.kind !== "knockout") {
    return { data: null, error: previewOf(loaded, options).message };
  }
  const day0 = firstDay(loaded, firstMatchAt);
  if (day0 === null) {
    return { data: null, error: "Pick the first match's day and time" };
  }
  const common = commonFields(loaded);
  const all =
    next.kind === "groups"
      ? next.fixtures.map((f) => {
          const home = nameOf(loaded, f.homeTeamId);
          const away = nameOf(loaded, f.awayTeamId);
          return {
            ...common,
            title: `${home} vs ${away} (Group ${f.group})`,
            team1_id: f.homeTeamId,
            team2_id: f.awayTeamId,
            team1_snapshot: loaded.teams.get(f.homeTeamId) ?? null,
            team2_snapshot: loaded.teams.get(f.awayTeamId) ?? null,
            scheduled_at: new Date(day0 + (f.round - 1) * DAY_MS).toISOString(),
            stage: "group",
            round: f.round,
            group_name: f.group,
          };
        })
      : next.fixtures.map((f) => {
          const home = nameOf(loaded, f.homeTeamId);
          const away = nameOf(loaded, f.awayTeamId);
          return {
            ...common,
            title: `${f.label}: ${home} vs ${away}`,
            team1_id: f.homeTeamId,
            team2_id: f.awayTeamId,
            team1_snapshot: loaded.teams.get(f.homeTeamId) ?? null,
            team2_snapshot: loaded.teams.get(f.awayTeamId) ?? null,
            scheduled_at: new Date(day0).toISOString(),
            stage: "knockout",
            round: f.round,
            group_name: null,
          };
        });
  const rounds = all.map((m) => m.round);
  const rows = timetable
    ? withTimes<(typeof all)[number]>(all, rounds, new Date(day0), timetable)
    : all;
  const refusal =
    (await allowanceRefusal(loaded.db, "fixture", rows.length)) ??
    (await keepSeeds(loaded, next));
  if (refusal) return { data: null, error: refusal };
  const { error: insertError } = await loaded.db.from("matches").insert(rows);
  if (insertError) return { data: null, error: insertError.message };
  revalidatePath(`/tournaments/${its.tournament.id}`);
  return {
    data: {
      count: rows.length,
      label: next.kind === "groups" ? "Group stage" : next.label,
    },
    error: null,
  };
}

/**
 * The organisers say who goes on from a match of the knockout that nobody won
 * (rain, a tie, a side that did not come), or who gets the cup: one side, or
 * both. It can be changed until the round after it is made.
 */
export async function putThrough(
  tournamentId: string,
  matchId: string,
  teamIds: string[],
): Promise<{ error: string | null }> {
  try {
    const { data: its, error } = await open(tournamentId);
    if (!its) return { error };
    // As that round is made (`createNextRound`): never with the other side.
    return await inItsTurn(its, (now) => choose(now, matchId, teamIds));
  } catch (err) {
    console.error("putThrough failed:", err);
    return { error: "Could not save your choice. Try again" };
  }
}

/** What `putThrough` does when it is its turn. */
async function choose(
  its: Opened,
  matchId: string,
  teamIds: string[],
): Promise<{ error: string | null }> {
  const { data: loaded, error } = await load(its);
  if (!loaded) return { error };
  const match = loaded.matches.find((m) => m.id === matchId);
  if (!match) return { error: NOTHING_TO_CHOOSE };
  const round = askedIn(loaded, match);
  const refusal = round ? null : madeSince(loaded, match, teamIds);
  if (refusal) return { error: refusal };
  const { data, error: failed } = await its.db.rpc<MatchChangeReply>(
    "change_match",
    {
      p_match_id: matchId,
      p_change: {
        kind: "put_through",
        tournamentId: its.tournament.id,
        teamIds,
        cup: round === "Final",
        // It was so before the next match was made, where that says it already.
        at: round ? new Date().toISOString() : (match.endedAt ?? ""),
      } satisfies MatchChangeRequest,
    },
  );
  if (failed) throw new Error(failed.message);
  if (data?.refused) return { error: data.refused };
  invalidateMatchCache(matchId);
  revalidatePath(`/matches/${matchId}`);
  revalidatePath(`/tournaments/${its.tournament.id}`);
  return { error: null };
}

/**
 * Why there is nothing to say of this match any more: mostly the next one is
 * made, with one of its two. Null where that is the one who was chosen now.
 */
function madeSince(
  loaded: Loaded,
  match: BracketMatch,
  teamIds: string[],
): string | null {
  const next = loaded.matches.find(
    (made) =>
      made.stage !== "group" &&
      askedIn(
        { ...loaded, matches: loaded.matches.filter((m) => m !== made) },
        match,
      ),
  );
  const on = [match.team1Id, match.team2Id].filter(
    (t) => t === next?.team1Id || t === next?.team2Id,
  );
  if (!next || on.length !== 1) return NOTHING_TO_CHOOSE;
  if (teamIds.join() === on.join()) return null;
  const what = next.title?.startsWith("Final: ") ? "The final" : "The next match";
  return `${what} is made with ${nameOf(loaded, on[0]!)}. Delete it first.`;
}

/**
 * The organisers say that a match of a league, made with New match, is its
 * final (`finalByHand`): the table leaves it out from then on, and the
 * tournament has its winner. Or they take that back. Also once the tournament
 * is over, as its table is still there to be seen.
 */
export async function markFinal(
  tournamentId: string,
  matchId: string,
  isFinal: boolean,
): Promise<{ error: string | null }> {
  try {
    const { data: its, error } = await open(tournamentId);
    if (!its) return { error };
    return await inItsTurn(its, (now) => mark(now, matchId, isFinal));
  } catch (err) {
    console.error("markFinal failed:", err);
    return { error: "Could not save that. Try again" };
  }
}

/** What `markFinal` does when it is its turn. */
async function mark(
  { db, tournament }: Opened,
  matchId: string,
  isFinal: boolean,
): Promise<{ error: string | null }> {
  const { data: rows, error } = await db
    .from("matches")
    .select(
      "id, title, stage, team1_id, team2_id, team1_snapshot, team2_snapshot, result_type, scheduled_at, created_at",
    )
    .eq("tournament_id", tournament.id);
  if (error) return { error: error.message };
  const found = finalByHand(tournament, rows ?? []);
  if (!found || found.match.id !== matchId) {
    return { error: "This match cannot be the final" };
  }

  const { title, team1_id, team2_id, team1_snapshot, team2_snapshot } =
    found.match;
  const saveTournament = () =>
    db
      .from("tournaments")
      .update(
        isFinal
          ? {
              knockout_seeds: [team1_id, team2_id],
              knockout_made_at: new Date().toISOString(),
            }
          : { knockout_seeds: null, knockout_made_at: null },
      )
      .eq("id", tournament.id);
  // A round is read from the title (`ROUND_NAME`).
  const named = /final/i.test(title)
    ? `${team1_snapshot?.name} vs ${team2_snapshot?.name}`
    : title;
  const saveMatch = () =>
    db
      .from("matches")
      .update(
        isFinal
          ? {
              stage: "knockout",
              round: 1,
              title: ROUND_NAME.test(title) ? title : `Final: ${named}`,
            }
          : { stage: null, round: null, title: title.replace(ROUND_NAME, "") },
      )
      .eq("id", matchId);
  // It goes by both: without a final, what was made since counts again too.
  const saveTable = () =>
    db.rpc("recalculate_tournament_standings", {
      p_tournament_id: tournament.id,
    });
  // In this order, so that a second try goes on from a first that broke off:
  // what is marked is told from both. If it is so already, the first may not
  // have come to the table.
  const both = isFinal
    ? [saveTournament, saveMatch]
    : [saveMatch, saveTournament];
  for (const save of [...(found.marked === isFinal ? [] : both), saveTable]) {
    const { error: failed } = await save();
    if (failed) return { error: failed.message };
  }
  await refreshLiveState(db, matchId);
  invalidateMatchCache(matchId);
  revalidatePath(`/matches/${matchId}`);
  revalidatePath(`/tournaments/${tournament.id}`);
  return { error: null };
}

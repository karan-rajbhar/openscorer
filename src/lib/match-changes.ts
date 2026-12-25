/**
 * What an action on a match other than a delivery changes: its settings, a
 * revised target, ending it early, who goes on from it. Pure: each works out
 * the whole change, or why not, from the match and its innings as they
 * stand, and `rpc/match-changes.ts` writes it in one transaction.
 */

import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import type {
  ClubSide,
  DlsRevision,
  InningsRow,
  MatchesRow,
} from "~/lib/firebase/types";
import { isTwoInningsMatch } from "~/lib/multi-innings";

/** Everything one action writes. */
export interface MatchChange {
  /** Fields of the match. */
  match: Partial<MatchesRow>;
  /** Fields of its innings, by id. */
  innings: Map<string, Partial<InningsRow>>;
  /** Score the ball log again: a rule changed who is credited with what. */
  rescore?: boolean;
}

/** The change, why it is refused, or that the match has it already. */
export type PlannedChange = MatchChange | { error: string } | { done: true };

export interface MatchSettingsUpdate {
  matchFormat?: string;
  oversPerInnings?: number;
  targetRuns?: number | null;
  wicketsPerInnings?: number;
  lastManStands?: boolean;
  goldenBall?: boolean;
  /** The ball after a no-ball is a free hit. */
  freeHit?: boolean;
  title?: string;
  ballsPerOver?: number;
  maxBallsPerOver?: number | null;
  wideCountsAsBallFaced?: boolean;
  /** A no-ball counts as a ball faced (the Laws' convention). */
  noBallCountsAsBallFaced?: boolean;
  wideRunsToBatsman?: boolean;
  noballExtrasToBatsman?: boolean;
  /**
   * A club match's side(s) whose players count for the club; changing it
   * moves the match's records in or out of the club statistics.
   */
  clubSide?: ClubSide;
}

/** The match fields a settings save writes as they are. */
function matchSettingsPatch(
  settings: MatchSettingsUpdate,
): Partial<MatchesRow> {
  const fields: Array<[keyof MatchSettingsUpdate, string]> = [
    ["matchFormat", "match_format"],
    ["oversPerInnings", "overs_per_innings"],
    ["wicketsPerInnings", "wickets_per_innings"],
    ["lastManStands", "last_man_stands"],
    ["goldenBall", "golden_ball"],
    ["freeHit", "free_hit"],
    ["title", "title"],
    ["ballsPerOver", "balls_per_over"],
    ["maxBallsPerOver", "max_balls_per_over"],
    ["wideCountsAsBallFaced", "wide_counts_as_ball_faced"],
    ["noBallCountsAsBallFaced", "noball_counts_as_ball_faced"],
    ["wideRunsToBatsman", "wide_runs_to_batsman"],
    ["noballExtrasToBatsman", "noball_extras_to_batsman"],
  ];
  const patch: Record<string, unknown> = {};
  for (const [key, column] of fields) {
    if (settings[key] !== undefined) patch[column] = settings[key];
  }
  // The records and milestone totals move with it (`changeMatch`).
  if (settings.clubSide !== undefined)
    patch.club_side = settings.clubSide === "both" ? null : settings.clubSide;
  return patch;
}

/**
 * Rules deciding who is credited with what: a change re-scores every
 * innings already played. [setting, column, value when unset]
 */
const CREDITING_RULES: Array<[keyof MatchSettingsUpdate, string, boolean]> = [
  ["wideRunsToBatsman", "wide_runs_to_batsman", false],
  ["noballExtrasToBatsman", "noball_extras_to_batsman", false],
  ["wideCountsAsBallFaced", "wide_counts_as_ball_faced", false],
  ["noBallCountsAsBallFaced", "noball_counts_as_ball_faced", true],
];

export interface SettingsInnings {
  id: string;
  innings_number: number;
  target_runs: number | null;
  total_balls: number | null;
  is_completed: boolean | null;
}

interface SettingsMatch {
  current_innings: number | null;
  overs_per_innings: number | null;
  balls_per_over: number | null;
  dls_revision?: { innings_number: number } | null;
  innings_per_side?: number | null;
  match_format?: string | null;
}

/**
 * Why the save cannot change the match's shape: a two-innings match keeps
 * its format and, with no overs limit, gets none (its innings would end at
 * the overs); a limited-overs match does not become a Test after it is made.
 */
function formatRefusal(
  settings: MatchSettingsUpdate,
  match: SettingsMatch,
): string | null {
  const twoInnings = isTwoInningsMatch(match);
  if (
    twoInnings &&
    settings.matchFormat !== undefined &&
    settings.matchFormat !== match.match_format
  ) {
    return "A two-innings match keeps the format it was created with";
  }
  if (twoInnings && !match.overs_per_innings && settings.oversPerInnings !== undefined) {
    return "This match has no overs limit";
  }
  if (!twoInnings && settings.matchFormat === "Test") {
    return "Choose Test when creating a match: it cannot become one later";
  }
  return null;
}

/**
 * Why the save cannot change the over: balls per over stay once an over
 * has a ball, and the overs cannot drop to what the innings in play has
 * bowled (nothing would close it; a super over or a DLS-revised chase does
 * not play to them).
 */
function overRefusal(
  settings: MatchSettingsUpdate,
  match: SettingsMatch,
  innings: readonly SettingsInnings[],
  open: SettingsInnings | null,
): string | null {
  const bpo = match.balls_per_over || 6;
  const newBpo = settings.ballsPerOver ?? bpo;
  if (newBpo !== bpo && innings.some((i) => (i.total_balls ?? 0) > 0)) {
    return "Balls per over cannot change once a ball has been bowled";
  }
  return oversRefusal(settings, match, open);
}

function oversRefusal(
  settings: MatchSettingsUpdate,
  match: SettingsMatch,
  open: SettingsInnings | null,
): string | null {
  const bpo = match.balls_per_over || 6;
  const overs = settings.oversPerInnings ?? match.overs_per_innings ?? 20;
  if (
    open &&
    oversGovern(match, open.innings_number) &&
    overs !== (match.overs_per_innings ?? 20) &&
    overs * bpo <= (open.total_balls ?? 0)
  ) {
    return "The overs must be more than the overs already bowled";
  }
  return null;
}

/** The match's overs set the innings' length (not a super over or DLS). */
export function oversGovern(
  match: Pick<SettingsMatch, "dls_revision" | "innings_per_side" | "match_format">,
  inningsNumber: number,
): boolean {
  return (
    !isSuperOverInnings(match, inningsNumber) &&
    match.dls_revision?.innings_number !== inningsNumber
  );
}

const NOT_A_CHASE = "A target can be set only during a chase";
const TARGET_TOO_LOW = "The target must be at least 1 run";

/** Why a two-innings match takes no target by hand. */
const TWO_INNINGS_TARGET =
  "In a two-innings match the target follows the innings totals";

/**
 * A target counts only for the chase in play, and only when it changed:
 * sending back the one shown must not undo a DLS revision.
 */
function targetChange(
  targetRuns: number | null | undefined,
  open: SettingsInnings | null,
  match: SettingsMatch,
): { inningsId: string; runs: number } | { error: string } | null {
  if (targetRuns == null) return null;
  if (isTwoInningsMatch(match)) {
    return open?.target_runs === targetRuns ? null : { error: TWO_INNINGS_TARGET };
  }
  if (!open || open.innings_number % 2 !== 0) {
    return { error: NOT_A_CHASE };
  }
  return open.target_runs === targetRuns
    ? null
    : { inningsId: open.id, runs: targetRuns };
}

/**
 * What a settings save changes, checked against the match as it stands (the
 * dialog sends every setting, changed or not).
 */
export function settingsChange(
  match: MatchesRow,
  innings: readonly SettingsInnings[],
  settings: MatchSettingsUpdate,
): PlannedChange {
  const current = innings.find(
    (i) => i.innings_number === (match.current_innings ?? 1),
  );
  const open = current && !current.is_completed ? current : null;
  const refusal =
    formatRefusal(settings, match) ??
    overRefusal(settings, match, innings, open);
  if (refusal) return { error: refusal };
  if (settings.targetRuns != null && !isTargetRuns(settings.targetRuns)) {
    return { error: TARGET_TOO_LOW };
  }
  const target = targetChange(settings.targetRuns, open, match);
  if (target && "error" in target) return target;

  const stored = match as unknown as Record<string, boolean | null>;
  return {
    match: {
      ...matchSettingsPatch(settings),
      // A target set by hand replaces any DLS revision.
      ...(target ? { dls_revision: null } : {}),
    },
    innings: new Map(
      target ? [[target.inningsId, { target_runs: target.runs }]] : [],
    ),
    rescore: CREDITING_RULES.some(
      ([key, column, unset]) =>
        settings[key] !== undefined &&
        settings[key] !== (stored[column] ?? unset),
    ),
  };
}

/** A target and overs for the chase, as sent. */
export interface TargetRevision {
  targetRuns: number | null;
  overs?: number | null;
}

/**
 * What "Revise target / overs" changes. It applies to the open chase of the
 * main match (a super over keeps its one over), with a target of at least
 * 1 run and whole overs the chase can still play, up to the match's.
 * Fewer overs are the chase's own revision, so the first innings keeps its
 * quota; at the full overs a target set by hand replaces any revision.
 */
export function targetRevisionChange(
  match: MatchesRow,
  innings: readonly SettingsInnings[],
  sent: TargetRevision,
): PlannedChange {
  if (!isTargetRuns(sent.targetRuns)) return { error: TARGET_TOO_LOW };
  const chase =
    innings.find((i) => i.innings_number === (match.current_innings ?? 1)) ??
    null;
  const refusal = chaseRefusal(match, chase);
  if (refusal || !chase) return { error: refusal ?? NOT_A_CHASE };
  const overs = revisedOvers(match, chase, sent.overs);
  if (typeof overs === "string") return { error: overs };
  return {
    match: {
      dls_revision: overs
        ? revisionOf(chase, sent.targetRuns, overs, true)
        : null,
    },
    innings: new Map([[chase.id, { target_runs: sent.targetRuns }]]),
  };
}

/** What the DLS calculator's result changes, for the innings it names. */
export function dlsChange(
  match: MatchesRow,
  innings: readonly SettingsInnings[],
  sent: { inningsId: string; targetRuns: number; overs: number },
): PlannedChange {
  if (!isTargetRuns(sent.targetRuns)) return { error: TARGET_TOO_LOW };
  const chase = innings.find((i) => i.id === sent.inningsId);
  if (!chase) return { error: "That innings is not part of this match" };
  const refusal =
    chaseRefusal(match, chase) ?? revisedOversRefusal(match, chase, sent.overs);
  if (refusal) return { error: refusal };
  return {
    match: {
      dls_revision: revisionOf(chase, sent.targetRuns, sent.overs, false),
    },
    innings: new Map([[chase.id, { target_runs: sent.targetRuns }]]),
  };
}

function revisionOf(
  chase: SettingsInnings,
  targetRuns: number,
  overs: number,
  byHand: boolean,
): DlsRevision {
  return {
    innings_number: chase.innings_number,
    target_runs: targetRuns,
    overs,
    by_hand: byHand,
  };
}

function isTargetRuns(runs: number | null | undefined): runs is number {
  return runs != null && Number.isInteger(runs) && runs >= 1;
}

function chaseRefusal(
  match: SettingsMatch | null,
  chase: SettingsInnings | null,
): string | null {
  if (isTwoInningsMatch(match)) return TWO_INNINGS_TARGET;
  if (!chase || chase.is_completed || chase.innings_number % 2 !== 0) {
    return NOT_A_CHASE;
  }
  if (isSuperOverInnings(match, chase.innings_number)) {
    return "A super over's target cannot be revised";
  }
  return null;
}

/** Why the chase cannot be played over `overs`, or null. */
function revisedOversRefusal(
  match: SettingsMatch,
  chase: SettingsInnings,
  overs: number,
): string | null {
  const full = match.overs_per_innings ?? 20;
  if (!Number.isInteger(overs) || overs < 1 || overs > full) {
    return `The revised overs must be a whole number from 1 to ${full}`;
  }
  if (overs * (match.balls_per_over || 6) <= (chase.total_balls ?? 0)) {
    return "The revised overs must be more than the overs already bowled";
  }
  return null;
}

/** The chase's revised overs (null: the full overs), or why not. */
function revisedOvers(
  match: SettingsMatch,
  chase: SettingsInnings,
  requested: number | null | undefined,
): number | null | string {
  const full = match.overs_per_innings ?? 20;
  const overs = requested ?? full;
  const refusal = revisedOversRefusal(match, chase, overs);
  if (refusal) return refusal;
  return overs < full ? overs : null;
}

export interface AbandonParams {
  reason: string;
  resultType?: "abandoned" | "no_result" | "win";
  winningTeamId?: string | null;
  notes?: string | null;
  /** Only if nobody plays yet: a side did not turn up (`~/lib/no-show`). */
  beforeStart?: boolean;
}

interface AbandonedMatch {
  status: string | null;
  team1_id: string;
  team2_id: string;
  team1_snapshot: { name?: string | null } | null;
  team2_snapshot: { name?: string | null } | null;
}

/**
 * The result fields of a match ended early. Only a match still to finish
 * ends early (the menu offers it for live and scheduled matches): a
 * finished one keeps its result. Awarded, it names the side and has no
 * margin; otherwise nobody won.
 */
function abandonedResult(
  match: AbandonedMatch,
  params: AbandonParams,
): { fields: Partial<MatchesRow> } | { error: string } {
  if (match.status !== "live" && match.status !== "scheduled") {
    return { error: "This match has already ended" };
  }
  const resultType = params.resultType ?? "abandoned";
  const winner = resultType === "win" ? awardedSide(match, params) : null;
  if (resultType === "win" && !winner) {
    return { error: "Choose the side the match is awarded to" };
  }
  const outcome = winner
    ? `Match awarded to ${winner.name}: ${params.reason}`
    : `Match abandoned: ${params.reason}`;
  return {
    fields: {
      status: "abandoned",
      result_type: resultType,
      result_description: [outcome, params.notes].filter(Boolean).join(". "),
      winning_team_id: winner ? winner.id : null,
      win_margin: null,
      win_margin_type: null,
    },
  };
}

/** The side named as the winner, if it plays in the match. */
function awardedSide(
  match: AbandonedMatch,
  params: AbandonParams,
): { id: string; name: string } | null {
  const id = params.winningTeamId;
  if (id !== match.team1_id && id !== match.team2_id) return null;
  const snapshot =
    id === match.team1_id ? match.team1_snapshot : match.team2_snapshot;
  return { id, name: snapshot?.name ?? "the winners" };
}

/** Whether the match ended early with this very result. */
function endedAs(match: MatchesRow, params: AbandonParams): boolean {
  const asked = abandonedResult(
    { ...(match as unknown as AbandonedMatch), status: "live" },
    params,
  );
  return (
    "fields" in asked &&
    (["result_type", "result_description", "winning_team_id"] as const).every(
      (key) => (match[key] ?? null) === (asked.fields[key] ?? null),
    )
  );
}

/**
 * What ending a match early changes: its result, and the innings in play
 * closed with it.
 */
export function endEarlyChange(
  match: MatchesRow,
  innings: readonly SettingsInnings[],
  params: AbandonParams,
  now: string,
): PlannedChange {
  // Asked again after its answer was lost: it is done, not refused.
  if (match.status === "abandoned" && endedAs(match, params)) {
    return { done: true };
  }
  if (params.beforeStart && match.status === "live") {
    return { error: "This match has begun" };
  }
  const result = abandonedResult(match as unknown as AbandonedMatch, params);
  if ("error" in result) return result;
  return {
    match: { ...result.fields, actual_end_time: now },
    innings: new Map(
      innings
        .filter((i) => !i.is_completed)
        .map((i) => [i.id, { is_completed: true }]),
    ),
  };
}

export interface PutThroughParams {
  tournamentId: string;
  /** One of the match's two sides; both of a final's: they share the cup. */
  teamIds: string[];
  /** Whether it is the final. */
  cup: boolean;
  /** Since when they go on. */
  at: string;
}

export const NOTHING_TO_CHOOSE =
  "There is nothing to choose for this match now";

/**
 * Who goes on from a knockout match that nobody won. Which match that is, and
 * that the round after it is still to be made, `putThrough`
 * (`app/tournaments/bracket-actions`) has looked at; the match itself can have
 * been opened again since, or won.
 */
export function putThroughChange(
  match: MatchesRow,
  { tournamentId, teamIds, cup, at }: PutThroughParams,
): PlannedChange {
  const over = match.status === "completed" || match.status === "abandoned";
  if (match.tournament_id !== tournamentId || !over || match.winning_team_id) {
    return { error: NOTHING_TO_CHOOSE };
  }
  const sides = [match.team1_id, match.team2_id].filter((t) =>
    teamIds.includes(t),
  );
  const most = cup ? 2 : 1;
  if (!sides.length || sides.length > most || sides.length < teamIds.length) {
    return { error: "Choose one of the two sides" };
  }
  // Said once more: it stands since it was said first.
  if (match.through?.team_ids.join() === sides.join()) return { done: true };
  return {
    match: { through: { team_ids: sides, cup, at } },
    innings: new Map(),
  };
}

import type { DlsRevision, PutThrough } from "./firebase/types";
import { daysOf, isTwoInningsMatch, lastMainInningsOf } from "./multi-innings";
import type {
  BattingPerformance,
  BowlingPerformance,
  FallOfWicket,
  Innings,
  Match,
} from "./match-types";

/**
 * Shared cricket math and formatting — one implementation for the whole app.
 */

/**
 * Cricket overs notation from a ball count: 12 -> "2.0", 8 -> "1.2".
 * Guaranteed integer math — immune to floating point drift or two-dot strings.
 */
export const oversFromBalls = (
  balls: number | null | undefined,
  ballsPerOver: number = 6,
): string => {
  if (balls == null || isNaN(balls)) return "0.0";
  const bpo = ballsPerOver > 0 ? ballsPerOver : 6;
  const safeBalls = Math.max(0, Math.round(balls));
  return `${Math.floor(safeBalls / bpo)}.${safeBalls % bpo}`;
};

/** Decimal overs (engine's 1.2-style) back to a ball count. */
export const ballsFromOvers = (
  overs: number,
  ballsPerOver: number = 6,
): number => {
  const bpo = ballsPerOver > 0 ? ballsPerOver : 6;
  return Math.floor(overs) * bpo + Math.round((overs - Math.floor(overs)) * 10);
};

/** Balls bowled by a bowler row, tolerating either engine column. */
export const bowlerBalls = (
  b: Pick<BowlingPerformance, "balls_bowled" | "overs_bowled">,
  ballsPerOver: number = 6,
): number =>
  (b.balls_bowled ?? 0) > 0
    ? b.balls_bowled
    : ballsFromOvers(b.overs_bowled ?? 0, ballsPerOver);

/** Format bowler overs notation from either balls_bowled or overs_bowled. */
export const formatBowlerOvers = (
  b: Pick<BowlingPerformance, "balls_bowled" | "overs_bowled">,
  ballsPerOver: number = 6,
): string => oversFromBalls(bowlerBalls(b, ballsPerOver), ballsPerOver);

/** Compute bowler economy rate from either balls_bowled or overs_bowled. */
export const bowlerEconomy = (
  b: Pick<
    BowlingPerformance,
    "balls_bowled" | "overs_bowled" | "runs_conceded"
  >,
  ballsPerOver: number = 6,
): string => economyRate(b.runs_conceded, bowlerBalls(b, ballsPerOver), ballsPerOver);

export const hasBowled = (
  b: Pick<BowlingPerformance, "balls_bowled" | "overs_bowled">,
): boolean => (b.balls_bowled ?? 0) > 0 || (b.overs_bowled ?? 0) > 0;

export const strikeRate = (
  runs: number | null | undefined,
  balls: number | null | undefined,
): string =>
  balls && balls > 0 ? (((runs ?? 0) / balls) * 100).toFixed(1) : "—";

export const economyRate = (
  runs: number | null | undefined,
  balls: number | null | undefined,
  ballsPerOver: number = 6,
): string => {
  const bpo = ballsPerOver > 0 ? ballsPerOver : 6;
  return balls && balls > 0 ? ((runs ?? 0) / (balls / bpo)).toFixed(2) : "—";
};

/** Standard Cricket Run Rate (runs per overs). */
export const runRate = (
  runs: number | null | undefined,
  balls: number | null | undefined,
  ballsPerOver: number = 6,
): string => {
  const bpo = ballsPerOver > 0 ? ballsPerOver : 6;
  return balls && balls > 0 ? (((runs ?? 0) * bpo) / balls).toFixed(2) : "0.00";
};

/** Total balls bowled in an innings, resolving total_balls or decimal total_overs. */
export const inningsBalls = (
  inn: Pick<Innings, "total_balls" | "total_overs"> | null | undefined,
  ballsPerOver: number = 6,
): number => {
  if (!inn) return 0;
  if (inn.total_balls != null && inn.total_balls > 0) return inn.total_balls;
  if (inn.total_overs != null && inn.total_overs > 0)
    return ballsFromOvers(inn.total_overs, ballsPerOver);
  return 0;
};

/** Legal balls remaining in a limited-overs innings (always an integer). */
export const ballsRemaining = (
  oversPerInnings: number,
  ballsBowled: number,
  ballsPerOver: number = 6,
): number => {
  const bpo = ballsPerOver > 0 ? ballsPerOver : 6;
  return Math.max(0, Math.round(oversPerInnings * bpo) - ballsBowled);
};

/** The DLS revision of this innings' target, if it has one. */
export function dlsRevisionFor(
  match: { dls_revision?: DlsRevision | null },
  inningsNumber: number,
): DlsRevision | null {
  const d = match.dls_revision;
  return d && d.innings_number === inningsNumber && d.overs > 0 ? d : null;
}

/** The overs an innings has: a super over's one, a DLS revision's, else the match's. */
export function inningsOvers(
  match: Pick<Match, "overs_per_innings" | "dls_revision" | "innings_per_side">,
  inningsNumber: number,
): number {
  if (inningsNumber > lastMainInningsOf(match)) return 1;
  return (
    dlsRevisionFor(match, inningsNumber)?.overs ?? match.overs_per_innings ?? 0
  );
}

/**
 * The chase in a line, "Warriors need 40 runs from 30 balls", counting the
 * overs the innings has (a revision's, then named: "(DLS target 98)", or
 * "(revised target 98)" for one set by hand); null without a target or
 * once it is reached.
 */
export function chaseLine(
  match: Pick<Match, "overs_per_innings" | "dls_revision" | "innings_per_side">,
  inn: Pick<
    Innings,
    "innings_number" | "target_runs" | "total_runs" | "total_balls" | "total_overs"
  >,
  battingName: string,
  ballsPerOver: number = 6,
): string | null {
  const target = inn.target_runs;
  if (!target) return null;
  const need = target - (inn.total_runs ?? 0);
  if (need <= 0) return null;
  const balls = inningsBalls(inn, ballsPerOver);
  const overs = inningsOvers(match, inn.innings_number);
  const left = overs ? ballsRemaining(overs, balls, ballsPerOver) : 0;
  const runs = `${need} ${need === 1 ? "run" : "runs"}`;
  const line =
    left > 0
      ? `${battingName} need ${runs} from ${left} ${left === 1 ? "ball" : "balls"}`
      : `${battingName} need ${runs}`;
  return `${line}${revisedTargetNote(match, inn.innings_number, target)}`;
}

/** " (DLS target 98)", or " (revised target 98)" for one set by hand. */
function revisedTargetNote(
  match: Pick<Match, "dls_revision">,
  inningsNumber: number,
  target: number,
): string {
  const revision = dlsRevisionFor(match, inningsNumber);
  if (!revision) return "";
  return ` (${revision.by_hand ? "revised" : "DLS"} target ${target})`;
}

/**
 * A match's status as a viewer reads it: "innings_break" from the end of
 * an innings until the next one's first ball (the engine keeps the match
 * "live" and opens the chase straight away), "awarded" where one was given up
 * and a side has it all the same, else the stored status.
 */
export function displayStatusOf(
  match: Pick<Match, "status" | "innings" | "winning_team_id">,
): string {
  if (match.status === "abandoned" && match.winning_team_id) return "awarded";
  if (match.status !== "live") return match.status;
  const innings = match.innings ?? [];
  const open = innings.find((i) => !i.is_completed);
  if (!open || open.innings_number < 2) return match.status;
  const untouched =
    inningsBalls(open) === 0 &&
    (open.total_runs ?? 0) === 0 &&
    (open.total_wickets ?? 0) === 0;
  const previousDone = innings.some(
    (i) => i.innings_number === open.innings_number - 1 && i.is_completed,
  );
  return untouched && previousDone ? "innings_break" : match.status;
}

/** Required run rate (runs needed per remaining overs). */
export const requiredRunRate = (
  runsNeeded: number,
  ballsRem: number,
  ballsPerOver: number = 6,
): string => {
  const bpo = ballsPerOver > 0 ? ballsPerOver : 6;
  return ballsRem > 0 ? ((runsNeeded * bpo) / ballsRem).toFixed(2) : "—";
};

export type DeliveryFields = {
  runs_scored?: number | null;
  extras?: number | null;
  extra_type?: string | null;
  is_wicket?: boolean | null;
  dismissal_type?: string | null;
  no_ball_runs?: string | null;
};

/**
 * Dismissals that may take either batter (run out, obstructing the field)
 * and retirements, which either batter may take; every other dismissal is
 * the striker's.
 */
export function dismissesEitherBatter(type: string | null | undefined): boolean {
  return (
    type === "run_out" ||
    type === "obstructing" ||
    type === "retired_hurt" ||
    type === "retired_out"
  );
}

/** A batter is out on this entry: retired hurt is neither out nor a wicket. */
export function isWicketFall(
  b: Pick<DeliveryFields, "is_wicket" | "dismissal_type">,
): boolean {
  return Boolean(b.is_wicket) && b.dismissal_type !== "retired_hurt";
}

/**
 * "4 1 W wd 6" style label for one entry of an over: the one spelling of a
 * ball, on every screen and in `live_state.this_over_balls`. A wicket keeps
 * what else the ball brought ("W+3" run out after 3, "W+wd" stumped off a
 * wide); a retirement (logged between deliveries) is "rh" / "ro", not a
 * wicket ball.
 */
export function deliveryLabel(b: DeliveryFields): string {
  if (b.is_wicket && b.dismissal_type === "retired_hurt") return "rh";
  if (b.is_wicket && b.dismissal_type === "retired_out") return "ro";
  if (!b.is_wicket) return runsLabel(b);
  return (b.runs_scored ?? 0) + (b.extras ?? 0) > 0
    ? `W+${runsLabel(b)}`
    : "W";
}

/** A ball's label apart from any wicket on it. */
function runsLabel(b: DeliveryFields): string {
  switch (b.extra_type) {
    case "wide": {
      // Older wides carry their runs in `runs_scored`.
      const more = (b.extras ?? 0) - 1 + (b.runs_scored ?? 0);
      return `wd${more > 0 ? `+${more}` : ""}`;
    }
    case "no_ball": {
      // Byes / leg byes off it: in extras after the 1-run penalty ("nb+2b").
      if (b.no_ball_runs === "bye" || b.no_ball_runs === "leg_bye") {
        const byes = Math.max(0, (b.extras ?? 0) - 1);
        return byes > 0
          ? `nb+${byes}${b.no_ball_runs === "bye" ? "b" : "lb"}`
          : "nb";
      }
      // Scorer payload: runs_scored = bat runs, extras = 1 (the no-ball).
      return `nb${(b.runs_scored ?? 0) > 0 ? `+${b.runs_scored}` : ""}`;
    }
    case "bye":
      return `b${b.extras ?? 0}`;
    case "leg_bye":
      return `lb${b.extras ?? 0}`;
    case "penalty":
      return `p${b.extras ?? 0}`;
    case "bonus":
      return `bon${b.extras ?? 0}`;
    default:
      return String(b.runs_scored ?? 0);
  }
}

export type DeliveryLabelKind =
  | "dot"
  | "run"
  | "four"
  | "six"
  | "wicket"
  | "extra"
  | "event";

/**
 * What a {@link deliveryLabel} is, from the label alone (all `live_state`
 * holds): "event" is logged between balls (a retirement, runs awarded).
 */
export function deliveryLabelKind(label: string): DeliveryLabelKind {
  if (label === "W" || label.startsWith("W+")) return "wicket";
  if (label === "rh" || label === "ro" || /^(p|bon)\d/.test(label))
    return "event";
  if (/^(wd|nb|b\d|lb\d)/.test(label)) return "extra";
  if (label === "4") return "four";
  if (label === "6") return "six";
  return label === "0" ? "dot" : "run";
}

/** Whether a {@link deliveryLabel} counts towards the over ("W+wd" does not). */
export function isLegalDeliveryLabel(label: string): boolean {
  return (
    deliveryLabelKind(label) !== "event" && !/(^|\+)(wd|nb)/.test(label)
  );
}

/**
 * How a ball-log entry is coloured on a ball chip: a wicket, a four or six
 * off the bat, an extra, runs, or a dot (a retirement, logged between
 * deliveries, stays quiet like a dot).
 */
export function deliveryKind(b: {
  runs_scored?: number | null;
  extra_type?: string | null;
  is_wicket?: boolean | null;
  dismissal_type?: string | null;
}): "dot" | "run" | "four" | "six" | "wicket" | "extra" {
  const retired =
    b.dismissal_type === "retired_hurt" || b.dismissal_type === "retired_out";
  if (b.is_wicket && !retired) return "wicket";
  if (b.is_wicket) return "dot";
  if (b.extra_type && b.extra_type !== "no_ball") return "extra";
  if (b.runs_scored === 6) return "six";
  if (b.runs_scored === 4) return "four";
  if (b.extra_type === "no_ball") return "extra";
  return (b.runs_scored ?? 0) > 0 ? "run" : "dot";
}

const DISMISSAL_SHORT: Record<string, string> = {
  bowled: "b",
  caught: "c",
  lbw: "lbw b",
  stumped: "st",
  run_out: "run out",
  hit_wicket: "hw b",
  obstructing: "obstr",
  timed_out: "timed out",
  handled_ball: "handled ball",
  retired_hurt: "retired hurt",
  retired_out: "retired out",
};

/**
 * "c & b" is one dismissal only: caught, by the bowler. A bowler who runs a
 * batter out or stumps them is `run out (Bowler)` / `st Bowler b Bowler`. By
 * id: two players can share a name, and overlays print surnames.
 */
export function isCaughtAndBowled(
  dismissalType: string | null | undefined,
  fielderId: string | null | undefined,
  bowlerId: string | null | undefined,
): boolean {
  return dismissalType === "caught" && !!fielderId && fielderId === bowlerId;
}

/**
 * The fielding figure a dismissal credits its fielder with, if any: the one
 * rule for career records, leaderboards and top performers. A bowled or
 * obstructing wicket credits no fielder, even if the record names one.
 */
export function fieldingCreditOf(
  dismissalType: string | null | undefined,
): "catches" | "stumpings" | "run_outs" | null {
  const type = (dismissalType ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  if (type === "caught" || type === "caught_and_bowled") return "catches";
  if (type === "stumped") return "stumpings";
  if (type === "run_out") return "run_outs";
  return null;
}

/**
 * Detailed dismissal string when bowler/fielder names are directly provided.
 * `caughtAndBowled` comes from {@link isCaughtAndBowled} when the ids are
 * known; without them, by name. Nothing is guessed: no fielder recorded is
 * not "c & b", and an unknown dismissal is not "bowled".
 */
/** The formats with a set length: anything else has no name to give. */
const FORMAT_OVERS: Record<string, number> = { T10: 10, T20: 20, ODI: 50 };

type MatchFormatFields = {
  match_format?: string | null;
  overs_per_innings?: number | null;
  /** 2: each side bats twice (`~/lib/multi-innings`). */
  innings_per_side?: number | null;
  /** Days of a two-innings match. */
  days?: number | null;
};

/**
 * The format's name, when it says something true: "T20", "Test". Null for
 * "Custom", and for a format the overs contradict (a "T10" of 8 overs).
 */
export function namedFormat(match: MatchFormatFields): string | null {
  const { match_format: format, overs_per_innings: overs } = match;
  if (!format || format === "Custom") return null;
  if (overs && FORMAT_OVERS[format] && FORMAT_OVERS[format] !== overs) {
    return null;
  }
  return format;
}

/** What to call the format in a few characters: "T20", "Test", or "8 overs". */
export function matchFormatName(match: MatchFormatFields): string {
  const { overs_per_innings: overs } = match;
  if (isTwoInningsMatch(match)) return namedFormat(match) ?? "Two innings";
  return namedFormat(match) ?? (overs ? `${overs} ${overWord(overs)}` : "Match");
}

/** After a match's number of overs: "1 over", "8 overs". */
export const overWord = (overs: number | null | undefined) =>
  overs === 1 ? "over" : "overs";

/**
 * The format with its length: "T20 · 20 overs", or just "8 overs"; a
 * two-innings match by its days: "Test · 5 days", "Two innings · 1 day ·
 * 20 overs".
 */
export function matchFormatLabel(
  match: MatchFormatFields,
  oversWord = overWord(match.overs_per_innings),
): string {
  const { overs_per_innings: overs } = match;
  const named = namedFormat(match);
  if (isTwoInningsMatch(match)) {
    const days = daysOf(match);
    return [
      named ?? "Two innings",
      days ? `${days} ${days === 1 ? "day" : "days"}` : null,
      overs ? `${overs} ${oversWord}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (!overs) return named ?? "Match";
  return [named, `${overs} ${oversWord}`].filter(Boolean).join(" · ");
}

export function formatHowOut(
  isOut: boolean | null | undefined,
  dismissalType?: string | null,
  bowlerName?: string | null,
  fielderName?: string | null,
  caughtAndBowled?: boolean,
): string {
  if (!isOut) {
    return dismissalType === "retired_hurt" ? "retired hurt" : "not out";
  }
  const type = dismissalType;
  if (!type) return "out";

  switch (type) {
    case "bowled":
      return bowlerName ? `b ${bowlerName}` : "b";
    case "hit_wicket":
      return bowlerName ? `hw b ${bowlerName}` : "hit wicket";
    case "lbw":
      return bowlerName ? `lbw b ${bowlerName}` : "lbw";
    case "caught":
      if (bowlerName && (caughtAndBowled ?? fielderName === bowlerName)) {
        return `c & b ${bowlerName}`;
      }
      if (fielderName && bowlerName) return `c ${fielderName} b ${bowlerName}`;
      if (fielderName) return `c ${fielderName}`;
      return bowlerName ? `caught b ${bowlerName}` : "caught";
    case "stumped":
      if (fielderName && bowlerName) return `st ${fielderName} b ${bowlerName}`;
      if (fielderName) return `st ${fielderName}`;
      if (bowlerName) return `st b ${bowlerName}`;
      return "stumped";
    case "run_out":
      return `run out${fielderName ? ` (${fielderName})` : ""}`;
    default:
      return (DISMISSAL_SHORT[type] ?? type).replace(/_/g, " ");
  }
}

/**
 * Full dismissal text, e.g. "c Sharma b Patel", "b Jones", "run out (Kumar)".
 * `named`: how the bowler and the fielder are written, where whole names are
 * too long.
 */
export function dismissalText(
  batter: Pick<BattingPerformance, "user_id" | "is_out" | "dismissal_type">,
  fow: FallOfWicket[],
  named: (name: string | null | undefined) => string | null | undefined = (name) => name,
): string {
  const entry = fow.find((f) => f.batsman_out_id === batter.user_id);
  const type = batter.dismissal_type ?? entry?.dismissal_type;
  return formatHowOut(
    batter.is_out,
    type,
    named(entry?.bowler?.full_name),
    named(entry?.fielder?.full_name),
    isCaughtAndBowled(type, entry?.fielder_id, entry?.bowler_id),
  );
}

/** Sentence-case label for dismissal types, e.g. "run_out" -> "Run out", "bowled" -> "Bowled", "lbw" -> "LBW". */
export function formatDismissalType(type?: string | null): string {
  if (!type) return "Out";
  const map: Record<string, string> = {
    bowled: "Bowled",
    caught: "Caught",
    lbw: "LBW",
    run_out: "Run out",
    stumped: "Stumped",
    hit_wicket: "Hit wicket",
    obstructing: "Obstructing the field",
    timed_out: "Timed out",
    handled_ball: "Handled ball",
    retired_hurt: "Retired hurt",
    retired_out: "Retired out",
  };
  const words = type.replace(/_/g, " ");
  return map[type] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

/** Human-friendly label for extra types, e.g. "no_ball" -> "No Ball", "leg_bye" -> "Leg Bye". */
export function formatExtraType(type?: string | null): string {
  if (!type) return "";
  const map: Record<string, string> = {
    wide: "Wide",
    no_ball: "No Ball",
    bye: "Bye",
    leg_bye: "Leg Bye",
    penalty: "Penalty",
  };
  return (
    map[type] ??
    type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Human-friendly label for match, tournament, and membership statuses. */
export function formatStatus(status?: string | null): string {
  if (!status) return "";
  const map: Record<string, string> = {
    // Matches read the same as their status chip (`MatchStatusChip`).
    scheduled: "Upcoming",
    live: "Live",
    completed: "Completed",
    abandoned: "Abandoned",
    awarded: "Awarded",
    cancelled: "Cancelled",
    registration_open: "Registration open",
    in_contention: "In contention",
    innings_break: "Innings break",
    ongoing: "Ongoing",
    upcoming: "Upcoming",
    pending: "Pending",
    confirmed: "Confirmed",
    rejected: "Rejected",
    withdrawn: "Withdrawn",
    active: "Active",
    inactive: "Inactive",
    banned: "Banned",
  };
  // Sentence case: "No result", not "No Result".
  const words = status.replace(/_/g, " ");
  return map[status] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

/** Human-friendly label for tournament formats. */
export function formatTournamentFormat(format?: string | null): string {
  if (!format) return "League";
  const map: Record<string, string> = {
    round_robin: "Round robin",
    league: "League",
    knockout: "Knockout",
    mixed: "Mixed",
  };
  const words = format.replace(/_/g, " ");
  return map[format] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

/** Human-friendly label for player team roles. */
/**
 * The mark after a name for a squad role (M10, P7): " (c)", " (vc)",
 * " (wk)", or nothing for anyone else. Squads show it instead of a line
 * saying the role.
 */
export function roleMark(role?: string | null): string {
  if (role === "captain") return " (c)";
  if (role === "vice_captain") return " (vc)";
  if (role === "wicket_keeper") return " (wk)";
  return "";
}

/**
 * A squad role worth a line under the name: one the mark does not carry
 * and that is not plain "player" ("All-rounder"), else null.
 */
export function squadRoleLine(role?: string | null): string | null {
  if (!role || role === "player" || roleMark(role)) return null;
  return formatPlayerRole(role);
}

export function formatPlayerRole(role?: string | null): string {
  if (!role) return "Player";
  const map: Record<string, string> = {
    captain: "Captain",
    vice_captain: "Vice-captain",
    wicket_keeper: "Wicket-keeper",
    all_rounder: "All-rounder",
    batsman: "Batter",
    bowler: "Bowler",
    player: "Player",
  };
  return (
    map[role] ??
    role.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Human-friendly label for club types. */
export function formatClubType(type?: string | null): string {
  if (!type) return "Community";
  const map: Record<string, string> = {
    community: "Community",
    corporate: "Corporate",
    school: "School",
    professional: "Professional",
  };
  return (
    map[type] ??
    type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Human-friendly label for team types. */
export function formatTeamType(type?: string | null): string {
  if (!type) return "Club";
  const map: Record<string, string> = {
    club: "Club",
    match: "Match",
    tournament: "Tournament",
  };
  return (
    map[type] ??
    type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Whether an innings is being played now: the match is live and it is open. */
export const inningsInPlay = (
  match: Pick<Match, "status">,
  innings: Pick<Innings, "is_completed"> | undefined,
): boolean => match.status === "live" && Boolean(innings) && !innings?.is_completed;

/** Innings in which a team batted. */
export const inningsForTeam = (
  match: Match,
  teamId: string,
): Innings | undefined => match.innings?.find((i) => i.team_id === teamId);

/**
 * The two sides in batting order, as official scorecards list them: the
 * side that batted first, then the chasing side (team 1 first until
 * someone has batted). Each with its latest innings of the match proper
 * (not a super over) and, in a two-innings match, the innings it batted
 * before that (`earlier`, in order; empty otherwise).
 */
export function sidesInBattingOrder<
  T,
  I extends { team_id?: string | null; innings_number: number },
>(match: {
  team1_id?: string | null;
  team2_id?: string | null;
  team1: T;
  team2: T;
  innings?: I[] | null;
  innings_per_side?: number | null;
}): [
  { team: T; innings: I | undefined; earlier: I[] },
  { team: T; innings: I | undefined; earlier: I[] },
] {
  const last = lastMainInningsOf(match);
  const main = (match.innings ?? []).filter((i) => i.innings_number <= last);
  const sideOf = (team: T, teamId?: string | null) => {
    const own = main
      .filter((i) => i.team_id === teamId)
      .sort((a, b) => a.innings_number - b.innings_number);
    return { team, innings: own.at(-1), earlier: own.slice(0, -1) };
  };
  const side1 = sideOf(match.team1, match.team1_id);
  const side2 = sideOf(match.team2, match.team2_id);
  const firstBatting = main.find((i) => i.innings_number === 1)?.team_id;
  return firstBatting && firstBatting === match.team2_id
    ? [side2, side1]
    : [side1, side2];
}

/**
 * Scorecard order: the order the batters came in (`batting_position`),
 * those without one last, in their stored order (sort is stable).
 */
export function byBattingOrder(
  a: { batting_position?: number | null },
  b: { batting_position?: number | null },
): number {
  const pa = a.batting_position || Number.MAX_SAFE_INTEGER;
  const pb = b.batting_position || Number.MAX_SAFE_INTEGER;
  return pa - pb;
}

/** Top batters of a team, best first. */
export function topBatters(
  innings: Innings | undefined,
  limit = 3,
): BattingPerformance[] {
  return (innings?.batting_performances ?? [])
    .filter(
      (b) => (b.balls_faced ?? 0) > 0 || b.is_out || (b.runs_scored ?? 0) > 0,
    )
    .sort((a, b) => (b.runs_scored ?? 0) - (a.runs_scored ?? 0))
    .slice(0, limit);
}

/**
 * The best bowlers of an innings: those who bowled in it, so the other
 * side's, as a scorecard lists them under the batting. Goes with `topBatters`
 * of the same innings.
 */
export function topBowlers(
  innings: Innings | undefined,
  limit = 3,
): BowlingPerformance[] {
  return (innings?.bowling_performances ?? [])
    .filter(hasBowled)
    .sort(
      (a, b) =>
        (b.wickets_taken ?? 0) - (a.wickets_taken ?? 0) ||
        (a.runs_conceded ?? 0) - (b.runs_conceded ?? 0),
    )
    .slice(0, limit);
}

/** "36/1 (6.0)" style score line for a team's innings. */
export function scoreLine(innings: Innings | undefined, ballsPerOver = 6): string {
  if (!innings) return "Yet to bat";
  const balls = inningsBalls(innings, ballsPerOver);
  return `${innings.total_runs}/${innings.total_wickets} (${oversFromBalls(balls, ballsPerOver)})`;
}

/** Resolve team name from match — replaces 6× duplicated ternaries. */
export const teamName = (match: Match, teamId: string): string =>
  teamId === match.team1_id ? match.team1.name : match.team2.name;

/**
 * Format decimal overs (10.2) as "10.2" — canonical, replaces all formatOvers copies.
 * Safely normalizes floats, nulls, undefined, and handles overflow (e.g. 10.6 -> 11.0).
 */
export const formatDecimalOvers = (
  overs: number | null | undefined,
): string => {
  if (overs == null || isNaN(overs)) return "0.0";
  const safe = Math.max(0, overs);
  const full = Math.floor(safe);
  const decimalPart = Math.round((safe - full) * 10);
  if (decimalPart >= 6) {
    const extraOvers = Math.floor(decimalPart / 6);
    const remBalls = decimalPart % 6;
    return `${full + extraOvers}.${remBalls}`;
  }
  return `${full}.${decimalPart}`;
};

/** Format Fall of Wicket overs notation (e.g., 2.5 -> "2.5"). */
/**
 * The toss in one sentence, the same on every surface: "Rohan won the toss
 * and chose to bat" (a decision that is not "bowl" is batting).
 */
export function tossSentence(
  winnerName: string,
  decision: string | null | undefined,
): string {
  return `${winnerName} won the toss and chose to ${decision === "bowl" ? "bowl" : "bat"}`;
}

/**
 * The ball a wicket fell on, in ball notation, from the overs completed at
 * its fall (`overs_at_fall`): 5.2 stays "5.2", and 7.0, the 7th over's last
 * ball, is "6.6" ("6.8" with 8-ball overs), as the Balls tab and scorecards
 * write it. (A wicket off an extra before the next over's first legal ball
 * also reads 7.0; the stored entry cannot tell it apart.)
 */
export const formatFowOvers = (
  overs: number | null | undefined,
  ballsPerOver: number = 6,
): string => {
  const safe = Math.max(0, overs || 0);
  const whole = Math.floor(safe);
  const ball = Math.round((safe - whole) * 10);
  return ball === 0 && whole > 0 ? `${whole - 1}.${ballsPerOver}` : `${whole}.${ball}`;
};

export interface PlayerImpactScore {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  avatarUrl?: string | null;
  totalPoints: number;
  breakdown: {
    batting: number;
    bowling: number;
    fielding: number;
    winBonus: number;
  };
  stats: {
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    isOut: boolean;
    wickets: number;
    runsConceded: number;
    overs: number;
    catches: number;
    stumpings: number;
    runOuts: number;
  };
  summary: string;
}

/**
 * Calculates impact scores for all players in a match using standard cricket MVP analytics:
 * - Batting: Runs + boundary bonus + milestones (50/100) + strike rate impact + not out bonus
 * - Bowling: Wickets (25 pts each) + 3w/5w hauls + maidens + economy control
 * - Fielding: Catches (10 pts), Stumpings (15 pts), Run Outs (15 pts)
 * - Winning Impact: 15% bonus + 5 pts for players on the winning team
 */
/** A fielder's figures and points for their part in a dismissal. */
function creditFielder(
  p: {
    catches: number;
    stumpings: number;
    runOuts: number;
    fieldingPoints: number;
  },
  dismissalType: string | null | undefined,
): void {
  const credit = fieldingCreditOf(dismissalType);
  if (credit === "stumpings") {
    p.stumpings += 1;
    p.fieldingPoints += 15;
  } else if (credit === "run_outs") {
    p.runOuts += 1;
    p.fieldingPoints += 15;
  } else if (credit === "catches") {
    p.catches += 1;
    p.fieldingPoints += 10;
  }
}

export function rankPlayersByImpact(match: Match): PlayerImpactScore[] {
  const playerMap = new Map<
    string,
    {
      playerId: string;
      playerName: string;
      teamId: string;
      avatarUrl?: string | null;
      battingPoints: number;
      bowlingPoints: number;
      fieldingPoints: number;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      isOut: boolean;
      wickets: number;
      runsConceded: number;
      overs: number;
      maidens: number;
      catches: number;
      stumpings: number;
      runOuts: number;
    }
  >();

  const getOrCreate = (
    id: string,
    name: string,
    teamId: string,
    avatarUrl?: string | null,
  ) => {
    let entry = playerMap.get(id);
    if (!entry) {
      entry = {
        playerId: id,
        playerName: name,
        teamId,
        avatarUrl,
        battingPoints: 0,
        bowlingPoints: 0,
        fieldingPoints: 0,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: true,
        wickets: 0,
        runsConceded: 0,
        overs: 0,
        maidens: 0,
        catches: 0,
        stumpings: 0,
        runOuts: 0,
      };
      playerMap.set(id, entry);
    }
    return entry;
  };

  for (const inn of match.innings ?? []) {
    const battingTeamId = inn.team_id;
    const bowlingTeamId =
      battingTeamId === match.team1_id ? match.team2_id : match.team1_id;

    // 1. Batting
    for (const bp of inn.batting_performances ?? []) {
      if (!bp.user_id) continue;
      const name = bp.user?.full_name ?? "Player";
      const p = getOrCreate(
        bp.user_id,
        name,
        battingTeamId,
        bp.user?.avatar_url,
      );
      p.runs += bp.runs_scored ?? 0;
      p.balls += bp.balls_faced ?? 0;
      p.fours += bp.fours ?? 0;
      p.sixes += bp.sixes ?? 0;
      p.isOut = bp.is_out;

      let batPts = bp.runs_scored ?? 0;
      batPts += (bp.fours ?? 0) * 1 + (bp.sixes ?? 0) * 2;

      // Milestones
      if (bp.runs_scored >= 100) batPts += 30;
      else if (bp.runs_scored >= 50) batPts += 15;
      else if (bp.runs_scored >= 30) batPts += 5;

      // Strike Rate
      if (bp.balls_faced >= 10) {
        const sr = (bp.runs_scored / bp.balls_faced) * 100;
        if (sr >= 200) batPts += 12;
        else if (sr >= 150) batPts += 6;
        else if (sr < 80) batPts -= 6;
      }

      // Not out bonus if substantial score
      if (!bp.is_out && bp.runs_scored >= 20) {
        batPts += 5;
      }

      p.battingPoints += batPts;
    }

    // 2. Bowling
    for (const bowl of inn.bowling_performances ?? []) {
      if (!bowl.user_id) continue;
      const name = bowl.user?.full_name ?? "Player";
      const p = getOrCreate(
        bowl.user_id,
        name,
        bowlingTeamId,
        bowl.user?.avatar_url,
      );
      p.wickets += bowl.wickets_taken ?? 0;
      p.runsConceded += bowl.runs_conceded ?? 0;
      p.overs += bowl.overs_bowled ?? 0;
      p.maidens += bowl.maidens ?? 0;

      let bowlPts = (bowl.wickets_taken ?? 0) * 25;
      if (bowl.wickets_taken >= 5) bowlPts += 30;
      else if (bowl.wickets_taken >= 3) bowlPts += 15;

      bowlPts += (bowl.maidens ?? 0) * 12;

      if (bowlerBalls(bowl) >= 12) {
        // overs_bowled is cricket notation (3.5 = 3 ov + 5 balls = 23
        // balls), never a true decimal — divide by balls, not by notation.
        const econ = (bowl.runs_conceded ?? 0) / (bowlerBalls(bowl) / 6);
        if (econ < 5.0) bowlPts += 15;
        else if (econ < 6.5) bowlPts += 8;
        else if (econ > 10.0) bowlPts -= 8;
      }

      p.bowlingPoints += bowlPts;
    }

    // 3. Fielding (Fall of Wickets)
    for (const fow of inn.fall_of_wickets ?? []) {
      if (fow.fielder_id) {
        const name = fow.fielder?.full_name ?? "Fielder";
        const p = getOrCreate(
          fow.fielder_id,
          name,
          bowlingTeamId,
          fow.fielder?.avatar_url,
        );
        creditFielder(p, fow.dismissal_type);
      }
    }

    // 4. Fielding (Ball by Ball) if fall_of_wickets is empty
    if (!inn.fall_of_wickets || inn.fall_of_wickets.length === 0) {
      for (const ball of inn.ball_by_ball ?? []) {
        if (ball.is_wicket && ball.fielder_id) {
          const name = ball.fielder?.full_name ?? "Fielder";
          const p = getOrCreate(
            ball.fielder_id,
            name,
            bowlingTeamId,
            ball.fielder?.avatar_url,
          );
          creditFielder(p, ball.dismissal_type);
        }
      }
    }
  }

  const results: PlayerImpactScore[] = [];

  for (const p of playerMap.values()) {
    const hasParticipated =
      p.runs > 0 ||
      p.balls > 0 ||
      p.wickets > 0 ||
      p.overs > 0 ||
      p.catches > 0 ||
      p.stumpings > 0 ||
      p.runOuts > 0;

    if (!hasParticipated) continue;

    const basePoints = p.battingPoints + p.bowlingPoints + p.fieldingPoints;
    let winBonus = 0;
    if (
      match.winning_team_id &&
      match.winning_team_id === p.teamId &&
      basePoints > 0
    ) {
      winBonus = Math.round(basePoints * 0.15) + 5;
    }

    const totalPoints = basePoints + winBonus;
    const tName =
      p.teamId === match.team1_id ? match.team1.name : match.team2.name;

    // Generate concise summary
    const parts: string[] = [];
    if (p.runs > 0 || p.balls > 0) {
      parts.push(`${p.runs}${!p.isOut ? "*" : ""} (${p.balls}b)`);
    }
    if (p.wickets > 0 || p.overs > 0) {
      parts.push(
        `${p.wickets}/${p.runsConceded} (${formatDecimalOvers(p.overs)} ov)`,
      );
    }
    if (p.catches > 0) {
      parts.push(`${p.catches} ct`);
    }
    if (p.stumpings > 0) {
      parts.push(`${p.stumpings} st`);
    }
    if (p.runOuts > 0) {
      parts.push(`${p.runOuts} ro`);
    }

    const summary = parts.length > 0 ? parts.join(" & ") : "Played fixture";

    results.push({
      playerId: p.playerId,
      playerName: p.playerName,
      teamId: p.teamId,
      teamName: tName,
      avatarUrl: p.avatarUrl,
      totalPoints,
      breakdown: {
        batting: p.battingPoints,
        bowling: p.bowlingPoints,
        fielding: p.fieldingPoints,
        winBonus,
      },
      stats: {
        runs: p.runs,
        balls: p.balls,
        fours: p.fours,
        sixes: p.sixes,
        isOut: p.isOut,
        wickets: p.wickets,
        runsConceded: p.runsConceded,
        overs: p.overs,
        catches: p.catches,
        stumpings: p.stumpings,
        runOuts: p.runOuts,
      },
      summary,
    });
  }

  return results.sort((a, b) => b.totalPoints - a.totalPoints);
}

/**
 * Automatically determines the standout Player of the Match based on MVP impact points.
 */
export function calculatePlayerOfTheMatch(
  match: Match,
): PlayerImpactScore | null {
  const ranked = rankPlayersByImpact(match);
  return ranked[0] ?? null;
}

export type SuperstarRole = "WK" | "BAT" | "AR" | "BOWL";

export interface SuperstarPlayer extends PlayerImpactScore {
  rank: number; // 1 to 11
  isCaptain: boolean; // Rank 1
  isViceCaptain: boolean; // Rank 2
  role: SuperstarRole;
}

export interface SuperstarTeam {
  superstars: SuperstarPlayer[];
  captain: SuperstarPlayer | null;
  viceCaptain: SuperstarPlayer | null;
  team1Count: number;
  team2Count: number;
  totalPoints: number;
  byRole: {
    wk: SuperstarPlayer[];
    bat: SuperstarPlayer[];
    ar: SuperstarPlayer[];
    bowl: SuperstarPlayer[];
  };
}

/**
 * Classifies a player's primary match role based on their performance metrics.
 */
export function determinePlayerRole(p: PlayerImpactScore): SuperstarRole {
  // If player performed stumpings or had 2+ catches with no overs bowled, classify as WK
  if (p.stats.stumpings > 0) {
    return "WK";
  }

  // An all-rounder contributes significantly in both batting and bowling
  const hasBatting = p.stats.runs >= 15 || p.breakdown.batting >= 20;
  const hasBowling =
    p.stats.overs >= 1 || p.stats.wickets > 0 || p.breakdown.bowling >= 20;

  if (hasBatting && hasBowling) {
    return "AR";
  }

  // Primary bowler: more bowling points than batting points, and actually bowled
  if (p.breakdown.bowling > p.breakdown.batting && p.stats.overs > 0) {
    return "BOWL";
  }

  // Primary batter
  return "BAT";
}

/**
 * Calculates the Superstars Top 11 best players across both teams combined.
 * Selects the top 11 players by overall performance impact score, designating
 * Rank 1 as Captain (C) and Rank 2 as Vice-Captain (VC), categorizing their roles.
 */
export function calculateSuperstars(match: Match): SuperstarTeam {
  const ranked = rankPlayersByImpact(match);
  const top11 = ranked.slice(0, 11);

  // Classify roles
  const superstars: SuperstarPlayer[] = top11.map((p, index) => {
    const rank = index + 1;
    const role = determinePlayerRole(p);
    return {
      ...p,
      rank,
      isCaptain: rank === 1,
      isViceCaptain: rank === 2,
      role,
    };
  });

  // Ensure at least one WK is recognized if anyone has fielding dismissals behind stumps
  const hasWk = superstars.some((p) => p.role === "WK");
  if (!hasWk && superstars.length > 0) {
    const potentialKeeper = superstars.find(
      (p) =>
        (p.stats.catches > 0 || p.stats.stumpings > 0) && p.stats.overs === 0,
    );
    if (potentialKeeper) {
      potentialKeeper.role = "WK";
    }
  }

  const captain = superstars.find((p) => p.isCaptain) ?? null;
  const viceCaptain = superstars.find((p) => p.isViceCaptain) ?? null;

  const team1Count = superstars.filter(
    (p) => p.teamId === match.team1_id,
  ).length;
  const team2Count = superstars.filter(
    (p) => p.teamId === match.team2_id,
  ).length;
  const totalPoints = superstars.reduce((sum, p) => sum + p.totalPoints, 0);

  const byRole = {
    wk: superstars.filter((p) => p.role === "WK"),
    bat: superstars.filter((p) => p.role === "BAT"),
    ar: superstars.filter((p) => p.role === "AR"),
    bowl: superstars.filter((p) => p.role === "BOWL"),
  };

  return {
    superstars,
    captain,
    viceCaptain,
    team1Count,
    team2Count,
    totalPoints,
    byRole,
  };
}

const NOBODY_WON: Record<string, string> = {
  tie: "Tied",
  draw: "Drawn",
  no_result: "No result",
};

/** How a match ended that nobody won: "Tied", "Abandoned". Null where it was played to a win. */
export function endWithoutWinner(match: {
  status?: string | null;
  result_type?: string | null;
}): string | null {
  if (match.status !== "completed") return formatStatus(match.status);
  return NOBODY_WON[match.result_type ?? ""] ?? null;
}

export interface MatchResultContext {
  result_description?: string | null;
  status?: string | null;
  winning_team_id?: string | null;
  win_margin?: number | null;
  win_margin_type?: string | null;
  through?: PutThrough | null;
  team1_id?: string;
  team2_id?: string;
  team1?: { id?: string; name: string; short_name?: string | null } | null;
  team2?: { id?: string; name: string; short_name?: string | null } | null;
  innings?: Array<{
    team_id?: string;
    total_runs?: number | null;
    total_wickets?: number | null;
    is_completed?: boolean | null;
  }> | null;
}

/** Who goes on from a match that nobody won, as its organisers say: "Bay Crows go through". */
export function goingOn(match: MatchResultContext): string | null {
  const { team_ids: on = [], cup = false } = match.through ?? {};
  const over = match.status === "completed" || match.status === "abandoned";
  if (!over || match.winning_team_id) return null;
  if (on.length > 1) return "The cup is shared";
  const side = [match.team1, match.team2].find((t) => t && t.id === on[0]);
  return side ? `${side.name} ${cup ? "get the cup" : "go through"}` : null;
}

/**
 * Returns a human-friendly match result string ensuring the winning team name is explicitly present.
 * Solves the issue where legacy or engine results only stored "Won by 9 wickets" without the winning team.
 * The winner is called what they are called now: the text is from when the match ended.
 * Where nobody won, it goes on with who goes through: "Match tied. Bay Crows go through".
 */
export function formatMatchResult(match: MatchResultContext): string {
  const desc = match.result_description?.trim();
  const on = goingOn(match);
  if (on) {
    return `${(desc || formatStatus(match.status)).replace(/\.$/, "")}. ${on}`;
  }

  if (!desc) {
    if (match.status === "completed") return "Match completed";
    return "";
  }

  let winnerName: string | null = null;
  const t1Id = match.team1?.id ?? match.team1_id;
  const t2Id = match.team2?.id ?? match.team2_id;

  if (match.winning_team_id) {
    if (match.winning_team_id === t1Id) {
      winnerName = match.team1?.name ?? null;
    } else if (match.winning_team_id === t2Id) {
      winnerName = match.team2?.name ?? null;
    }
  }

  // It names them already: a name may itself hold ": " or "won by 5".
  if (winnerName && [`${winnerName} won by `, `Match awarded to ${winnerName}: `].some((start) => desc.startsWith(start))) return desc;

  // Desc includes the name the winner had then, or is a tie/abandoned
  if (!/^won by\s+/i.test(desc)) {
    const now = winnerName;
    if (!now) return desc;
    return desc.replace(
      /^(Match awarded to ).+?(?=: )|^.+?(?= won by (?:an innings|\d))/,
      (_, awarded = "") => `${awarded}${now}`,
    );
  }

  // Desc is "Won by ..." without a team name!
  // If winner wasn't resolved by winning_team_id, deduce from innings
  if (!winnerName && match.innings && match.innings.length >= 2) {
    const inn1 = match.innings.find((i) => i.team_id === t1Id) ?? match.innings[0];
    const inn2 = match.innings.find((i) => i.team_id === t2Id) ?? match.innings[1];
    const r1 = inn1?.total_runs ?? 0;
    const r2 = inn2?.total_runs ?? 0;
    if (r2 > r1) {
      winnerName = inn2?.team_id === t1Id ? match.team1?.name ?? null : match.team2?.name ?? null;
    } else if (r1 > r2) {
      winnerName = inn1?.team_id === t1Id ? match.team1?.name ?? null : match.team2?.name ?? null;
    }
  }

  if (winnerName) {
    const suffix = desc.charAt(0).toLowerCase() + desc.slice(1);
    return `${winnerName} ${suffix}`;
  }

  return desc;
}



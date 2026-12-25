/**
 * What the graphics say of a match, without how any look draws it: phases,
 * sides and their codes, labels, which innings a break shows, who a slot is
 * and what can be shown at all. Pure, for every look, the control room and
 * the phone's remote.
 */

import { formatHowOut } from "~/lib/cricket";
import { playingXi, tossWinnerName, overTokens } from "~/lib/overlay/card-data";
import type { Innings, Match } from "~/lib/match-types";
import {
  ballsText,
  economyText,
  oversText,
  strapText,
  strikeRateText,
  type StrapText,
} from "~/lib/overlay/strap-text";
import { ownWords } from "~/lib/share-match";
import { surnameOf } from "~/lib/surname";
import { winPredictorFromLive, type WinEstimate } from "~/lib/win-predictor";
import type { LiveMatchState } from "../../types";

export {
  ballsText,
  economyText,
  oversText,
  overTokens,
  playingXi,
  strapText,
  strikeRateText,
  tossWinnerName,
  type StrapText,
};

/** Legal deliveries per over (live_state does not carry it; the match does). */
export const ballsPerOverOf = (match: Match | null | undefined) =>
  match?.balls_per_over && match.balls_per_over > 0 ? match.balls_per_over : 6;

/** "18.4 overs", "20 overs", "1 over". */
export function oversWords(balls: number | null | undefined, ballsPerOver = 6): string {
  const overs = oversText(balls, ballsPerOver).replace(/\.0$/, "");
  return `${overs} ${overs === "1" ? "over" : "overs"}`;
}

/** A team's short code: its own, else the first three letters. */
export function teamCode(
  short: string | null | undefined,
  name: string | null | undefined,
): string {
  if (short) return short;
  return (name ?? "").slice(0, 3).toUpperCase();
}

/** Which side (1 / 2) the batting team is, by name; null when unknown. */
export function battingSide(state: LiveMatchState): 1 | 2 | null {
  const bat = state.batting_team_name;
  if (!bat) return null;
  if (bat === state.team1_name) return 1;
  if (bat === state.team2_name) return 2;
  return null;
}

/** "Semi-final 1", "Sunday tennis ball": what the match's title says beside the two names and the tournament's. */
export function roundOf({ title, team1_name, team2_name, tournament_name }: Pick<LiveMatchState, "title" | "team1_name" | "team2_name" | "tournament_name">): string | null {
  const own = ownWords({ title: title ?? "", team1: { name: team1_name ?? "" }, team2: { name: team2_name ?? "" } });
  return own.replace(tournament_name ?? "", "").replace(/^[\s·:,–-]+/, "").trim() || null;
}

/** "Metro T20 League · Semi-final 1". */
export const eventOf = (state: LiveMatchState): string | null => [state.tournament_name?.trim(), roundOf(state)].filter(Boolean).join(" · ") || null;

/** "Tournament · label" for a card's eyebrow. */
export function eyebrowOf(state: LiveMatchState, label: string): string {
  const source = state.tournament_name ?? state.title;
  return source ? `${source} · ${label}` : label;
}

/** Where the match is, as far as the score bug is concerned. */
export type OverlayPhase = "pre" | "live" | "break" | "done";

const FINISHED = new Set(["completed", "abandoned", "cancelled"]);

export function overlayPhaseOf(state: LiveMatchState): OverlayPhase {
  if (FINISHED.has(state.status ?? "")) return "done";
  if (state.innings_number === null || state.innings_number === undefined) {
    return "pre";
  }
  if (state.status !== "live" && state.status !== "innings_break") {
    return "pre";
  }
  // The next innings exists from the moment the last one closed, before
  // anyone is at the crease.
  const nobodyIn =
    !state.striker_name &&
    !state.non_striker_name &&
    !state.current_bowler_name;
  if (
    state.status === "innings_break" ||
    ((state.innings_number ?? 1) >= 2 && !state.total_balls && nobodyIn)
  ) {
    return "break";
  }
  return "live";
}

/**
 * "1st innings", "2nd innings" (each side's own in a Test: its third and
 * fourth innings are the 2nd), "Super over" after a limited-overs match.
 */
export function inningsLabel(
  inningsNumber: number | null | undefined,
  state?: Pick<LiveMatchState, "innings_per_side"> | null,
): string {
  const n = inningsNumber ?? 1;
  if (state?.innings_per_side === 2) return n <= 2 ? "1st innings" : "2nd innings";
  if (n >= 3) return "Super over";
  return n === 2 ? "2nd innings" : "1st innings";
}

/** The same on a card, which tells a second super over from the first: "Super over 2". */
export function cardInningsLabel(
  n: number,
  state?: Pick<LiveMatchState, "innings_per_side"> | null,
): string {
  const which = Math.ceil((n - 2) / 2);
  return state?.innings_per_side !== 2 && which > 1 ? `Super over ${which}` : inningsLabel(n, state);
}

export interface Side {
  name: string | null;
  short: string | null;
  logo: string | null;
}

/** The batting side and the other one (named even after the match). */
export function sidesOf(state: LiveMatchState): {
  batting: Side;
  bowling: Side;
} {
  const team1: Side = {
    name: state.team1_name,
    short: state.team1_short_name,
    logo: state.team1_logo_url ?? null,
  };
  const team2: Side = {
    name: state.team2_name,
    short: state.team2_short_name,
    logo: state.team2_logo_url ?? null,
  };
  const battingName = state.batting_team_name;
  const battingIsTeam2 =
    !!battingName &&
    battingName === state.team2_name &&
    battingName !== state.team1_name;
  const batting: Side = battingName
    ? {
        name: battingName,
        short: state.batting_team_short_name,
        logo: battingIsTeam2 ? team2.logo : team1.logo,
      }
    : team1;
  const other = battingIsTeam2 ? team1 : team2;
  const bowling: Side = state.bowling_team_name
    ? {
        ...other,
        name: state.bowling_team_name,
        short: state.bowling_team_short_name,
      }
    : other;
  return { batting, bowling };
}

/**
 * Overs the innings may last, shown after the score: a DLS revision's
 * while it is the current innings, 1 in a super over.
 */
export function oversLimitOf(state: LiveMatchState): number | null {
  // A Test's third and fourth innings are not super overs; it has no
  // limit unless it set one.
  if (state.innings_per_side === 2) return state.overs_per_innings ?? null;
  if ((state.innings_number ?? 1) >= 3) return 1;
  return state.dls_overs ?? state.overs_per_innings ?? null;
}

/** "Riverside won the toss and chose to bat", when both are known. */
export function tossLineOf(
  state: LiveMatchState,
  match: Match | null | undefined,
): string | null {
  if (!state.toss_winner_team_id || !state.toss_decision) return null;
  const winner =
    state.toss_winner_team_id === match?.team1_id
      ? state.team1_name
      : state.toss_winner_team_id === match?.team2_id
        ? state.team2_name
        : null;
  if (!winner) return null;
  return `${winner} won the toss and chose to ${
    state.toss_decision === "bowl" ? "bowl" : "bat"
  }`;
}

/** The name of the side batting in `innings` (team 1 / team 2 by id). */
export function inningsTeamName(
  state: LiveMatchState,
  innings: Innings,
  team1Id: string | null | undefined,
): string {
  if (team1Id && innings.team_id === team1Id) return state.team1_name ?? "";
  if (team1Id) return state.team2_name ?? "";
  // No ids: the innings in play is the batting side's.
  return innings.innings_number === state.innings_number
    ? (state.batting_team_name ?? "")
    : (state.bowling_team_name ?? "");
}

export function scoreOf(innings: Innings): string {
  return `${innings.total_runs ?? 0}/${innings.total_wickets ?? 0}`;
}

/**
 * What an innings break shows: the innings just completed (the current one
 * once it is over, else the one before it, as the next innings exists from
 * the moment the last one closed; the first when that one is not listed),
 * and the target the chase has: the live row's, a DLS revision or a super
 * over's included, else the first innings plus one.
 */
export function inningsBreakOf(
  state: LiveMatchState,
  innings: Innings[],
): { innings: Innings; target: number | null } | null {
  const current = state.innings_number ?? 1;
  const n = state.innings_completed ? current : current - 1;
  const done =
    innings.find((i) => i.innings_number === n) ??
    innings.find((i) => i.innings_number === 1);
  if (!done) return null;
  // A Test has none before its last innings.
  const chase = done.innings_number === 1 && state.innings_per_side !== 2;
  const target = state.target_runs ?? (chase ? (done.total_runs ?? 0) + 1 : null);
  return { innings: done, target };
}

/**
 * The innings a summary card lists: the first two, or on a break card the
 * one just completed, with the chase's target (`inningsBreakOf`).
 */
export function summaryInningsOf(
  state: LiveMatchState,
  innings: Innings[],
  breakCard: boolean | undefined,
): { shown: Innings[]; target: number | null } {
  if (!breakCard) {
    const shown = innings
      .filter((i) => i.innings_number <= 2)
      .sort((a, b) => a.innings_number - b.innings_number);
    return { shown, target: null };
  }
  const brk = inningsBreakOf(state, innings);
  return { shown: brk ? [brk.innings] : [], target: brk?.target ?? null };
}

/** "lb 2, w 5": what the extras are made of; "" without any. */
export const extrasParts = (innings: Innings): string =>
  (
    [
      ["b", innings.extras_byes],
      ["lb", innings.extras_leg_byes],
      ["w", innings.extras_wides],
      ["nb", innings.extras_no_balls],
      ["pen", innings.extras_penalties],
      ["bonus", innings.extras_bonuses],
    ] as const
  )
    .flatMap(([what, runs]) => (runs ? [`${what} ${runs}`] : []))
    .join(", ");

export type PlayerSlot = "striker" | "non_striker" | "bowler" | "last_out";

/** Who a slot is right now: id, name and whether they bowl. */
export function playerInSlot(
  state: LiveMatchState,
  slot: PlayerSlot,
): { id: string | null; name: string | null; bowler: boolean } {
  switch (slot) {
    case "striker":
      return { id: state.striker_id ?? null, name: state.striker_name, bowler: false };
    case "non_striker":
      return {
        id: state.non_striker_id ?? null,
        name: state.non_striker_name,
        bowler: false,
      };
    case "bowler":
      return {
        id: state.bowler_id ?? null,
        name: state.current_bowler_name,
        bowler: true,
      };
    case "last_out":
      return {
        id: state.last_wicket?.player_id ?? null,
        name: state.last_wicket?.name ?? null,
        bowler: false,
      };
  }
}

export interface LastOut {
  id: string;
  name: string;
  runs: number;
  balls: number;
  /** "121.4"; null before a ball. */
  strikeRate: string | null;
  /** "c Moss b Khan", "run out (Shah)", "lbw b Khan". */
  how: string;
  /** The score when they were out: "88/4". */
  score: string;
  /** "11.2". */
  overs: string;
}

/** Who was out last, and how; null before the first wicket. */
export function lastOutOf(state: LiveMatchState): LastOut | null {
  const w = state.last_wicket;
  if (!w?.name) return null;
  // The row names a fielder only with the ball itself.
  const fielder =
    state.last_ball_is_wicket && state.last_ball_dismissed_player === w.name
      ? state.last_ball_fielder
      : null;
  return {
    id: w.player_id,
    name: w.name,
    runs: w.runs,
    balls: w.balls,
    strikeRate: strikeRateText(w.runs, w.balls),
    how: formatHowOut(
      true,
      w.dismissal_type,
      surnameOf(w.bowler_name),
      surnameOf(fielder),
      !!fielder && fielder === w.bowler_name,
    ),
    score: `${w.score}/${w.wicket_number}`,
    overs: String(w.overs),
  };
}

/** One figure of a player: "SR", 142.5. */
export interface Stat {
  label: string;
  value: string | number;
}

/** This innings' figures from the live row (no reads). */
export function inningsStats(
  state: LiveMatchState,
  slot: PlayerSlot,
  ballsPerOver = 6,
): {
  headline: string;
  stats: Stat[];
} | null {
  if (slot === "bowler") {
    if (!state.current_bowler_name) return null;
    return {
      headline: `${state.bowler_wickets ?? 0}-${state.bowler_runs ?? 0}`,
      stats: [
        { label: "Overs", value: oversText(state.bowler_balls, ballsPerOver) },
        { label: "Maidens", value: state.bowler_maidens ?? 0 },
        {
          label: "Econ",
          value:
            economyText(state.bowler_runs, state.bowler_balls, ballsPerOver) ??
            "–",
        },
      ],
    };
  }
  if (slot === "last_out") {
    const w = state.last_wicket;
    if (!w?.name) return null;
    return {
      headline: `${w.runs} (${w.balls})`,
      stats: [
        { label: "SR", value: strikeRateText(w.runs, w.balls) ?? "–" },
        { label: "At", value: `${w.score}/${w.wicket_number}` },
      ],
    };
  }
  const striker = slot === "striker";
  const name = striker ? state.striker_name : state.non_striker_name;
  if (!name) return null;
  const runs = striker ? state.striker_runs : state.non_striker_runs;
  const balls = striker ? state.striker_balls : state.non_striker_balls;
  const fours = striker ? state.striker_fours : state.non_striker_fours;
  const sixes = striker ? state.striker_sixes : state.non_striker_sixes;
  const stats: Stat[] = [];
  if (fours !== null && fours !== undefined) stats.push({ label: "4s", value: fours });
  if (sixes !== null && sixes !== undefined) stats.push({ label: "6s", value: sixes });
  stats.push({ label: "SR", value: strikeRateText(runs, balls) ?? "–" });
  return { headline: `${runs ?? 0} (${balls ?? 0})`, stats };
}

export type ChartKind = "manhattan" | "worm" | "run_rate";

/** Whether a chart has anything to draw: an over bowled in this match. */
export function chartAvailable(
  _kind: ChartKind,
  state: LiveMatchState,
): boolean {
  return (state.innings_number ?? 0) > 1 || (state.total_balls ?? 0) >= 6;
}

/** The estimate for this row, or null (no innings in play, super over). */
export function winEstimateOf(
  state: LiveMatchState,
  ballsPerOver = 6,
): WinEstimate | null {
  return winPredictorFromLive(state, { ballsPerOver });
}

export function winPredictorAvailable(state: LiveMatchState): boolean {
  return winEstimateOf(state) !== null;
}

/** Whether the wagon wheel has a batter to draw (shots load when shown). */
export function wagonWheelAvailable(state: LiveMatchState): boolean {
  return !!state.striker_id && (state.striker_runs ?? 0) > 0;
}

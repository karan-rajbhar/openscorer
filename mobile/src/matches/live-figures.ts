import { creaseOrder } from "~/lib/crease-order";
import { ballsRemaining, bowlerEconomy, formatBowlerOvers, formatHowOut, inningsBalls, isCaughtAndBowled, requiredRunRate, runRate, strikeRate, teamName } from "~/lib/cricket";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import type { BallEvent, Innings, Match } from "~/lib/match-types";
import { isTwoInningsMatch, leadOf } from "~/lib/multi-innings";
import { initialAndSurname } from "~/lib/surname";
import { winPredictor } from "~/lib/win-predictor";
import { feedOf } from "./ball-feed";
import { personOf } from "./best";
import { bpoOf, inningsInPlayOf, oversOf } from "./match-words";

export interface LiveBatter { id: string; name: string; facing: boolean; runs: number; balls: number; more: string; spoken: string }
export interface LiveBowler { id: string; name: string; figures: string; more: string; spoken: string }

/** An innings in play, as somebody following it wants to know it. */
export interface LiveFigures {
  batters: LiveBatter[];
  bowler: LiveBowler | null;
  /** The over being bowled; until its first ball, the one before it. */
  over: { title: string; sum: string; labels: string[] } | null;
  /** How fast it goes, and what it takes. */
  rates: [label: string, value: string][];
  /** Who wins a chase, always as an estimate. The side batting first. */
  chance: { sides: { name: string; percent: number }[]; spoken: string } | null;
  lastWicket: { id: string; name: string; how: string; score: string; spoken: string } | null;
}

/** Nothing bowled yet: what is coming. */
export interface Waiting { title: string; line: string; note: string | null }

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The runs a side is ahead by in a Test, or behind (less than nothing); null where that says nothing. */
function leadIn(match: Match, inn: Innings): number | null {
  if (!isTwoInningsMatch(match) || inn.target_runs || inn.innings_number < 2) return null;
  return leadOf(match.innings ?? [], inn.team_id, inn.innings_number);
}

/** Before the first ball of an innings, and at the break; null once it is being played. */
export function waitingFor(match: Match): Waiting | null {
  const inn = inningsInPlayOf(match);
  if (!inn) return { title: "About to start", line: "Waiting for the first ball", note: null };
  if (inn.is_completed || inningsBalls(inn, bpoOf(match)) > 0 || inn.total_runs > 0 || inn.batting_performances?.length || inn.bowling_performances?.length) return null;
  const name = teamName(match, inn.team_id);
  const extra = isSuperOverInnings(match, inn.innings_number);
  if (inn.innings_number === 1) return { title: "About to start", line: `${name} bat first`, note: null };
  const title = extra ? "Super over" : "Innings break";
  if (inn.target_runs) {
    const overs = oversOf(match, inn);
    const rate = requiredRunRate(inn.target_runs, overs * bpoOf(match), bpoOf(match));
    return { title, line: `${name} need ${inn.target_runs} to win`, note: overs ? `in ${count(overs, "over")}${extra ? "" : `, ${rate} an over`}` : null };
  }
  const lead = leadIn(match, inn);
  return {
    title,
    line: extra ? `${name} bat first` : `${name} bat next${inn.follow_on ? ", following on" : ""}`,
    note: lead ? `${count(Math.abs(lead), "run")} ${lead > 0 ? "ahead" : "behind"}` : null,
  };
}

function ratesOf(match: Match, inn: Innings): LiveFigures["rates"] {
  const bpo = bpoOf(match);
  const balls = inningsBalls(inn, bpo);
  if (balls === 0) return [];
  const overs = oversOf(match, inn);
  const left = overs ? ballsRemaining(overs, balls, bpo) : 0;
  const rate: [string, string] = ["Run rate", runRate(inn.total_runs, balls, bpo)];
  const stand = inn.partnerships?.find((p) => p.is_current);
  const together: LiveFigures["rates"] = stand ? [["Partnership", `${stand.runs ?? 0} off ${stand.balls ?? 0}`]] : [];
  if (inn.target_runs) {
    const need = Math.max(0, inn.target_runs - inn.total_runs);
    return [overs ? ["Required", requiredRunRate(need, left, bpo)] : ["To win", `${need}`], rate, ["Target", `${inn.target_runs}`], ...together];
  }
  const lead = leadIn(match, inn);
  if (lead !== null) return [lead === 0 ? ["Scores", "Level"] : [lead > 0 ? "Lead" : "Trail", `${Math.abs(lead)}`], rate, ...together];
  const guess = estimateOf(match, inn);
  return [rate, ...(guess?.kind === "projection" ? [["Estimated total", guess.low === guess.high ? `${guess.low}` : `${guess.low} to ${guess.high}`] as [string, string]] : []), ...together];
}

const estimateOf = (match: Match, inn: Innings) =>
  isTwoInningsMatch(match) ? null : winPredictor({
    inningsNumber: inn.innings_number, oversPerInnings: oversOf(match, inn), ballsPerOver: bpoOf(match), wicketsPerInnings: match.wickets_per_innings ?? undefined,
    runs: inn.total_runs, wickets: inn.total_wickets, balls: inningsBalls(inn, bpoOf(match)), target: inn.target_runs,
  });

function chanceOf(match: Match, inn: Innings): LiveFigures["chance"] {
  const guess = estimateOf(match, inn);
  if (guess?.kind !== "chase") return null;
  const [batting, bowling] = inn.team_id === match.team1_id ? [match.team1, match.team2] : [match.team2, match.team1];
  return {
    sides: [
      { name: batting.short_name?.trim() || batting.name, percent: guess.battingPct },
      { name: bowling.short_name?.trim() || bowling.name, percent: guess.bowlingPct },
    ],
    spoken: `Estimate: ${batting.name} ${guess.battingPct} percent to win`,
  };
}

function battersOf(match: Match, inn: Innings): LiveBatter[] {
  const crease = (inn.batting_performances ?? []).filter((b) => b.is_current_batsman && !b.is_out);
  const order = creaseOrder(inn, crease.find((b) => b.is_striker)?.user_id, crease.find((b) => !b.is_striker)?.user_id);
  return order.flatMap((id) => crease.find((b) => b.user_id === id) ?? []).map((b) => {
    const { name } = personOf(match, b.user_id, b.user);
    const rate = b.balls_faced > 0 ? strikeRate(b.runs_scored, b.balls_faced) : null;
    const facing = Boolean(b.is_striker);
    return {
      id: b.user_id, name, facing, runs: b.runs_scored, balls: b.balls_faced,
      more: [`4s ${b.fours}`, `6s ${b.sixes}`, rate && `SR ${rate}`].filter(Boolean).join(" · "),
      spoken: [name, facing && "on strike", `${b.runs_scored} off ${b.balls_faced}`, count(b.fours, "four"), count(b.sixes, "six", "sixes"), rate && `strike rate ${rate}`].filter(Boolean).join(", "),
    };
  });
}

/** Who bowls; between two overs, who bowled the last ball. */
function bowlerOf(match: Match, inn: Innings, log: BallEvent[]): LiveBowler | null {
  const last = log.filter((b) => b.innings_id === inn.id && b.bowler_id).at(-1)?.bowler_id;
  const b = inn.bowling_performances?.find((p) => p.is_current_bowler) ?? inn.bowling_performances?.find((p) => p.user_id === last);
  if (!b) return null;
  const bpo = bpoOf(match);
  const { name } = personOf(match, b.user_id, b.user);
  const overs = formatBowlerOvers(b, bpo);
  const more = [`${overs} overs`, overs !== "0.0" && `economy ${bowlerEconomy(b, bpo)}`, b.maidens > 0 && count(b.maidens, "maiden")].filter(Boolean);
  return { id: b.user_id, name, figures: `${b.wickets_taken}/${b.runs_conceded}`, more: more.join(" · "), spoken: [`${name} bowling`, `${b.wickets_taken} for ${b.runs_conceded}`, ...more].join(", ") };
}

function lastWicketOf(match: Match, inn: Innings): LiveFigures["lastWicket"] {
  const fell = [...(inn.fall_of_wickets ?? [])].sort((a, b) => a.wicket_number - b.wicket_number).at(-1);
  if (!fell) return null;
  const card = inn.batting_performances?.find((b) => b.user_id === fell.batsman_out_id);
  const { name } = personOf(match, fell.batsman_out_id, fell.batsman ?? card?.user);
  const how = formatHowOut(true, fell.dismissal_type, initialAndSurname(fell.bowler?.full_name), initialAndSurname(fell.fielder?.full_name), isCaughtAndBowled(fell.dismissal_type, fell.fielder_id, fell.bowler_id));
  const score = `${fell.runs_at_fall}/${fell.wicket_number}`;
  return {
    id: fell.batsman_out_id,
    name: card ? `${name} ${card.runs_scored} (${card.balls_faced})` : name,
    how, score,
    spoken: ["Last wicket", name, card && `${card.runs_scored} off ${card.balls_faced}`, how, `at ${score.replace("/", " for ")}`].filter(Boolean).join(", "),
  };
}

function overOf(match: Match, inn: Innings, log: BallEvent[]): LiveFigures["over"] {
  const [last] = feedOf(match, inn, log);
  if (!last) return null;
  const done = Math.floor(inningsBalls(inn, bpoOf(match)) / bpoOf(match));
  return { title: last.over > done ? "This over" : `Over ${last.over}`, sum: last.sum, labels: last.balls.map((b) => b.label).reverse() };
}

/** Null when no innings is being played. */
export function liveFiguresOf(match: Match, log: BallEvent[] = []): LiveFigures | null {
  const inn = inningsInPlayOf(match);
  if (!inn || inn.is_completed) return null;
  return {
    batters: battersOf(match, inn),
    bowler: bowlerOf(match, inn, log),
    over: overOf(match, inn, log),
    rates: ratesOf(match, inn),
    chance: chanceOf(match, inn),
    lastWicket: lastWicketOf(match, inn),
  };
}

import { wicketsOfInnings } from "~/app/matches/[id]/score/innings-notice";
import { feedOf, type FeedOver } from "~/lib/ball-feed";
import { creaseOrder } from "~/lib/crease-order";
import { ballsRemaining, bowlerEconomy, formatBowlerOvers, formatHowOut, inningsBalls, isCaughtAndBowled, isWicketFall, requiredRunRate, runRate, strikeRate, teamName } from "~/lib/cricket";
import { isLegalDelivery } from "~/lib/firebase/scoring/recompute";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { bySeq } from "~/lib/firebase/scorecard";
import type { InningsBest } from "~/lib/innings-best";
import { inningsBalls as ballsOf } from "~/lib/match-charts";
import { countsForInnings } from "~/lib/match-report";
import type { BallEvent, Innings, Match } from "~/lib/match-types";
import { isTwoInningsMatch, leadOf } from "~/lib/multi-innings";
import { initialAndSurname } from "~/lib/surname";
import { winPredictor } from "~/lib/win-predictor";
import type { BatterRow, BowlerRow } from "./innings-card";
import { bpoOf, inningsInPlayOf, oversOf, nameOf } from "./match-words";

/** An over in one line: its number, its balls, its runs. */
export interface LiveOver { over: number; runs: number; labels: string[]; spoken: string }

/** A line with its name on the left and the figure on the right; `id`: whose it is. */
export interface LiveFact { label: string; value: string; under?: string; id?: string; spoken: string }

/** An innings in play, as somebody following it wants to know it. */
export interface LiveFigures {
  /** The two at the crease, each in their own row. */
  batters: BatterRow[];
  /** Who bowls, then who does from the other end. */
  bowlers: BowlerRow[];
  /** The over being bowled; until its first ball, the one before it. */
  over: { title: string; sum: string; labels: string[] } | null;
  /** The two overs before that. */
  before: LiveOver[];
  /** How fast it goes, and what it takes. */
  rates: [label: string, value: string][];
  /** Who wins a chase, always as an estimate. The side batting first. */
  chance: { sides: { name: string; percent: number }[]; spoken: string } | null;
  /** The two together, the last five overs, the last wicket. */
  facts: LiveFact[];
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
  if (inn.target_runs) {
    const need = Math.max(0, inn.target_runs - inn.total_runs);
    return [overs ? ["Required", requiredRunRate(need, left, bpo)] : ["To win", `${need}`], rate, ["Target", `${inn.target_runs}`]];
  }
  const lead = leadIn(match, inn);
  if (lead !== null) return [lead === 0 ? ["Scores", "Level"] : [lead > 0 ? "Lead" : "Trail", `${Math.abs(lead)}`], rate];
  const guess = estimateOf(match, inn);
  return [rate, ...(guess?.kind === "projection" ? [["Estimated total", guess.low === guess.high ? `${guess.low}` : `${guess.low} to ${guess.high}`] as [string, string]] : [])];
}

const estimateOf = (match: Match, inn: Innings) =>
  isTwoInningsMatch(match) ? null : winPredictor({
    inningsNumber: inn.innings_number, oversPerInnings: oversOf(match, inn), ballsPerOver: bpoOf(match), wicketsPerInnings: inn.total_wickets + wicketsOfInnings(match, inn).inHand,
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

function battersOf(match: Match, inn: Innings): BatterRow[] {
  const crease = (inn.batting_performances ?? []).filter((b) => b.is_current_batsman && !b.is_out);
  const order = creaseOrder(inn, crease.find((b) => b.is_striker)?.user_id, crease.find((b) => !b.is_striker)?.user_id);
  return order.flatMap((id) => crease.find((b) => b.user_id === id) ?? []).map((b) => ({
    userId: b.user_id, name: nameOf(match, b.user_id, b.user), facing: Boolean(b.is_striker),
    runs: b.runs_scored, balls: b.balls_faced, fours: b.fours, sixes: b.sixes, strikeRate: strikeRate(b.runs_scored, b.balls_faced),
  }));
}

/** Who bowls (between two overs, who bowled the last ball), and the last other one of this innings. */
function bowlersOf(match: Match, inn: Innings, balls: BallEvent[]): BowlerRow[] {
  const bpo = bpoOf(match);
  const rows = inn.bowling_performances ?? [];
  const turns = balls.flatMap((b) => b.bowler_id ?? []);
  const now = rows.find((p) => p.is_current_bowler)?.user_id ?? turns.at(-1);
  const other = turns.filter((id) => id !== now).at(-1);
  return [now, other].flatMap((id) => rows.find((p) => p.user_id === id) ?? []).map((b) => ({
    userId: b.user_id, name: nameOf(match, b.user_id, b.user), bowling: b.user_id === now,
    overs: formatBowlerOvers(b, bpo), maidens: b.maidens ?? 0, runs: b.runs_conceded, wickets: b.wickets_taken, economy: bowlerEconomy(b, bpo),
  }));
}

/** What the two at the crease made together. */
function togetherOf(match: Match, inn: Innings): LiveFact | null {
  const stand = inn.partnerships?.find((p) => p.is_current);
  if (!stand?.balls) return null;
  const value = `${stand.runs} off ${stand.balls}, ${runRate(stand.runs, stand.balls, bpoOf(match))} an over`;
  return { label: "Partnership", value, spoken: `Partnership, ${value}` };
}

/** What the last five overs brought, once there were more than five. `whole`: no ball is missing in the log. */
function lastFiveOf(match: Match, inn: Innings, balls: BallEvent[], whole: boolean): LiveFact | null {
  const bpo = bpoOf(match);
  const place = (b: BallEvent) => b.over_number * bpo + b.ball_number;
  const last = balls.filter(isLegalDelivery).at(-1);
  const from = last ? place(last) - 5 * bpo : 0;
  if (from <= 0 || !whole) return null;
  const five = balls.filter((b) => place(b) > from && countsForInnings(b, inn));
  const runs = five.reduce((n, b) => n + b.runs_scored + (b.extras || 0), 0);
  const wickets = five.filter(isWicketFall).length;
  const rate = `${runRate(runs, 5 * bpo, bpo)} an over`;
  return { label: "Last five overs", value: `${runs}/${wickets}, ${rate}`, spoken: `Last five overs, ${runs} for ${wickets}, ${rate}` };
}

function lastWicketOf(match: Match, inn: Innings): LiveFact | null {
  const fell = [...(inn.fall_of_wickets ?? [])].sort((a, b) => a.wicket_number - b.wicket_number).at(-1);
  if (!fell) return null;
  const card = inn.batting_performances?.find((b) => b.user_id === fell.batsman_out_id);
  const name = nameOf(match, fell.batsman_out_id, fell.batsman ?? card?.user);
  const how = formatHowOut(true, fell.dismissal_type, initialAndSurname(fell.bowler?.full_name), initialAndSurname(fell.fielder?.full_name), isCaughtAndBowled(fell.dismissal_type, fell.fielder_id, fell.bowler_id));
  return {
    label: "Last wicket",
    id: fell.batsman_out_id,
    value: `${fell.runs_at_fall}/${fell.wicket_number}`,
    under: `${name}${card ? ` ${card.runs_scored} (${card.balls_faced})` : ""}, ${how}`,
    spoken: ["Last wicket", name, card && `${card.runs_scored} off ${card.balls_faced}`, how, `at ${fell.runs_at_fall} for ${fell.wicket_number}`].filter(Boolean).join(", "),
  };
}

/** The balls of an over as they came. */
const labelsOf = (over: FeedOver) => over.balls.map((b) => b.label).reverse();

function overOf(match: Match, inn: Innings, last: FeedOver | undefined): LiveFigures["over"] {
  if (!last) return null;
  const done = Math.floor(inningsBalls(inn, bpoOf(match)) / bpoOf(match));
  return { title: last.over > done ? "This over" : `Over ${last.over}`, sum: last.sum, labels: labelsOf(last) };
}

/** Null when no innings is being played. */
export function liveFiguresOf(match: Match, log: BallEvent[] = []): LiveFigures | null {
  const inn = inningsInPlayOf(match);
  if (!inn || inn.is_completed) return null;
  const balls = [...ballsOf(inn, log)].sort(bySeq);
  const [last, ...earlier] = feedOf(match, inn, log);
  return {
    batters: battersOf(match, inn),
    bowlers: bowlersOf(match, inn, balls),
    over: overOf(match, inn, last),
    before: earlier.slice(0, 2).map((o) => ({ over: o.over, runs: o.runs, labels: labelsOf(o), spoken: `Over ${o.over}, ${o.sum}: ${labelsOf(o).join(", ")}` })),
    rates: ratesOf(match, inn),
    chance: chanceOf(match, inn),
    facts: [togetherOf(match, inn), lastFiveOf(match, inn, balls, Boolean(last?.score)), lastWicketOf(match, inn)].filter((f) => f !== null),
  };
}

/** The best of the innings in play who are out or wait their turn: the others stand in the tables above. Null when that is nobody. */
export function earlierOf(best: InningsBest | undefined, now: LiveFigures): Pick<InningsBest, "batters" | "bowlers"> | null {
  const told = new Set([...now.batters, ...now.bowlers].map((p) => p.userId));
  const [batters, bowlers] = [best?.batters ?? [], best?.bowlers ?? []];
  const rest = { batters: batters.filter((b) => !told.has(b.userId)), bowlers: bowlers.filter((b) => !told.has(b.userId)) };
  return rest.batters.length + rest.bowlers.length > 0 ? rest : null;
}

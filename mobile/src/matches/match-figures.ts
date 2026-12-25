import { storiesOf, type OverStories } from "~/lib/ball-feed";
import { inningsBalls as ballsOf, isWicketFall, runRate, teamName } from "~/lib/cricket";
import { bestOver, boundaryPct, buildOverTable, extrasSplit, inningsBalls, lastNOvers, phaseSplits, type OverPoint, type PhaseSplit } from "~/lib/match-charts";
import type { BallEvent, Innings, Match } from "~/lib/match-types";
import { bpoOf, oversOf } from "./match-words";

/** One side's innings as the charts draw it. */
export interface Side {
  key: string;
  /** "Riverside", and "2nd" where a side bats twice. */
  name: string;
  short: string;
  score: string;
  overs: OverPoint[];
  /** What happened in each of them, for the card at a touch. */
  stories: OverStories;
  phases: { label: string; score: string }[];
  kinds: { key: BallKindOf; label: string; count: number }[];
  figures: [string, string | number][];
}

type BallKindOf = "dot" | "one" | "two" | "more" | "four" | "six" | "extra" | "wicket";

const KINDS: [BallKindOf, string][] = [
  ["dot", "Dots"], ["one", "Ones"], ["two", "Twos"], ["more", "Threes and fives"], ["four", "Fours"], ["six", "Sixes"], ["extra", "Extras"], ["wicket", "Wickets"],
];

/** Each ball is one thing, so that the parts add up to the innings. */
function kindOf(b: BallEvent): BallKindOf {
  if (isWicketFall(b)) return "wicket";
  if ((b.extras ?? 0) > 0) return "extra";
  const runs = b.runs_scored ?? 0;
  if (runs === 0) return "dot";
  if (runs === 1) return "one";
  if (runs === 2) return "two";
  return runs === 4 ? "four" : runs === 6 ? "six" : "more";
}

export function sidesOf(match: Match, log: BallEvent[] | null | undefined): Side[] {
  const innings = [...(match.innings ?? [])].sort((a, b) => a.innings_number - b.innings_number);
  return innings.map((inn, i) => {
    // Hurt and off the field: neither a ball nor a wicket.
    const all = inningsBalls(inn, log);
    const balls = all.filter((b) => !(b.is_wicket && b.dismissal_type === "retired_hurt"));
    const overs = buildOverTable(all, inn);
    const again = innings.slice(0, i).some((x) => x.team_id === inn.team_id);
    const team = inn.team_id === match.team2_id ? match.team2 : match.team1;
    const counts = new Map<BallKindOf, number>();
    for (const b of balls) counts.set(kindOf(b), (counts.get(kindOf(b)) ?? 0) + 1);
    return {
      key: inn.id,
      name: `${teamName(match, inn.team_id)}${again ? ", 2nd" : ""}`,
      short: team.short_name?.trim() || team.name,
      score: `${inn.total_runs ?? 0}/${inn.total_wickets ?? 0}`,
      overs,
      stories: storiesOf(match, inn, log),
      phases: phasesOf(match, inn, all, overs.at(-1)),
      kinds: KINDS.map(([key, label]) => ({ key, label, count: counts.get(key) ?? 0 })).filter((k) => k.count > 0),
      figures: figuresOf(match, inn, balls, overs),
    };
  });
}

/**
 * The first overs, the middle and the last ones, each with what it brought.
 * Left out where nobody got to them, where one of them would only be the score
 * again, and where balls are missing and they would not add up to it.
 */
function phasesOf(match: Match, inn: Innings, balls: BallEvent[], last: OverPoint | undefined): Side["phases"] {
  const limit = oversOf(match, inn);
  if (!last || !limit) return [];
  const phases = phaseSplits(balls, Math.max(limit, last.overNumber), inn).filter((p) => p.balls > 0);
  const short = inn.is_completed && phases.reduce((n, p) => n + p.runs, 0) !== inn.total_runs;
  if (phases.length < 2 || short) return [];
  return phases.map((p) => ({ label: spanOf(p, last, bpoOf(match)), score: `${p.runs}/${p.wickets}` }));
}

/** "Overs 7 to 15"; where it stopped before that, "Overs 7 to 12.3" or "Over 7, 2 balls". */
function spanOf({ from, to }: PhaseSplit, last: OverPoint, perOver: number): string {
  const end = Math.min(to, last.overNumber);
  // A wide opens an over too.
  const part = end === last.overNumber && last.balls < perOver ? last.balls : 0;
  if (end > from) return `Overs ${from} to ${part ? `${end - 1}.${part}` : end}`;
  return `Over ${from}${part ? `, ${part} ${part === 1 ? "ball" : "balls"}` : ""}`;
}

function figuresOf(match: Match, inn: Innings, balls: BallEvent[], overs: OverPoint[]): Side["figures"] {
  const best = bestOver(overs);
  const last = lastNOvers(overs, 5);
  const bat = (n: number) => balls.filter((b) => b.runs_scored === n).length;
  const legal = ballsOf(inn);
  return [
    ["Run rate", legal ? runRate(inn.total_runs, legal, match.balls_per_over ?? 6) : "–"],
    ["Best over", best ? `${best.runs} (${best.over})` : "–"],
    ["Last 5 overs", `${last.runs}/${last.wickets}`],
    ["From 4s and 6s", `${Math.round(boundaryPct(bat(4), bat(6), inn.total_runs))}%`],
    ["Dot balls", balls.length ? `${Math.round((balls.filter((b) => kindOf(b) === "dot").length / balls.length) * 100)}%` : "–"],
    ["Runs in extras", extrasSplit(inn).total],
  ];
}

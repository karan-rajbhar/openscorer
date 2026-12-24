import { storiesOf, type OverStories } from "~/lib/ball-feed";
import { inningsBalls as ballsOf, isWicketFall, runRate, teamName } from "~/lib/cricket";
import { bestOver, boundaryPct, buildOverTable, extrasSplit, inningsBalls, lastNOvers, type OverPoint } from "~/lib/match-charts";
import type { BallEvent, Innings, Match } from "~/lib/match-types";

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
    const balls = inningsBalls(inn, log).filter((b) => !(b.is_wicket && b.dismissal_type === "retired_hurt"));
    const overs = buildOverTable(inningsBalls(inn, log), inn);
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
      kinds: KINDS.map(([key, label]) => ({ key, label, count: counts.get(key) ?? 0 })).filter((k) => k.count > 0),
      figures: figuresOf(match, inn, balls, overs),
    };
  });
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

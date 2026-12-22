import { inningsName } from "~/app/matches/[id]/score/screen/innings-name";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { chaseLine, inningsBalls, inningsOvers, oversFromBalls, runRate } from "~/lib/cricket";
import { initialsOf } from "~/lib/utils";

/** The score as the lock screen shows it: words only, ready to print. */
export interface LiveScore {
  match: string;
  team: string;
  /** For the smallest places, as the pill round an iPhone's camera. */
  code: string;
  score: string;
  overs: string;
  line: string;
  batters: string;
  bowler: string;
  balls: string;
}

const surname = (name: string) => name.trim().split(/\s+/).at(-1) ?? name;

/** Null when there is nothing live to show. */
export function liveScoreOf(s: LoadedScreen): LiveScore | null {
  const { match, currentInnings: inn, battingTeam } = s;
  if (match.status !== "live" || !inn || !battingTeam) return null;
  const bpo = match.balls_per_over ?? 6;
  const balls = inningsBalls(inn, bpo);
  const overs = inningsOvers(match, inn.innings_number);
  const name = battingTeam.short_name || battingTeam.name;
  const at = (p: { name: string; runs: number; balls: number } | null | undefined, facing: boolean) =>
    p ? `${surname(p.name)} ${p.runs}${facing ? "*" : ""} (${p.balls})` : null;
  return {
    match: `${match.team1?.name} v ${match.team2?.name}`,
    team: `${battingTeam.name} · ${inningsName(match, inn)}`,
    code: battingTeam.short_name?.trim().slice(0, 4) || initialsOf(battingTeam.name, 2),
    score: `${inn.total_runs ?? 0}/${inn.total_wickets ?? 0}`,
    overs: `${oversFromBalls(balls, bpo)}${overs ? `/${overs}` : ""} ov`,
    line: inn.target_runs ? (chaseLine(match, inn, name, bpo) ?? "") : balls ? `Run rate ${runRate(inn.total_runs, balls, bpo)}` : "",
    batters: [at(s.strikerDisplay, true), at(s.nonStrikerDisplay, false)].filter(Boolean).join("  "),
    bowler: s.bowlerDisplay ? `${surname(s.bowlerDisplay.name)} ${s.bowlerDisplay.wickets}/${s.bowlerDisplay.runs}` : "",
    balls: s.lastBalls.join("  "),
  };
}

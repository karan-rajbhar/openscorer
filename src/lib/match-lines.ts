/**
 * A match in words and figures: the line under a live score, each side's
 * score, its best performers. Shared by the site's pages and the phone apps.
 */

import type { InningsRef, ScoreLineSide, TeamRef } from "~/components/ds/score";
import { chaseLine, inningsBalls, oversFromBalls, runRate } from "~/lib/cricket";
import type {
  BattingPerformance,
  BowlingPerformance,
  Innings,
  Match,
  Team,
} from "~/lib/match-types";
import {
  dayLine,
  inningsScoreText,
  isForfeited,
  isTwoInningsMatch,
  lastMainInningsOf,
  standingLine,
} from "~/lib/multi-innings";
import { playerHrefOf } from "~/lib/player-href";
import { surnameOf } from "~/lib/surname";

/** "182/4", "450/7d", with any earlier innings first: "245 & 180/4". */
export function scoreFigures(innings: InningsRef): string {
  const own = `${innings.runs}/${innings.wickets}${innings.declared ? "d" : ""}`;
  return innings.earlier ? `${innings.earlier} & ${own}` : own;
}

export type MatchSide = { team: Team; innings: Innings | undefined; earlier?: Innings[] };

/** A team as the crests want it (logo, short code). */
export const teamRef = (
  t: Pick<Team, "name" | "short_name" | "logo_url">,
): TeamRef => ({
  name: t.name,
  shortName: t.short_name,
  logoUrl: t.logo_url,
});

/**
 * An innings as the score components want it ("18.2" overs), with the
 * side's `earlier` innings in a two-innings match ("245 & ...").
 */
export const ref = (
  inn: Innings,
  bpo: number,
  earlier: readonly Innings[] = [],
): InningsRef => ({
  runs: inn.total_runs ?? 0,
  wickets: inn.total_wickets ?? 0,
  overs: oversFromBalls(inningsBalls(inn, bpo), bpo),
  ...(earlier.length
    ? { earlier: earlier.map((i) => inningsScoreText(i)).join(" & ") }
    : {}),
  ...(inn.declared && !isForfeited(inn) ? { declared: true } : {}),
});

/**
 * The sentence under a live score: the chase (over the overs it has, a DLS
 * revision's included), the run rate so far, or who bats first before the
 * first ball.
 */
export function liveLine(
  match: Pick<Match, "overs_per_innings" | "dls_revision"> &
    Partial<
      Pick<
        Match,
        | "innings"
        | "innings_per_side"
        | "status"
        | "current_day"
        | "play_break"
        | "match_format"
        | "days"
      >
    >,
  batting: MatchSide,
  bpo: number,
): string | null {
  const inn = batting.innings;
  if (!inn) return null;
  if (isTwoInningsMatch(match)) return testLiveLine(match, inn, batting, bpo);
  if (inn.target_runs) return chaseLine(match, inn, batting.team.name, bpo);
  const balls = inningsBalls(inn, bpo);
  // Before the first ball a run rate of 0.00 says nothing.
  if (balls === 0 && (inn.total_runs ?? 0) === 0) {
    return inn.innings_number === 1 ? `${batting.team.name} bat first` : null;
  }
  return `Run rate ${runRate(inn.total_runs, balls, bpo)}`;
}

/**
 * A Test's line under the score: the day (and any break), then the lead,
 * deficit or chase ("Day 2 · Lions trail by 120 runs").
 */
function testLiveLine(
  match: Parameters<typeof liveLine>[0],
  inn: Innings,
  batting: MatchSide,
  bpo: number,
): string | null {
  const name = batting.team.name;
  const fresh = inningsBalls(inn, bpo) === 0 && (inn.total_runs ?? 0) === 0;
  const where = inn.target_runs
    ? chaseLine(match, inn, name, bpo)
    : fresh && inn.innings_number === 1
      ? `${name} bat first`
      : standingLine(match.innings ?? [], inn, name);
  return [dayLine(match), where].filter(Boolean).join(" · ") || null;
}

/**
 * The match in one line (`ScoreLine`), for when the hero has scrolled away:
 * each side's code and score, quiet for the side not batting or that lost.
 */
export function scoreLineSides(
  match: Pick<Match, "status" | "winning_team_id" | "balls_per_over"> &
    Partial<Pick<Match, "innings_per_side">>,
  sides: [MatchSide, MatchSide],
): [ScoreLineSide, ScoreLineSide] {
  const bpo =
    match.balls_per_over && match.balls_per_over > 0 ? match.balls_per_over : 6;
  const live = match.status === "live" || match.status === "innings_break";
  const twoInnings = isTwoInningsMatch(match);
  const line = (s: MatchSide): ScoreLineSide => {
    const inn = s.innings;
    const r = inn ? ref(inn, bpo, s.earlier) : null;
    return {
      code: s.team.short_name || s.team.name,
      // A Test's "245 & 180/4" says enough without the overs.
      score: r
        ? twoInnings
          ? scoreFigures(r)
          : `${scoreFigures(r)} (${r.overs})`
        : null,
      dim: live
        ? !inn || inn.is_completed
        : !!match.winning_team_id && match.winning_team_id !== s.team.id,
    };
  };
  return [line(sides[0]), line(sides[1])];
}

/** The hero has room for a surname. */
const surname = (name?: string | null) => (name ? surnameOf(name) : null);

/**
 * A side's best with the bat, and with the ball in the innings it bowled in:
 * the match proper (a Test's four innings), the best single innings and the
 * best figures in one. Neither without a run or a wicket.
 */
export function performersOf(
  match: Pick<Match, "innings"> & Partial<Pick<Match, "innings_per_side">>,
  teamId: string,
): { bat: BattingPerformance | null; bowl: BowlingPerformance | null } {
  const main = (match.innings ?? []).filter(
    (i) => i.innings_number <= lastMainInningsOf(match),
  );
  const bat = main
    .filter((i) => i.team_id === teamId)
    .flatMap((i) => i.batting_performances ?? [])
    .sort(
      (a, b) => b.runs_scored - a.runs_scored || a.balls_faced - b.balls_faced,
    )[0];
  const bowl = main
    .filter((i) => i.team_id !== teamId)
    .flatMap((i) => i.bowling_performances ?? [])
    .sort(
      (a, b) =>
        b.wickets_taken - a.wickets_taken || a.runs_conceded - b.runs_conceded,
    )[0];
  return {
    bat: bat && bat.runs_scored > 0 ? bat : null,
    bowl: bowl && bowl.wickets_taken > 0 ? bowl : null,
  };
}

/**
 * Under a side in the hero: its top scorer ("Mehta 58* (41)") and its best
 * bowler, from the innings it bowled in ("Desai 1/24").
 */
export function performerLines(
  match: Pick<Match, "innings" | "team1_id" | "team2_id"> &
    Partial<Pick<Match, "innings_per_side">>,
  teamId: string,
): { text: string; href?: string }[] {
  const { bat, bowl } = performersOf(match, teamId);
  const lines: { text: string; href?: string }[] = [];
  if (bat && surname(bat.user?.full_name)) {
    lines.push({
      text: `${surname(bat.user?.full_name)} ${bat.runs_scored}${bat.is_out ? "" : "*"} (${bat.balls_faced})`,
      href: playerHrefOf(bat.user_id),
    });
  }
  if (bowl && surname(bowl.user?.full_name)) {
    lines.push({
      text: `${surname(bowl.user?.full_name)} ${bowl.wickets_taken}/${bowl.runs_conceded}`,
      href: playerHrefOf(bowl.user_id),
    });
  }
  return lines;
}

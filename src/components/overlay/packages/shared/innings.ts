/**
 * What the rows of an innings say, for the cards: who batted and how they
 * were out, who is still to come, who did most. A row may know a player by
 * id alone: the name is looked up, and left out where nobody has it.
 */

import { byBattingOrder, formatDismissalType, formatHowOut, hasBowled, isCaughtAndBowled } from "~/lib/cricket";
import { hasBatted } from "~/lib/match-report";
import type { BattingPerformance, BowlingPerformance, Innings, Match } from "~/lib/match-types";
import { surnameOf } from "~/lib/surname";
import type { LiveMatchState } from "../../types";
import type { SideNo, StarMark } from "../parts";
import type { Stage } from "./charts";
import { bowlerFigures } from "./derive";
import { ballsText, overlayPhaseOf, oversWords, playingXi } from "./facts";
import { inningsMark, personMark, scoreText, withLiveTotals } from "./marks";

/** Somebody bats in it still, at lunch too. */
export const isOpen = (state: LiveMatchState, innings: Innings): boolean =>
  innings.innings_number === state.innings_number && !innings.is_completed && !state.innings_completed && overlayPhaseOf(state) !== "done";

/** Everyone who batted, in order; who came in and has not faced yet too. */
export const battersOf = (innings: Innings): BattingPerformance[] =>
  (innings.batting_performances ?? []).filter(hasBatted).sort(byBattingOrder);

/** Everyone who bowled, and who begins to. */
export const bowlersOf = (innings: Innings): BowlingPerformance[] =>
  (innings.bowling_performances ?? []).filter((b) => hasBowled(b) || b.is_current_bowler);

/** Names of `side`'s players who have not batted in the innings. */
export function yetToBat(match: Match | null, innings: Innings, side: SideNo): string[] {
  const batted = new Set(battersOf(innings).map((b) => b.user_id));
  return playingXi(match?.[`team${side}`]?.team_players).flatMap((p) => (batted.has(p.user_id) || !p.user?.full_name ? [] : [p.user.full_name]));
}

function nameOf(match: Match | null, id: string | null | undefined): string | null {
  if (!id) return null;
  const squads = [match?.team1, match?.team2].flatMap((t) => t?.team_players ?? []);
  const rows = (match?.innings ?? []).flatMap((i) => [...(i.batting_performances ?? []), ...(i.bowling_performances ?? [])]);
  return [...squads, ...rows].find((p) => p.user_id === id && p.user?.full_name)?.user?.full_name ?? null;
}

/** "c Bennett b Khan", then shorter: "caught b Khan", "caught". "not out". */
export function howOutForms(match: Match | null, innings: Innings, batter: BattingPerformance): string[] {
  const fell = innings.fall_of_wickets?.find((f) => f.batsman_out_id === batter.user_id);
  const type = batter.dismissal_type ?? fell?.dismissal_type;
  const bowler = surnameOf(fell?.bowler?.full_name ?? nameOf(match, fell?.bowler_id));
  const fielder = surnameOf(fell?.fielder?.full_name ?? nameOf(match, fell?.fielder_id));
  const how = (fielder: string) => formatHowOut(batter.is_out, type, bowler, fielder, isCaughtAndBowled(type, fell?.fielder_id, fell?.bowler_id));
  if (!batter.is_out || !type) return [how(fielder)];
  const word = formatDismissalType(type).toLowerCase();
  // Nobody knows who bowled them: "b" alone says nothing.
  if (type === "bowled" && !bowler) return [word];
  return [how(fielder), how(""), word].filter((text, i, all) => i === 0 || text.length < all[i - 1]!.length);
}

export const batterStar = (match: Match | null, b: BattingPerformance): StarMark => ({
  person: personMark(match, b.user_id, b.user?.full_name),
  value: `${b.runs_scored}${b.is_out ? "" : "*"}`,
  note: ballsText(b.balls_faced),
});

export const bowlerStar = (match: Match | null, b: BowlingPerformance, ballsPerOver: number): StarMark => ({
  person: personMark(match, b.user_id, b.user?.full_name),
  value: bowlerFigures(b.wickets_taken, b.runs_conceded),
  note: oversWords(b.balls_bowled, ballsPerOver),
});

/** Who did most in these innings, a wicket counted as twenty runs. Null where nobody did anything, or has no name. */
export function bestOf(match: Match | null, innings: readonly Innings[], ballsPerOver: number): StarMark | null {
  const [best] = innings
    .flatMap((i) => [
      ...(i.batting_performances ?? []).map((b) => ({ worth: b.runs_scored, star: batterStar(match, b) })),
      ...(i.bowling_performances ?? []).map((b) => ({ worth: b.wickets_taken * 20, star: bowlerStar(match, b, ballsPerOver) })),
    ])
    .filter(({ worth, star }) => worth > 0 && star.person.name)
    .sort((a, b) => b.worth - a.worth);
  return best?.star ?? null;
}

/** A side's innings from beginning to end, or as far as it is. */
export function wholeInnings(innings: Innings): Stage {
  const sum = (key: "fours" | "sixes") => (innings.batting_performances ?? []).reduce((n, b) => n + (b[key] ?? 0), 0);
  return { runs: innings.total_runs, wickets: innings.total_wickets, balls: innings.total_balls, fours: sum("fours"), sixes: sum("sixes"), extras: innings.extras_total };
}

/** What a side made in the super over (the last one, of several): "11-1". */
export function superOverOf(state: LiveMatchState, match: Match | null, side: SideNo): string | null {
  if (state.innings_per_side === 2) return null;
  const own = withLiveTotals(state, match?.innings).filter((i) => i.innings_number > 2 && inningsMark(state, match, i).no === side).at(-1);
  return own ? scoreText(own.total_runs, own.total_wickets) : null;
}

/**
 * The sides and the people of a match as a look's parts take them
 * (`../parts.ts`), and what a side made. A score on the picture is "138-5",
 * as on television; in the app it is "138/5".
 */

import type { Innings, Match } from "~/lib/match-types";
import type { LiveMatchState } from "../../types";
import type { PersonMark, SideNo, TeamMark } from "../parts";
import { avatarOf, playerTeamOf } from "./derive";
import { ballsPerOverOf, battingSide, inningsTeamName, oversText, teamCode } from "./facts";

export type MatchSide = TeamMark & { no: SideNo };

/** Both sides, in the match's order. */
export function teamMarks(state: LiveMatchState): [MatchSide, MatchSide] {
  const side = (no: SideNo): MatchSide => {
    const name = state[`team${no}_name`] ?? "";
    return { no, name, code: teamCode(state[`team${no}_short_name`], name), logo: state[`team${no}_logo_url`] ?? null };
  };
  return [side(1), side(2)];
}

/** Who bats and who bowls (team 1 bats while nobody knows). */
export function battingMarks(state: LiveMatchState): { bat: MatchSide; bowl: MatchSide } {
  const [one, two] = teamMarks(state);
  return battingSide(state) === 2 ? { bat: two, bowl: one } : { bat: one, bowl: two };
}

/** The side that batted in `innings`. */
export function inningsMark(state: LiveMatchState, match: Match | null | undefined, innings: Innings): MatchSide {
  const [one, two] = teamMarks(state);
  if (match?.team1_id && innings.team_id) return innings.team_id === match.team1_id ? one : two;
  return inningsTeamName(state, innings, null) === two.name ? two : one;
}

/** Who won; null where nobody did. */
export const winnerMark = (state: LiveMatchState): MatchSide | null =>
  teamMarks(state).find((t) => t.name && t.name === state.winning_team_name) ?? null;

export const scoreText = (runs: number | null | undefined, wickets: number | null | undefined) => `${runs ?? 0}-${wickets ?? 0}`;

/** The match's own innings in order, the one in play as the live row has it: two, or all of a Test. A super over is none. */
export const mainInnings = (state: LiveMatchState, innings: readonly Innings[] | undefined): Innings[] =>
  [...(innings ?? [])]
    .filter((i) => state.innings_per_side === 2 || i.innings_number <= 2)
    .sort((a, b) => a.innings_number - b.innings_number)
    .map((i) =>
      i.innings_number === state.innings_number
        ? { ...i, total_runs: state.total_runs ?? i.total_runs, total_wickets: state.total_wickets ?? i.total_wickets, total_balls: state.total_balls ?? i.total_balls }
        : i,
    );

/** What a side made: "156-6" in "20" overs, "250-10 & 44-1" in a Test; null before it has batted. */
export function madeBy(state: LiveMatchState, match: Match | null | undefined, side: TeamMark): { score: string; overs: string | null } | null {
  const own = mainInnings(state, match?.innings).filter(
    // One that is made ready and not begun has no score.
    (i) => (i.is_completed || i.total_balls > 0 || (i.total_runs ?? 0) > 0) && inningsMark(state, match, i).no === side.no,
  );
  if (!own.length) return null;
  return {
    score: own.map((i) => scoreText(i.total_runs, i.total_wickets)).join(" & "),
    overs: own.length === 1 ? oversText(own[0]!.total_balls, ballsPerOverOf(match)).replace(/\.0$/, "") : null,
  };
}

/** A sentence, then the same with the sides' codes in place of their names. */
export function withCodes(state: LiveMatchState, text: string): string[] {
  const short = teamMarks(state).reduce((t, side) => (side.name ? t.split(side.name).join(side.code) : t), text);
  return short === text ? [text] : [text, short];
}

/** "Harbour Hawks won by 18 runs", then "HAW won by 18 runs". */
export const resultForms = (state: LiveMatchState): string[] =>
  withCodes(state, state.result_description ?? (state.status === "abandoned" ? "Match abandoned" : "Match over"));

export const personMark = (match: Match | null | undefined, id: string | null | undefined, name: string | null | undefined, side?: SideNo | null): PersonMark => ({
  name: name ?? "",
  photo: avatarOf(match, id),
  side: side ?? playerTeamOf(match, id),
});

import type { Innings, Match } from "~/lib/match-types";
import type { PlayerProfile } from "../../overlay-data";
import type { ActiveLowerThirdStrap, LiveMatchState, SeriesFigures } from "../../types";
import type { CardFoot, FactItem, Forms } from "../parts";
import {
  ballsPerOverOf, battingMarks, eventOf, inningsBreakOf, inningsMark, isOpen, needed, needNow, overlayPhaseOf, oversWords, scoreText, standingOf, teamMarks, withCodes, type MatchSide,
} from "../shared";
import type { ElementBaseProps, OverlayElementId, OverlayElementProps } from "../types";

export type Props<E extends OverlayElementId> = OverlayElementProps[E];

type Known = [label: string, value: string | number | null | undefined, more?: Partial<FactItem>];

/** Facts, without those that nobody knows. */
export const known = (...all: Known[]): FactItem[] =>
  all.flatMap(([label, value, more]) => (value === null || value === undefined || value === "" ? [] : [{ label, value, ...more }]));

/** A card's foot; none where there is nothing to put in it. */
export const footOf = (facts: FactItem[], end: Forms | null = null): CardFoot | null => (facts.length || end ? { ...(facts.length > 0 && { facts }), end } : null);

/** What there is of it, in one line. */
export const joined = (...parts: ReadonlyArray<string | null | undefined | false>): string | null => parts.filter(Boolean).join(" · ") || null;

/** What a card of this match has at its head: which match, and the sponsor whose turn it is. */
export const headOf = ({ state, sponsor }: ElementBaseProps) => ({ eyebrow: eventOf(state), sponsor });

/** What the producer or the automatic show says itself. */
export const wordsOf = (strap: ActiveLowerThirdStrap | null) => ({
  badge: strap?.badge || null,
  title: strap?.title || strap?.customText || null,
  line: joined(strap?.subtitle, strap?.detail),
});

export const otherSide = (state: LiveMatchState, side: MatchSide): MatchSide => teamMarks(state)[side.no === 1 ? 1 : 0];

/** "138-5" with "18.4 overs"; null before the first ball. */
export const scoreNow = (state: LiveMatchState, match: Match | null) =>
  state.total_balls || state.total_runs ? { value: scoreText(state.total_runs, state.total_wickets), note: oversWords(state.total_balls, ballsPerOverOf(match)) } : null;

/** "Riverside Rangers need 157 from 20 overs", then shorter. */
const toChase = (state: LiveMatchState, match: Match | null, side: MatchSide, target: number): string[] =>
  needed(state, match, target).flatMap((text) => [side.name, side.code].map((name) => text.replace("Need", `${name} need`)));

/**
 * What it comes to now: "Need 19 from 8 balls", in a Test "Lions trail by 120
 * runs". Null where nothing is that far. `who`: also whose need it is, where
 * the graphic is not about the side that bats.
 */
export function stakes(state: LiveMatchState, match: Match | null, who = false): string[] | null {
  if (overlayPhaseOf(state) === "done") return null;
  const { bat } = battingMarks(state);
  // A wide or a no ball first: runs, and no ball that counts.
  if (state.target_runs && !state.total_balls && !state.total_runs && !state.innings_completed) return who ? toChase(state, match, bat, state.target_runs) : needed(state, match, state.target_runs);
  const text = needNow(state, ballsPerOverOf(match))?.text ?? standingOf(state, match);
  return text ? withCodes(state, who ? text.replace(/^Need/, `${bat.name} need`) : text) : null;
}

/** The innings just over, and what it leaves the other side to do. Null while the first one is in play, and after the match. */
export function breakOf(state: LiveMatchState, match: Match | null, all: Innings[]) {
  const over = overlayPhaseOf(state) === "done" ? null : inningsBreakOf(state, all);
  if (!over || isOpen(state, over.innings)) return null;
  const side = inningsMark(state, match, over.innings);
  const waits = state.innings_completed && over.target;
  return { innings: over.innings, side, need: waits ? toChase(state, match, otherSide(state, side), over.target!) : stakes(state, match, true) };
}

/** A player's figures over many matches, in a tournament or all of them. */
type Figures = SeriesFigures & { fifties?: number | null; hundreds?: number | null; bowlingAverage?: number | null };

export const careerFigures = (career: PlayerProfile["career"]): Figures | null =>
  career && {
    matches: career.total_matches ?? 0,
    runs: career.total_runs,
    highest: career.highest_score === null ? null : String(career.highest_score),
    average: career.batting_average,
    strikeRate: career.strike_rate,
    fifties: career.half_centuries,
    hundreds: career.centuries,
    wickets: career.total_wickets,
    bowlingAverage: career.bowling_average,
    economy: career.economy_rate,
    best: career.best_bowling_figures,
  };

/** The number they are known by, and what stands beside it. Null for one who has made none yet. */
export function recordOf(figures: Figures | null | undefined, bowler: boolean): { main: FactItem; facts: FactItem[] } | null {
  const total = bowler ? figures?.wickets : figures?.runs;
  if (!figures?.matches || !total) return null;
  const batting: Known[] = [["Best", figures.highest], ["Average", figures.average?.toFixed(1)], ["Strike rate", figures.strikeRate?.toFixed(1)], ["Fifties", figures.fifties || null], ["Hundreds", figures.hundreds || null]];
  const bowling: Known[] = [["Best", figures.best?.replace("/", "-")], ["Average", figures.bowlingAverage?.toFixed(1)], ["Economy", figures.economy?.toFixed(2)]];
  return { main: { label: bowler ? "Wickets" : "Runs", value: total.toLocaleString("en-IN") }, facts: known(["Matches", figures.matches], ...(bowler ? bowling : batting)) };
}

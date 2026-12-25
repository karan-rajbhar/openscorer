import type { Match } from "~/lib/match-types";
import type { ActiveLowerThirdStrap, LiveMatchState, SeriesFigures } from "../../types";
import type { PlayerProfile } from "../../overlay-data";
import type { FactItem } from "../parts";
import { ballsPerOverOf, eventOf, needed, needNow, standingOf, withCodes, type MatchSide } from "../shared";
import type { ElementBaseProps, OverlayElementId, OverlayElementProps } from "../types";

export type Props<E extends OverlayElementId> = OverlayElementProps[E];

type Known = [label: string, value: string | number | null | undefined, more?: Partial<FactItem>];

/** Facts, without those that nobody knows. */
export const known = (...all: Known[]): FactItem[] =>
  all.flatMap(([label, value, more]) => (value === null || value === undefined || value === "" ? [] : [{ label, value, ...more }]));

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

/** What it comes to now: "Need 19 from 8 balls", in a Test "Lions trail by 120 runs". Null where nothing is that far. */
export function stakes(state: LiveMatchState, match: Match | null): string[] | null {
  const text = needNow(state, ballsPerOverOf(match))?.text ?? standingOf(state, match);
  return text ? withCodes(state, text) : null;
}

/** What the side that bats next is after: "Riverside Rangers need 157 from 20 overs", then shorter. */
export const toChase = (state: LiveMatchState, match: Match | null, side: MatchSide, target: number): string[] =>
  needed(state, match, target).flatMap((text) => [side.name, side.code].map((name) => text.replace("Need", `${name} need`)));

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
  return {
    main: { label: bowler ? "Wickets" : "Runs", value: total.toLocaleString("en-IN") },
    facts: known(
      ["Matches", figures.matches],
      ...(bowler
        ? ([["Best", figures.best?.replace("/", "-")], ["Average", figures.bowlingAverage?.toFixed(1)], ["Economy", figures.economy?.toFixed(2)]] satisfies Known[])
        : ([["Best", figures.highest], ["Average", figures.average?.toFixed(1)], ["Strike rate", figures.strikeRate?.toFixed(1)], ["Fifties", figures.fifties || null], ["Hundreds", figures.hundreds || null]] satisfies Known[])),
    ),
  };
}

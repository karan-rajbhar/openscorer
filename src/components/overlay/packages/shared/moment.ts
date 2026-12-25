/**
 * What an event card says (SIX, WICKET, FIFTY ...): the word, whose moment
 * it is and what they have done. A look draws it; every look says the same.
 *
 * The figures are those of the ball itself (`ActiveEventSting.about`): with
 * the last ball of an innings the live row is at the next one already.
 */

import { formatHowOut } from "~/lib/cricket";
import { surnameOf } from "~/lib/surname";
import type { ActiveEventSting, LiveMatchState } from "../../types";
import type { FactItem, PersonMark } from "../parts";
import type { OverlayElementProps, StingKind } from "../types";
import { bowlerFigures, playerTeamOf } from "./derive";
import { ballsPerOverOf, oversText } from "./facts";
import { battingMarks, personMark, teamMarks, type MatchSide } from "./marks";

/** The word of each kind. A look may have these as pictures; any other is a title of its own ("Double hundred"). */
export const MOMENT_WORD: Record<StingKind, string> = {
  four: "Four",
  six: "Six",
  wicket: "Wicket",
  fifty: "Fifty",
  hundred: "Hundred",
  three_for: "Three wickets",
  five_for: "Five wickets",
  hat_trick: "Hat-trick",
  free_hit: "Free hit",
  milestone: "Milestone",
};

export interface Moment {
  word: string;
  /** It is the kind's own word: {@link MOMENT_WORD}. */
  usual: boolean;
  /** Whose moment it is, and whose colours lead: who bats, for a wicket who bowls. Null without a score. */
  side: MatchSide | null;
  /** The batter, or the bowler. For a wicket the one who is out. */
  person: PersonMark | null;
  /** "34" with "28 balls"; "3-18" with "3.2 overs". */
  figure: { value: string; note: string | null } | null;
  /** How they were out, whole names first; else a sentence or none. */
  line: string[];
  /** "Fours" 3, "Sixes" 1: those there are. A six counts only the sixes, a four the fours. */
  facts: FactItem[];
}

const BOWLERS: readonly StingKind[] = ["three_for", "five_for", "hat_trick"];

export function momentOf({ state, match, sting, kind }: Pick<OverlayElementProps["sting"], "state" | "match" | "sting" | "kind">): Moment {
  const word = sting.title.trim() || MOMENT_WORD[kind];
  const usual = word.toLowerCase() === MOMENT_WORD[kind].toLowerCase();
  const about = sting.about;
  const bowls = BOWLERS.includes(kind);
  const side = state && sideOf({ state, match, id: about?.player_id, bowls, wicket: kind === "wicket" });
  const said = kind === "free_hit" ? ["Only a run out counts"] : [];
  // Without anybody it is the producer's words.
  if (!about?.name) {
    return { word, usual, side, person: null, figure: null, line: said.length ? said : words(sting), facts: [] };
  }
  const own = side && kind === "wicket" ? (side.no === 1 ? 2 : 1) : (side?.no ?? null);
  const balls = about.balls ?? 0;
  return {
    word,
    usual,
    side,
    person: personMark(match, about.player_id, about.name, own),
    figure: bowls
      ? { value: bowlerFigures(about.wickets, about.runs), note: balls ? `${oversText(balls, ballsPerOverOf(match))} overs` : null }
      : about.runs === null
        ? null
        : { value: String(about.runs), note: `${balls} ${balls === 1 ? "ball" : "balls"}` },
    line: about.out ? howOut(about.out) : said,
    facts: [
      ...(about.fours && kind !== "six" ? [{ label: about.fours === 1 ? "Four" : "Fours", value: about.fours }] : []),
      ...(about.sixes && kind !== "four" ? [{ label: about.sixes === 1 ? "Six" : "Sixes", value: about.sixes }] : []),
    ],
  };
}

const words = (sting: ActiveEventSting): string[] => [sting.subtitle, sting.detail].filter((t): t is string => !!t).slice(0, 1);

/** By the squad they are in: who bats now may be the next innings' side. */
function sideOf({ state, match, id, bowls, wicket }: { state: LiveMatchState; match: OverlayElementProps["sting"]["match"]; id: string | null | undefined; bowls: boolean; wicket: boolean }): MatchSide {
  const { bat, bowl } = battingMarks(state);
  const no = playerTeamOf(match, id) ?? (bowls ? bowl : bat).no;
  const marks = teamMarks(state);
  return marks[(wicket ? 3 - no : no) - 1]!;
}

function howOut({ dismissal_type, bowler_name, fielder_name }: NonNullable<NonNullable<ActiveEventSting["about"]>["out"]>): string[] {
  const how = (name: (full: string | null) => string) =>
    formatHowOut(true, dismissal_type, name(bowler_name), name(fielder_name), !!fielder_name && fielder_name === bowler_name);
  const [whole, short] = [how((n) => n ?? ""), how(surnameOf)];
  return whole === short ? [whole] : [whole, short];
}

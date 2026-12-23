import { ref, scoreFigures, type MatchSide } from "~/lib/match-lines";
import type { Match } from "~/lib/match-types";
import { bpoOf, DOWN, isLive, matchNote, oversSaid } from "./match-words";

/** "245/8d & 180/4" as people say it: a phone reading aloud makes a date of "4/8". */
export const scoreSaid = (figures: string) =>
  figures.replace(/(\d+)\/(\d+)(d?)/g, (_, runs, wickets, declared) => `${runs} for ${wickets}${declared ? " declared" : ""}`).replace(/ & /g, " and ");

/** "Lions 180 for 4 in 20 overs". */
export function sideSaid(match: Match, side: MatchSide): string {
  if (!side.innings) return side.team.name;
  const score = ref(side.innings, bpoOf(match), side.earlier);
  return `${side.team.name} ${scoreSaid(scoreFigures(score))} in ${oversSaid(score.overs)}`;
}

/** What a match's card says to who does not see it: the sides with their scores, then the line under them. `down`: a live one's score may be old. */
export function cardSaid(match: Match, sides: MatchSide[], note: string | null, down = false): string {
  const said = sides.map((side) => sideSaid(match, side));
  return [`${isLive(match) ? `${down ? DOWN : "Live"}: ` : ""}${said.join(" against ")}`, note].filter(Boolean).join(". ");
}

/** The line under the sides. One to come also says where. */
export const cardNote = (match: Match, sides: MatchSide[], more = match.status === "scheduled" ? match.venue : null): string | null =>
  [matchNote(match, sides), more?.trim()].filter(Boolean).join(", ") || null;

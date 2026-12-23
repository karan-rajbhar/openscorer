import { ref, scoreFigures, type MatchSide } from "~/lib/match-lines";
import type { Match } from "~/lib/match-types";
import { bpoOf, isLive } from "./match-words";

/** "245/8d & 180/4" as people say it: a phone reading aloud makes a date of "4/8". */
const spoken = (figures: string) =>
  figures.replace(/(\d+)\/(\d+)(d?)/g, (_, runs, wickets, declared) => `${runs} for ${wickets}${declared ? " declared" : ""}`).replace(/ & /g, " and ");

/** "Lions 180 for 4 in 20 overs". */
export function sideSaid(match: Match, side: MatchSide): string {
  if (!side.innings) return side.team.name;
  const score = ref(side.innings, bpoOf(match), side.earlier);
  const overs = score.overs.replace(/\.0$/, "");
  return `${side.team.name} ${spoken(scoreFigures(score))} in ${overs} ${overs === "1" ? "over" : "overs"}`;
}

/** What a match's card says to who does not see it: the sides with their scores, then the line under them. */
export function cardSaid(match: Match, sides: MatchSide[], note: string | null): string {
  const said = sides.map((side) => sideSaid(match, side));
  return [`${isLive(match) ? "Live: " : ""}${said.join(" against ")}`, note].filter(Boolean).join(". ");
}

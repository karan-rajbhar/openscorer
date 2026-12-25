import { offersSuperOver } from "~/app/matches/[id]/score/after-match";
import type { Match } from "~/lib/match-types";
import { isTwoInningsMatch } from "~/lib/multi-innings";
import { hasPlayed } from "../matches/replace";
import { sumsReach } from "./rain";
import { chaseOf } from "./settings";

/** What "Match tools" offers, apart from how it is shown. No phone code: tested with the site. */

export type Tool =
  | "fix" | "penalty"
  | "retire" | "end" | "rain" | "target" | "break"
  | "superOver" | "scorecard" | "share" | "stream" | "squads" | "replace" | "settings" | "scorers" | "draw" | "abandon"
  | "sunlight" | "voice" | "askWhere" | "lockScreen";

/**
 * Only what makes sense now, the likely ones first. Once the match is over its
 * page has the scorecard and sharing itself, and nothing can be abandoned.
 */
export function toolGroups({ match, isScorer, inningsOver }: { match: Match; isScorer: boolean; inningsOver: boolean }): { title: string; tools: Tool[] }[] {
  const live = match.status === "live";
  const over = match.status === "completed" || match.status === "abandoned";
  const scores = isScorer && live;
  const twoInnings = scores && isTwoInningsMatch(match);
  const now = (tools: [Tool, boolean][]) => tools.flatMap(([tool, on]) => (on ? [tool] : []));
  return [
    { title: "This ball", tools: now([["fix", scores || (isScorer && over)], ["penalty", scores]]) },
    { title: "This innings", tools: now([["retire", scores && !inningsOver], ["end", scores && !inningsOver], ["rain", scores && sumsReach(match)], ["target", scores && chaseOf(match) !== null], ["break", twoInnings && !match.play_break]]) },
    { title: "The match", tools: now([
      ["superOver", isScorer && offersSuperOver(match)],
      ["scorecard", live],
      ["share", !over],
      ["stream", isScorer && !over],
      ["squads", isScorer && !over],
      ["replace", isScorer && hasPlayed(match)],
      ["settings", isScorer],
      ["scorers", isScorer],
      ["draw", twoInnings],
      ["abandon", isScorer && !over],
    ]) },
    { title: "This phone", tools: now([["sunlight", true], ["voice", !over], ["askWhere", isScorer && !over], ["lockScreen", !over]]) },
  ].filter((group) => group.tools.length > 0);
}

/** Whose end of an innings it is to say: a captain declares only where there is time to win. */
export const endTitle = (match: Match): string => (isTwoInningsMatch(match) ? "Declare or end the innings" : "End this innings");

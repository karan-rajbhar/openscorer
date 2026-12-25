/**
 * A side does not turn up: the other one wins without playing, and with
 * neither there nobody does. What the match is told and what people read
 * before they say so, for the app and the site alike.
 */

import type { AbandonParams } from "./match-changes";
import type { Match } from "./match-types";
import { ROUND_NAME } from "./tournament-scheduler";

export const NO_SHOW = "A side did not turn up";
/** No undo opens an awarded match again. */
export const FOR_GOOD = "This cannot be taken back.";

export type Missing = "team1" | "team2" | "both";

type NoShowMatch = Pick<
  Match,
  | "title"
  | "team1"
  | "team1_id"
  | "team2"
  | "team2_id"
  | "tournament_id"
  | "tournament"
  | "stage"
>;

export const missingChoices = (
  match: NoShowMatch,
): readonly (readonly [Missing, string])[] => [
  ["team1", match.team1.name],
  ["team2", match.team2.name],
  ["both", "Both"],
];

/** Whether a table counts it (`resultsOf`). In a cup with groups only a group's match says so of itself. */
function hasPoints({ tournament, stage }: NoShowMatch): boolean {
  const format = tournament?.tournament_format;
  return format === "league" || format === "round_robin"
    ? stage !== "knockout"
    : format === "mixed" && stage === "group";
}

/** Whether another round comes after it: one that somebody renamed may be the final. */
function isBeforeFinal({ title, stage }: NoShowMatch): boolean {
  const round = stage === "knockout" && ROUND_NAME.exec(title)?.[1];
  return Boolean(round) && round !== "Final";
}

export interface NoShow {
  result: string;
  /** What comes of it in the tournament. Null where that is not certain: nothing is promised. */
  means: string | null;
  /** On the button: who wins. */
  yes: string;
  /** Said once it is done. */
  done: string;
  params: AbandonParams;
}

export function noShowOf(match: NoShowMatch, missing: Missing): NoShow {
  const inCup = Boolean(match.tournament_id);
  const table = inCup && hasPoints(match);
  if (missing === "both") {
    return {
      result: "Nobody wins.",
      means: table ? "Each side gets 1 point." : null,
      yes: "End the match",
      done: "The match is over: neither side turned up",
      params: {
        reason: "Neither side turned up",
        resultType: "no_result",
        beforeStart: true,
      },
    };
  }
  const away = missing === "team1" ? match.team1 : match.team2;
  const [here, id] =
    missing === "team1"
      ? [match.team2, match.team2_id]
      : [match.team1, match.team1_id];
  return {
    result: `${here.name} win without playing.`,
    means: table
      ? "They get 2 points."
      : inCup && isBeforeFinal(match)
        ? "They go on to the next round."
        : null,
    yes: `${here.name} win`,
    done: `${here.name} win: ${away.name} did not turn up`,
    params: {
      reason: NO_SHOW,
      resultType: "win",
      winningTeamId: id,
      beforeStart: true,
    },
  };
}

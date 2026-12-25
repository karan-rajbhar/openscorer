/**
 * What the opener tells beside the two sides: which match this is, where and
 * when it is played, and who won the toss.
 */

import { useSyncExternalStore } from "react";
import { toDate } from "~/lib/dates";
import type { Match } from "~/lib/match-types";
import type { LiveMatchState } from "../../types";
import { roundOf, tossLineOf } from "./facts";

export interface Occasion {
  /** The tournament. */
  event: string | null;
  /** "Semi-final 1", or a title somebody gave the match. */
  round: string | null;
  venue: string | null;
  /** "Friday 25 December" */
  day: string | null;
  /** "7:30 PM" */
  time: string | null;
  /** "Riverside Rangers won the toss and chose to bat", once it was. */
  toss: string | null;
}

const noSubscribe = () => () => undefined;

export function useOccasion(state: LiveMatchState, match: Match | null): Occasion {
  // By the clock of who makes the picture, which a server does not know.
  const here = useSyncExternalStore(noSubscribe, () => true, () => false);
  const starts = here ? toDate(match?.scheduled_at) : null;
  return {
    event: state.tournament_name?.trim() || null,
    round: roundOf(state),
    venue: (match?.venue ?? state.venue)?.trim() || null,
    day: starts && `${starts.toLocaleDateString("en-GB", { weekday: "long" })} ${starts.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`,
    time: starts && starts.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
    toss: tossLineOf(state, match),
  };
}

import { oversFromBalls } from "~/lib/cricket";
import { targetAfterStop } from "~/lib/dls";
import { MOST_OVERS } from "~/lib/end-by-par";
import type { Match } from "~/lib/match-types";
import { chaseOf } from "./settings";

/** The target after rain, or the end of the match, by the site's own sums. No phone code: tested with the site. */

/** A chase, of no more overs than the table of the sums has. */
export const sumsReach = (match: Match): boolean => chaseOf(match) !== null && (match.overs_per_innings ?? 20) <= MOST_OVERS;

/** What it is worked out from, as it stands in the fields. */
export interface Rain {
  runs: string;
  /** A side's, as planned at the start. */
  overs: string;
  /** When play stopped. */
  bowled: string;
  down: string;
  /** The overs of the chase in all. */
  chase: number;
}

const LESS = 5;

/** Filled in from the score. `typed`: the overs for the chase that were typed before. */
export function rainOf(match: Match, typed: string): Rain {
  const first = match.innings?.find((i) => i.innings_number === 1);
  const chase = chaseOf(match);
  const bpo = match.balls_per_over || 6;
  // Cut in the settings since, the match has fewer than were bowled in the first innings.
  const overs = Math.max(match.overs_per_innings ?? 20, Math.ceil((first?.total_balls ?? 0) / bpo));
  const cut = Number(typed);
  return {
    runs: String(first?.total_runs ?? ""), overs: String(overs),
    bowled: oversFromBalls(chase?.total_balls, bpo), down: String(chase?.total_wickets ?? 0),
    chase: cut > 0 && cut < overs ? cut : Math.max(1, overs - LESS),
  };
}

/** Whether the chase had begun when play stopped. A phone's keys may have a comma. */
export const begun = (bowled: string): boolean => Number(bowled.replace(",", ".")) > 0;

export const stopWords = ({ bowled, down }: Rain): string => (begun(bowled) ? `After ${bowled} overs, ${down || 0} down` : "Before the chase began");

/** The target, and how far the overs of the chase can go: no further than the server takes them. Null as long as the first innings is not told. */
export function afterRain(match: Match, { runs, overs, bowled, down, chase }: Rain) {
  const side = Math.floor(Number(overs));
  if (!runs || !(Number(runs) >= 0) || !(side >= 1)) return null;
  const bpo = match.balls_per_over || 6;
  const now = chaseOf(match);
  const max = Math.min(side, match.overs_per_innings ?? 20);
  // Play may have gone on since the stop.
  const least = Math.floor((now?.total_balls ?? 0) / bpo) + 1;
  const stop = targetAfterStop({ team1Runs: Number(runs), oversPerSide: side, oversBowled: bowled, wicketsDown: Number(down) || 0, overs: Math.min(max, Math.max(least, chase)), ballsPerOver: bpo });
  return {
    min: Math.min(max, Math.max(least, stop.minOvers)), max,
    overs: stop.overs, target: stop.targetRuns, par: stop.par,
    /** They have the runs already: with this target the match is over. */
    reached: (now?.total_runs ?? 0) >= stop.targetRuns,
  };
}

const NOT_ENDED = {
  waiting: "The last balls are not sent yet. Try again when there is a signal.",
  refused: "Something you scored was not saved. Look at that first: the match is not over yet.",
  // It may be over all the same. Sent again, it is done once.
  lost: "No answer came. Look whether the match is over, and try again if not.",
};

/** Ends the match, each step only when the one before is answered: a ball that still waits may change who wins. Null when it is over, else why not. */
export async function endAfterRain({ sendBalls, end, read }: {
  sendBalls: () => Promise<"sent" | "waiting" | "refused">;
  end: () => Promise<{ error: string | null }>;
  /** Has the page read the match again. */
  read: () => Promise<unknown>;
}): Promise<string | null> {
  const sent = await sendBalls();
  if (sent !== "sent") return NOT_ENDED[sent];
  const why = await end().then(({ error }) => error, () => NOT_ENDED.lost);
  // After a no as well: the score is another one, and with it who wins.
  await read();
  return why;
}

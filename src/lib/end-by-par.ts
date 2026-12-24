/**
 * Rain ends a chase for good: the par score (DLS) of that moment says who has
 * won. Worked out from the score alone, and in one place for the app, the site
 * and the server that ends the match: none of them can say another winner.
 */

import { oversFromBalls } from "./cricket";
import { calculateDlsParScore } from "./dls";
import type { DlsRevision } from "./firebase/types";
import type { Match } from "./match-types";
import { isTwoInningsMatch, type MultiInningsMatch } from "./multi-innings";
import { scoreBasisOf, type ScoreBasis } from "./score-basis";

/** What it reads of a match, stored or as a page has it. */
interface ParMatch extends MultiInningsMatch {
  status?: string | null;
  current_innings?: number | null;
  overs_per_innings?: number | null;
  balls_per_over?: number | null;
  dls_revision?: DlsRevision | null;
}
interface ParInnings {
  innings_number: number;
  total_runs?: number | null;
  total_wickets?: number | null;
  total_balls?: number | null;
  target_runs?: number | null;
  is_completed?: boolean | null;
}

export interface ParEnd {
  /** The score that ties: more wins, less loses. */
  par: number;
  /** What the match keeps of it. */
  revision: DlsRevision;
}

/** The table goes no further. */
export const MOST_OVERS = 50;

const inningsOf = <I extends ParInnings>(innings: readonly I[]) =>
  [1, 2].map((n) => innings.find((i) => i.innings_number === n));

/** The par score at the score as it stands. None before the chase's first ball, nor where the sums do not reach. */
export function parScoreOf(
  match: ParMatch,
  innings: readonly ParInnings[],
): ParEnd | null {
  const [first, chase] = inningsOf(innings);
  const bpo = match.balls_per_over || 6;
  const overs = match.overs_per_innings ?? 20;
  const balls = chase?.total_balls ?? 0;
  // Fewer overs than were bowled in the first innings: cut in the settings since.
  const cut = (first?.total_balls ?? 0) > overs * bpo;
  if (!first || !chase || balls < 1 || cut || overs > MOST_OVERS) return null;
  const par = calculateDlsParScore(
    first.total_runs ?? 0,
    overs,
    overs,
    (overs * bpo - balls) / bpo,
    chase.total_wickets ?? 0,
  );
  return {
    par,
    revision: {
      innings_number: 2,
      target_runs: par + 1,
      overs: Math.floor(balls / bpo) + 1,
      by_hand: false,
      no_more_play: true,
    },
  };
}

/** The same while the match can end by it: in the chase, with the target and the overs it began with (the sums are for one stop). */
export function parEnd(
  match: ParMatch,
  innings: readonly ParInnings[],
): ParEnd | null {
  const [first, chase] = inningsOf(innings);
  const inPlay =
    match.status === "live" &&
    match.current_innings === 2 &&
    !isTwoInningsMatch(match) &&
    chase &&
    !chase.is_completed;
  const changed =
    match.dls_revision?.innings_number === 2 ||
    chase?.target_runs !== (first?.total_runs ?? 0) + 1;
  return inPlay && !changed ? parScoreOf(match, innings) : null;
}

/** Asked once before it ends, on the site and in the app. */
export const ASK_END = {
  title: "End it now?",
  note: "If play goes on after all, Undo opens the match again, but takes the last ball with it.",
  yes: "End it",
};

/** Why it did not. */
export const NOT_ENDED = {
  waiting: "The last balls are not sent yet. Try again when there is a signal.",
  refused:
    "Something you scored was not saved. Look at that first: the match is not over yet.",
  // It may be over all the same. Sent again, it is done once.
  lost: "No answer came. Look whether the match is over, and try again if not.",
};

export interface ParWords {
  par: number;
  /** The score it goes by. It is sent along: a ball from another phone meanwhile changes who wins. */
  basis: ScoreBasis;
  score: string;
  /** As the server will say it, without the wickets in hand: those it counts by the squad. */
  result: string;
  why: string;
  /** Why it may not be right to end it like this. */
  notes: string[];
  /** On the button. */
  yes: string;
}

/** What a scorer is told before the match ends by it; null when it cannot. */
export function parWords(match: Match): ParWords | null {
  const innings = match.innings ?? [];
  const end = parEnd(match, innings);
  const [first, chase] = inningsOf(innings);
  if (!end || !first || !chase) return null;
  const { par } = end;
  const [batted, chasing] = [first, chase].map(
    (i) => (i.team_id === match.team1_id ? match.team1 : match.team2).name,
  );
  const { total_runs: runs, total_wickets: down, total_balls: balls } = chase;
  const bpo = match.balls_per_over || 6;
  const overs = match.overs_per_innings ?? 20;
  // As the ICC has it, and most cups after it.
  const least = overs >= 40 ? 20 : 5;
  const endedEarly =
    first.total_balls < overs * bpo &&
    first.total_wickets < (match.wickets_per_innings ?? 10);
  return {
    par,
    basis: scoreBasisOf(chase)!,
    score: `${batted} made ${first.total_runs}. ${chasing} are ${runs}/${down} after ${oversFromBalls(balls, bpo)} overs.`,
    result:
      runs > par
        ? `${chasing} win`
        : runs < par
          ? `${batted} win by ${par - runs} ${par - runs === 1 ? "run" : "runs"}`
          : "A tie",
    why: `${chasing} had to be at ${par} by now. They are at ${runs}.`,
    notes: [
      balls < least * bpo &&
        `Only ${oversFromBalls(balls, bpo)} overs of the chase were bowled. Many cups ask for ${least} before there is a result. If yours does, abandon the match instead.`,
      endedEarly &&
        `${batted} batted only ${oversFromBalls(first.total_balls, bpo)} of ${overs} overs. If rain stopped them, this sum is wrong: work it out by hand.`,
    ].filter((note) => note !== false),
    yes: runs === par ? "End as a tie" : "End the match",
  };
}

/** Among the details of a match that rain ended: "65 after 9.2 overs". Null for any other. */
export function endedByParText(match: Match): string | null {
  const [, chase] = inningsOf(match.innings ?? []);
  const revision = match.dls_revision;
  if (!revision?.no_more_play || !chase) return null;
  return `${revision.target_runs - 1} after ${oversFromBalls(chase.total_balls, match.balls_per_over || 6)} overs`;
}

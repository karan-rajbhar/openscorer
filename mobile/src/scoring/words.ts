import { OTHER_SCORER_WINDOW_MS } from "~/app/matches/[id]/score/other-scorer";
import { chaseLine } from "~/lib/cricket";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import type { LiveLastChange } from "~/lib/hooks/useLiveState";
import type { Innings, Match, Team } from "~/lib/match-types";
import { isTwoInningsMatch, standingLine } from "~/lib/multi-innings";
import { describeCorrection } from "~/lib/scoring-correction";

/** What the scoring page's sheets and notes say. No phone code: tested with the site. */

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Without its full stop, to go on in a sentence of ours. */
const bare = (text: string) => text.trim().replace(/[.\s]+$/, "");

/**
 * What the server said no to and all that waits behind it. `pending` counts
 * the refused one too.
 */
export function refusedWords(named: string | null, why: string | null | undefined, pending: number) {
  const what = named ?? "This change";
  const behind = pending - 1;
  return {
    what,
    title: `"${what}" was not saved`,
    text: [
      why ? `The server refused it: ${bare(why)}.` : "The server refused it.",
      behind > 0 ? `${count(behind, "change")} after it ${behind === 1 ? "waits" : "wait"} for this.` : null,
    ].filter(Boolean).join(" "),
    /** What letting it go does for the rest. */
    after: behind > 0 ? "What you entered after it is sent now." : null,
  };
}

/**
 * On the board, how the side at bat stands: what it needs, or its lead with
 * two innings a side. Nothing once the match is over, however far it was.
 */
export function standingWords(match: Match, inn: Innings, team: Pick<Team, "name" | "short_name"> | null | undefined): string | null {
  if (match.status === "completed" || match.status === "abandoned") return null;
  const name = team?.short_name || team?.name || "They";
  if (inn.target_runs) return chaseLine(match, inn, name, match.balls_per_over ?? 6);
  return isTwoInningsMatch(match) && !isSuperOverInnings(match, inn.innings_number) ? standingLine(match.innings ?? [], inn, name) : null;
}

/** Between two innings: who comes next, and what is on the button. */
export function nextInningsWords(match: Match, next: Pick<Innings, "innings_number" | "target_runs">, name: string): { text: string; start: string } {
  if (next.target_runs) return { text: `${name} need ${next.target_runs} to win.`, start: "Start the chase" };
  return isSuperOverInnings(match, next.innings_number)
    ? { text: `${name} bat first in the super over.`, start: "Start the super over" }
    : { text: `${name} bat next.`, start: "Start the next innings" };
}

/** Under "Add … as a new player": how sure it is that they are new. `twin`: somebody of nearly that name, asked about once. */
export const newPlayerWords = ({ looking, twin, failed, others, team }: { looking: boolean; twin: string | null; failed: boolean; others: boolean; team: string }) =>
  looking ? "Looking for them first"
    : twin ? `${twin} is there already. Tap again if this is somebody else.`
      : failed ? "Could not look for them. Only if they are new here."
        : others ? "Only if none of the people above is them"
          : `They join ${team}`;

/** Done without a signal, by what the phone keeps and sends by itself. */
export const SENT_LATER = "Kept on this phone, and sent when there is a signal.";

/** Why a match is given up, when it is none of the usual reasons. */
export const OTHER = "Other";

/** What goes into the result everybody reads. "Other" tells them nothing: there it is what was typed, and null until something is. */
export function whyAbandoned(reason: string | null, note: string): { reason: string; notes: string | null } | null {
  const said = note.trim();
  if (reason === OTHER) return said ? { reason: said, notes: null } : null;
  return reason ? { reason, notes: said || null } : null;
}

/** Beside what was closed before the answer. */
export const SAVING_LAST = "Still saving the last change.";

/** The server does not have it yet, or not as it was just corrected. */
export const stillSaving = (what: "ball" | "over") => `This ${what} is still being saved. Try again in a moment.`;

/** On the button of what only the server can do. */
export { NO_SIGNAL } from "~/app/matches/[id]/score/after-match";

/** As much of the live score as tells whether a ball was taken back. */
interface Score { innings_number?: number | null; last_ball_seq?: number | null }

const wentBack = (was: Score, is: Score) =>
  was.innings_number === is.innings_number
    ? (is.last_ball_seq ?? 0) < (was.last_ball_seq ?? 0)
    : (is.innings_number ?? 0) < (was.innings_number ?? 0);

/**
 * What another scorer did just now, from the live score before and after it.
 * Their balls show on the board: that they score too is said once, until they
 * have been quiet for a while (`told`: the change of theirs seen before).
 */
export function otherScorerWords({ change, was, is, told, nameOf }: {
  change: LiveLastChange; was: Score | null; is: Score; told: LiveLastChange | null; nameOf: (id: string) => string | null | undefined;
}): string | null {
  const who = change.name?.trim() || "Another scorer";
  if (change.correction) return `${who} ${describeCorrection(change.correction, nameOf)}`;
  if (was && wentBack(was, is)) return `${who} took back the last ball`;
  const since = told?.uid === change.uid ? Date.parse(change.at) - Date.parse(told.at) : Infinity;
  return since >= OTHER_SCORER_WINDOW_MS ? `${who} is scoring this match too` : null;
}

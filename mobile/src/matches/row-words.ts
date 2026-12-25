import { displayStatusOf, endWithoutWinner } from "~/lib/cricket";
import { cardDate, isLateFixture, timeOfDay } from "~/lib/dates";
import { listedAt } from "~/lib/match-groups";
import { ref, scoreFigures, type MatchSide } from "~/lib/match-lines";
import type { Match } from "~/lib/match-types";
import { bpoOf, DOWN, isLive } from "./match-words";

/** A match in a line of a list (`match-rows.tsx`), in words. */

/** Two screens of them: as many as are drawn at once inside a page that scrolls. */
export const ROWS_AT_ONCE = 20;

/** Matches under their days, days and matches in the order given. What is on now is under "Live", whenever it began. */
export function byDay(matches: readonly Match[], now = new Date()): { day: string; matches: Match[] }[] {
  const near = new Map(
    (["Yesterday", "Today", "Tomorrow"] as const).map((word, i) => [cardDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i - 1), now), word]),
  );
  const days = new Map<string, Match[]>();
  for (const match of matches) {
    const date = cardDate(listedAt(match), now);
    const day = isLive(match) ? "Live" : near.get(date) ?? (date || "No date yet");
    const listed = days.get(day);
    if (listed) listed.push(match);
    else days.set(day, [match]);
  }
  return [...days].map(([day, listed]) => ({ day, matches: listed }));
}

/** When and where, for a row that stands alone. Of a live one only where: it is now. */
export const whereOf = (match: Match): string =>
  [!isLive(match) && cardDate(listedAt(match)), match.venue?.trim()].filter(Boolean).join(", ");

export const scoreOf = (match: Match, { innings, earlier }: MatchSide): string | null =>
  innings ? scoreFigures(ref(innings, bpoOf(match), earlier)) : null;

/** What stands at the end of the row, a line or two; `strong` is what one looks for. Of a match to come also the `ground`: its first word mostly says enough. `down`: a live one's score may be old. */
export function endOf(match: Match, ground = true, down = false): { words: string; strong: boolean }[] {
  const strong = (words: string) => ({ words, strong: true });
  const quiet = (words: string) => ({ words, strong: false });
  if (isLive(match)) {
    const batting = match.innings?.find((i) => !i.is_completed);
    const now = down ? quiet(DOWN) : strong("Live");
    if (displayStatusOf(match) === "innings_break") return [now, quiet("Break")];
    return [now, ...(batting ? [quiet(`${ref(batting, bpoOf(match)).overs} ov`)] : [])];
  }
  if (match.status === "scheduled") {
    const time = timeOfDay(match.scheduled_at);
    const below = isLateFixture(match) ? "Not started" : ground && match.venue?.trim();
    return [...(time ? [strong(time)] : []), ...(below ? [quiet(below)] : [])];
  }
  // A side did not turn up: the other one, in bold, won without playing.
  if (match.status === "abandoned" && match.winning_team_id) return [strong("Awarded")];
  const even = endWithoutWinner(match);
  if (even) return [strong(even)];
  // The winner is the side in bold. "Riverside won by 12 runs (revised target)".
  const result = match.result_description ?? "";
  if (/\(super over\)/i.test(result)) return [quiet("Won in"), strong("Super Over")];
  const by = /won by (an innings and )?(\d+ \w+)/i.exec(result);
  if (by) return [quiet(by[1] ? "Innings and" : "Won by"), strong(by[2]!)];
  return [strong(/\bwon\b/i.test(result) ? "Won" : "Finished")];
}

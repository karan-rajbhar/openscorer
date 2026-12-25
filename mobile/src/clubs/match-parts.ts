import { clubSeasonOf, NO_SEASON, type SeasonSpan } from "~/lib/club-seasons";
import { cardDate } from "~/lib/dates";
import { latestFirst, listedAt } from "~/lib/match-groups";
import type { Match } from "~/lib/match-types";
import { isOverdue } from "../matches/list-parts";
import { isLive } from "../matches/match-words";

/** The matches of a club or team in the parts its page shows. No phone code: tested with the site. */

/** `newest`: the newest first. */
export function inParts(newest: readonly Match[], now = new Date()) {
  const planned = newest.filter((m) => m.status === "scheduled");
  return {
    live: newest.filter(isLive),
    /** The soonest first, those without a day last. */
    coming: planned.filter((m) => !isOverdue(m, now)).sort((a, b) => (a.scheduled_at ?? "9").localeCompare(b.scheduled_at ?? "9")),
    late: planned.filter((m) => isOverdue(m, now)),
    over: newest.filter((m) => !isLive(m) && m.status !== "scheduled").sort(latestFirst),
  };
}

/**
 * Whether the oldest match read so far is from before a season, so that
 * nothing older is of it. Not while it says itself that it is: a cup of the
 * season may have begun before its first day.
 */
export const isBefore = (oldest: Match | undefined, season: SeasonSpan | undefined): boolean =>
  Boolean(oldest && season?.start_date) && clubSeasonOf({ season_id: oldest!.season_id, date: oldest!.scheduled_at }, [{ id: season!.id, start_date: season!.start_date }]) === NO_SEASON;

/** As many as `MatchRows` draws before it asks to go on. */
const CHUNK = 20;

/** Long lists in pieces that `MatchRows` draws whole, each ended with a day, so that no day has two headings. */
export function inChunks(matches: readonly Match[], size = CHUNK): Match[][] {
  const day = (m: Match) => cardDate(listedAt(m));
  const chunks: Match[][] = [];
  let rest = [...matches];
  while (rest.length > size) {
    let cut = size;
    while (cut > 0 && day(rest[cut - 1]!) === day(rest[cut]!)) cut--;
    // One day with more than that.
    if (cut === 0) cut = size;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  return rest.length ? [...chunks, rest] : chunks;
}

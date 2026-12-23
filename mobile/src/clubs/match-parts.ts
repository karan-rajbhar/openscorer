import { cardDate, LATE_AFTER_MS } from "~/lib/dates";
import type { Match } from "~/lib/match-types";
import { isLive } from "../matches/match-words";

/** The matches of a club or team in the parts its page shows. No phone code: tested with the site. */

/** `newest`: the newest first. A fixture hours past its time without a ball is not coming any more: it stands with the results. */
export function inParts(newest: readonly Match[], now = Date.now()) {
  const coming = (m: Match) => m.status === "scheduled" && !(m.scheduled_at && now - Date.parse(m.scheduled_at) > LATE_AFTER_MS);
  return {
    live: newest.filter(isLive),
    /** The soonest first, those without a day last. */
    coming: newest.filter(coming).sort((a, b) => (a.scheduled_at ?? "9").localeCompare(b.scheduled_at ?? "9")),
    over: newest.filter((m) => !isLive(m) && !coming(m)),
  };
}

/** As many as `MatchRows` draws before it asks to go on. */
const CHUNK = 20;

/** Long lists in pieces that `MatchRows` draws whole, each ended with a day, so that no day has two headings. */
export function inChunks(matches: readonly Match[], size = CHUNK): Match[][] {
  const day = (m: Match) => cardDate(m.scheduled_at);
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

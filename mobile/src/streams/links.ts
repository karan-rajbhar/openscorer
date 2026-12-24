/** What the links of grounds show, in words. No phone code: tested from `src/lib/app-streams`. */
import type { StreamChannel } from "~/lib/overlay/channel-link";

/** The matches that are on one of the links, by id. */
export type OnLinks = Record<string, { name: string; ended: boolean }>;

type Link = Pick<StreamChannel, "match_id">;

export const whatIsOn = ({ match_id }: Link, matches: OnLinks): string =>
  match_id ? (matches[match_id]?.name ?? "A match that is gone") : "Nothing on it";

/** The other match a link would leave, if that may still be streamed: last week's stays on it until the next one comes. */
export function inTheWay({ match_id }: Link, matchId: string, matches: OnLinks): string | null {
  const other = match_id && match_id !== matchId ? matches[match_id] : undefined;
  return other && !other.ended ? other.name : null;
}

/** On the match's own page; null: it is on none of them. */
export function groundsOf(links: readonly StreamChannel[], matchId: string): string | null {
  const on = links.filter((l) => l.match_id === matchId).map((l) => l.name);
  return on.length ? `It is on ${on.join(" and ")}` : null;
}

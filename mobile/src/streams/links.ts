/** What the links of grounds show, in words. No phone code: tested from `src/lib/app-streams`. */
import type { StreamChannel } from "~/lib/overlay/channel-link";

/** `names`: of the matches that are on one of the links. */
export const whatIsOn = ({ match_id }: Pick<StreamChannel, "match_id">, names: Record<string, string>): string =>
  match_id ? (names[match_id] ?? "A match that is gone") : "Nothing on it";

/** On the match's own page; null: it is on none of them. */
export function groundsOf(links: readonly StreamChannel[], matchId: string): string | null {
  const on = links.filter((l) => l.match_id === matchId).map((l) => l.name);
  return on.length ? `It is on ${on.join(" and ")}` : null;
}

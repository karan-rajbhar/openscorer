/**
 * The match a scorer goes on to when one of a tournament is over, for the
 * site's scoring screen and the app's. Asked for a scorer only: who looks at
 * a finished match costs nothing more.
 */

import type { QueryBuilder } from "~/lib/firebase/query-builder";
import { attachMatchTeams } from "~/lib/firebase/team-snapshot";
import type {
  DbResult,
  MatchesRow,
  SourceName,
  TeamSnapshot,
} from "~/lib/firebase/types";

interface Db {
  from<T extends SourceName>(table: T): QueryBuilder<T>;
  rpc<T>(name: string, args: Record<string, unknown>): Promise<DbResult<T>>;
}

/** With its teams, as in every list; null for one that is gone. */
type NextMatch = MatchesRow & {
  team1?: TeamSnapshot | null;
  team2?: TeamSnapshot | null;
};

/** Of those to come: a scorer's own is among them on any match day. */
const MOST = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * By the time, and of two at one time the one on the same ground. One that
 * was to be played days ago, or has no time, only when there is no other.
 */
function soonest(
  matches: MatchesRow[],
  venue: string | null | undefined,
  now: number,
): MatchesRow | undefined {
  const due = matches.filter(
    (m) => m.scheduled_at && Date.parse(m.scheduled_at) > now - DAY_MS,
  );
  const first = due[0] ?? matches[0];
  const together = due.filter((m) => m.scheduled_at === first?.scheduled_at);
  return together.find((m) => m.venue === venue) ?? first;
}

/**
 * The first match of the tournament that is not begun and that `uid` may
 * score; null when there is none.
 */
export async function fetchNextMatch(
  db: Db,
  over: { tournament_id: string; venue?: string | null },
  uid: string,
  now = Date.now(),
): Promise<NextMatch | null> {
  const { data, error } = await db
    .from("matches")
    .select(
      "id, scheduled_at, venue, created_by, match_admins, team1_id, team2_id, team1_snapshot, team2_snapshot",
    )
    .eq("tournament_id", over.tournament_id)
    .eq("status", "scheduled")
    .order("scheduled_at", { ascending: true })
    .limit(MOST);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const named = (m: MatchesRow) =>
    m.created_by === uid || Boolean(m.match_admins?.includes(uid));
  let next = soonest(rows, over.venue, now);
  if (next && !named(next)) {
    // Who runs the tournament scores any of its matches, named in it or not.
    const may = await db.rpc<boolean>("is_match_admin", {
      p_match_id: next.id,
      p_user_id: uid,
    });
    if (may.error) throw new Error(may.error.message);
    if (!may.data) next = soonest(rows.filter(named), over.venue, now);
  }
  return next ? (await attachMatchTeams<NextMatch>(db, [next]))[0]! : null;
}

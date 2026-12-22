/**
 * The match lists (home, /matches, dashboard): shared by the `getMatches`
 * server action and the browser hook `useMatchesQuery`, which runs it on
 * the browser's Firestore client (matches are publicly readable), so a list
 * costs the same reads and no server request.
 */

import type { QueryBuilder } from "~/lib/firebase/query-builder";
import { attachMatchTeams } from "~/lib/firebase/team-snapshot";
import type { SourceName } from "~/lib/firebase/types";

export interface MatchListFilters {
  status?: string;
  clubId?: string;
  limit?: number;
}

/** Teams one query can name; more squads than this is nobody's Sunday. */
const MAX_TEAMS = 30;

interface MatchListClient {
  from<T extends SourceName>(table: T): QueryBuilder<T>;
}

// The competition's name comes from the snapshots (hidden from `*`): no
// tournament or club reads for a list (M2).
const COLUMNS = `
  *,
  tournament_snapshot,
  club_snapshot,
  innings(id, team_id, innings_number, total_runs, total_wickets, total_balls, total_overs, target_runs, is_completed, declared, follow_on)
`;

/**
 * A fixture stays listed this long after its start time while it has not
 * started (as "Not started"), so a match that starts late (rain, a late
 * side) is still found where people look for it (M3). Its scorers also see
 * it on Home until they start, move or cancel it.
 */
const UPCOMING_GRACE_MS = 24 * 60 * 60 * 1000;
/** Of "all": the share of the limit given to the next fixtures. */
const ALL_UPCOMING_SHARE = 0.4;
const FINISHED = ["completed", "abandoned", "cancelled"];

/**
 * One list query (indexed: `status` and `scheduled_at`, with `club_id`).
 * Fixtures soonest first, from a little before `now`, so one that never
 * started does not lead the list for good; anything else latest first.
 */
function listQuery(
  db: MatchListClient,
  status: string | readonly string[],
  clubId: string | undefined,
  limit: number,
  now: Date,
) {
  let query = db.from("matches").select(COLUMNS);
  if (clubId) query = query.eq("club_id", clubId);
  if (status === "scheduled") {
    const since = new Date(now.getTime() - UPCOMING_GRACE_MS).toISOString();
    query = query
      .eq("status", "scheduled")
      .gte("scheduled_at", since)
      .order("scheduled_at", { ascending: true });
  } else {
    query =
      typeof status === "string"
        ? query.eq("status", status)
        : query.in("status", [...status]);
    query = query.order("scheduled_at", { ascending: false });
  }
  return query.limit(limit);
}

/**
 * At most `limit` (50) matches of `status`; throws on a query error. With
 * no status ("all"): every live match (up to `limit`), the next fixtures
 * and the latest results, so neither crowds the others out.
 */
export async function fetchMatchList(
  db: MatchListClient,
  filters?: MatchListFilters,
  now = new Date(),
) {
  const limit = filters?.limit ?? 50;
  const clubId = filters?.clubId;
  const upcoming = Math.round(limit * ALL_UPCOMING_SHARE);
  const queries = filters?.status
    ? [
        listQuery(
          db,
          // "finished": abandoned and cancelled ones are results too.
          filters.status === "finished" ? FINISHED : filters.status,
          clubId,
          limit,
          now,
        ),
      ]
    : [
        listQuery(db, "live", clubId, limit, now),
        listQuery(db, "scheduled", clubId, upcoming, now),
        listQuery(db, FINISHED, clubId, limit - upcoming, now),
      ];
  const results = await Promise.all(queries);
  const rows = results.flatMap(({ data, error }) => {
    if (error) throw new Error(error.message);
    return data ?? [];
  });
  // Team names / logos come from the match's snapshot (no team reads).
  return attachMatchTeams(db, rows);
}

/** Rows of a query, or its error thrown. */
async function rowsOf<T>(
  query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

type MatchFilter = (
  query: ReturnType<typeof matchQuery>,
) => ReturnType<typeof matchQuery>;

const matchQuery = (db: MatchListClient) => db.from("matches").select(COLUMNS);

/**
 * One way a match is someone's (they score it, it is their team's): the
 * live ones, the next fixtures and the latest played, asked for apart so
 * that a season of fixtures cannot push out today's match.
 */
function mineBy(
  db: MatchListClient,
  isMine: MatchFilter,
  limit: number,
  now: Date,
) {
  const mine = () => isMine(matchQuery(db)).limit(limit);
  const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
  return Promise.all([
    rowsOf(
      mine().eq("status", "live").order("scheduled_at", { ascending: true }),
    ),
    rowsOf(
      mine()
        .eq("status", "scheduled")
        .gte("scheduled_at", at(-UPCOMING_GRACE_MS))
        .order("scheduled_at", { ascending: true }),
    ),
    // By date, whatever became of them, a day ahead too: a match played
    // before the time it was planned for is a result all the same. Not a
    // fixture that never started: no list keeps those.
    rowsOf(
      mine()
        .lte("scheduled_at", at(UPCOMING_GRACE_MS))
        .order("scheduled_at", { ascending: false }),
    ).then((rows) => rows.filter((m) => m.status !== "scheduled")),
  ]).then((lists) => lists.flat());
}

/** Those they score that were ended well before their day (called off). */
function endedAhead(
  db: MatchListClient,
  userId: string,
  limit: number,
  now: Date,
) {
  const after = new Date(now.getTime() + UPCOMING_GRACE_MS).toISOString();
  return Promise.all(
    FINISHED.map((status) =>
      rowsOf(
        matchQuery(db)
          .contains("match_admins", [userId])
          .eq("status", status)
          .gt("scheduled_at", after)
          .order("scheduled_at", { ascending: true })
          .limit(limit),
      ),
    ),
  ).then((lists) => lists.flat());
}

/**
 * The matches a person has a part in, the latest `limit` or so of each
 * kind: those they made, those they score, those of the teams whose squads
 * they are in, and those they have figures in (for a team they left).
 */
export async function fetchMyMatches(
  db: MatchListClient,
  userId: string,
  limit = 50,
  now = new Date(),
) {
  const [made, scored, ended, squads, played] = await Promise.all([
    mineBy(db, (q) => q.eq("created_by", userId), limit, now),
    mineBy(db, (q) => q.contains("match_admins", [userId]), limit, now),
    endedAhead(db, userId, limit, now),
    rowsOf(
      db
        .from("team_players")
        .select("team_id, created_at")
        .eq("user_id", userId),
    ),
    rowsOf(
      db
        .from("player_matches")
        .select("match_id")
        .eq("user_id", userId)
        .order("match_date", { ascending: false })
        .limit(limit),
    ),
  ]);
  // The squads they joined last, should they be in more than fit.
  squads.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  const teamIds = [...new Set(squads.map((r) => r.team_id))]
    .filter((id): id is string => Boolean(id))
    .slice(0, MAX_TEAMS);
  const teams = teamIds.length
    ? await Promise.all([
        mineBy(db, (q) => q.in("team1_id", teamIds), limit, now),
        mineBy(db, (q) => q.in("team2_id", teamIds), limit, now),
      ])
    : [];

  const byId = new Map(
    [made, scored, ended, ...teams].flat().map((m) => [m.id, m] as const),
  );
  const playedOnly = [...new Set(played.map((r) => r.match_id))].filter(
    (id): id is string => Boolean(id) && !byId.has(id),
  );
  if (playedOnly.length) {
    const rows = await rowsOf(matchQuery(db).in("id", playedOnly));
    for (const m of rows) byId.set(m.id, m);
  }

  // Fixtures soonest first, anything else latest first, as in every list.
  const time = (m: { scheduled_at?: string | null }) => m.scheduled_at ?? "";
  const byTime = [...byId.values()].sort((a, b) =>
    time(a).localeCompare(time(b)),
  );
  const fixtures = byTime.filter((m) => m.status === "scheduled");
  const others = byTime.filter((m) => m.status !== "scheduled").reverse();
  return attachMatchTeams(db, [...fixtures, ...others]);
}

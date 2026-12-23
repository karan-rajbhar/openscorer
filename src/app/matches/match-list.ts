/**
 * The match lists (home, /matches, dashboard): shared by the `getMatches`
 * server action and the browser hook `useMatchesQuery`, which runs it on
 * the browser's Firestore client (matches are publicly readable), so a list
 * costs the same reads and no server request.
 */

import type { QueryBuilder } from "~/lib/firebase/query-builder";
import { prefixSearch } from "~/lib/firebase/search";
import { attachMatchTeams } from "~/lib/firebase/team-snapshot";
import type { MatchesRow, SourceName } from "~/lib/firebase/types";

export interface MatchListFilters {
  status?: string;
  clubId?: string;
  limit?: number;
}

/**
 * Where a long list goes on: the time of the last match read, and how many
 * matches of that same time were. Others may start at that minute, so the
 * next part begins there again and asks for that many more: a few matches
 * come twice, none is left out.
 */
export interface Place {
  at: string;
  count: number;
}

/** Teams one query can name; more squads than this is nobody's Sunday. */
const MAX_TEAMS = 30;
/**
 * Of the fixtures a person scores that never started. The index gives the
 * oldest first: enough of them that last weekend's is there too.
 */
const MAX_NEVER_STARTED = 50;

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
/** Undated ones last, as Firestore has them: moving them costs a query. */
const LATEST_FIRST = { ascending: false, nullsFirst: false };

const hence = (ms: number, now: Date) =>
  new Date(now.getTime() + ms).toISOString();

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
  place?: Place | null,
) {
  let query = db.from("matches").select(COLUMNS);
  if (clubId) query = query.eq("club_id", clubId);
  if (status === "scheduled") {
    query = query
      .eq("status", "scheduled")
      .gte("scheduled_at", place?.at ?? hence(-UPCOMING_GRACE_MS, now))
      .order("scheduled_at", { ascending: true });
  } else {
    query =
      typeof status === "string"
        ? query.eq("status", status)
        : query.in("status", [...status]);
    if (place) query = query.lte("scheduled_at", place.at);
    query = query.order("scheduled_at", LATEST_FIRST);
  }
  return query.limit(limit + (place?.count ?? 0));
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
  return Promise.all([
    rowsOf(
      mine().eq("status", "live").order("scheduled_at", { ascending: true }),
    ),
    rowsOf(
      mine()
        .eq("status", "scheduled")
        .gte("scheduled_at", hence(-UPCOMING_GRACE_MS, now))
        .order("scheduled_at", { ascending: true }),
    ),
    // By date, whatever became of them, a day ahead too: a match played
    // before the time it was planned for is a result all the same. Not a
    // fixture that never started: no list keeps those.
    rowsOf(
      mine()
        .lte("scheduled_at", hence(UPCOMING_GRACE_MS, now))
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
  const after = hence(UPCOMING_GRACE_MS, now);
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
 * Fixtures they score that were due over a day ago and never started:
 * somebody has to start, move or cancel them, and no other list has them.
 */
const neverStarted = (db: MatchListClient, userId: string, now: Date) =>
  rowsOf(
    matchQuery(db)
      .contains("match_admins", [userId])
      .eq("status", "scheduled")
      .lt("scheduled_at", hence(-UPCOMING_GRACE_MS, now))
      .order("scheduled_at", { ascending: true })
      .limit(MAX_NEVER_STARTED),
  );

/** The teams whose squads a person is in: those they joined last, should they be in more than fit. */
export async function fetchMyTeamIds(db: MatchListClient, userId: string) {
  const squads = await rowsOf(
    db
      .from("team_players")
      .select("team_id, created_at")
      .eq("user_id", userId),
  );
  squads.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  return [...new Set(squads.map((r) => r.team_id))]
    .filter((id): id is string => Boolean(id))
    .slice(0, MAX_TEAMS);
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
  const [made, scored, ended, teamIds, played] = await Promise.all([
    mineBy(db, (q) => q.eq("created_by", userId), limit, now),
    mineBy(db, (q) => q.contains("match_admins", [userId]), limit, now),
    endedAhead(db, userId, limit, now),
    fetchMyTeamIds(db, userId),
    rowsOf(
      db
        .from("player_matches")
        .select("match_id")
        .eq("user_id", userId)
        .order("match_date", { ascending: false })
        .limit(limit),
    ),
  ]);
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

/** One match as the lists hold it (1 read); null when it is gone. */
export async function fetchListMatch(db: MatchListClient, id: string) {
  const rows = await rowsOf(matchQuery(db).eq("id", id));
  return (await attachMatchTeams(db, rows))[0] ?? null;
}

/** The matches whose title has these words, of all there are, the latest first. */
export async function searchMatchList(
  db: MatchListClient,
  words: string,
  limit: number,
) {
  const { data, error } = await prefixSearch(db, "matches", words, COLUMNS, limit);
  if (error) throw new Error(error);
  return attachMatchTeams(db, data as unknown as MatchesRow[]);
}

/** The latest results of some teams, `limit` or so. */
export async function fetchTeamResults(
  db: MatchListClient,
  teamIds: readonly string[],
  limit: number,
  now = new Date(),
) {
  if (!teamIds.length) return [];
  const sides = await Promise.all(
    (["team1_id", "team2_id"] as const).map((side) =>
      rowsOf(
        matchQuery(db)
          .in(side, teamIds.slice(0, MAX_TEAMS))
          .lte("scheduled_at", now.toISOString())
          .order("scheduled_at", LATEST_FIRST)
          .limit(limit),
      ),
    ),
  );
  const over = inTime(sides.flat()).filter((m) => FINISHED.includes(m.status ?? ""));
  return attachMatchTeams(db, over.reverse().slice(0, limit));
}

/** Each match once, by its time. */
const inTime = (rows: MatchesRow[]) =>
  [...new Map(rows.map((m) => [m.id, m])).values()].sort((a, b) =>
    (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""),
  );

const placeAt = (at: string | null | undefined, rows: MatchesRow[]): Place | null =>
  at ? { at, count: rows.filter((m) => m.scheduled_at === at).length } : null;

/**
 * A part of everybody's fixtures, soonest first, or ("finished") of all that
 * is over, latest first; and where the next part begins, null at the end.
 */
export async function fetchMatchPart(
  db: MatchListClient,
  status: "scheduled" | "finished",
  place: Place | null,
  limit: number,
  now = new Date(),
) {
  const kinds = status === "finished" ? FINISHED : status;
  const rows = await rowsOf(listQuery(db, kinds, undefined, limit, now, place));
  const full = rows.length >= limit + (place?.count ?? 0);
  return {
    matches: await attachMatchTeams(db, rows),
    next: full ? placeAt(rows.at(-1)?.scheduled_at, rows) : null,
  };
}

/**
 * The same of the matches a person has a part in: those they score or made,
 * those of their teams, and of what is over also those they have figures in.
 * Their fixtures begin with those that never started. The live ones are not
 * here: the list of live matches is short, and known.
 */
export async function fetchMyMatchPart(
  db: MatchListClient,
  { id, teamIds }: { id: string; teamIds: string[] },
  status: "scheduled" | "finished",
  place: Place | null,
  limit: number,
  now = new Date(),
) {
  const over = status === "finished";
  const asked = limit + (place?.count ?? 0);
  const from =
    place?.at ?? hence(over ? UPCOMING_GRACE_MS : -UPCOMING_GRACE_MS, now);
  const ways: MatchFilter[] = [(q) => q.contains("match_admins", [id])];
  // Whoever made a match scores it, but for old ones.
  if (over) ways.push((q) => q.eq("created_by", id));
  if (teamIds.length) {
    ways.push(
      (q) => q.in("team1_id", teamIds),
      (q) => q.in("team2_id", teamIds),
    );
  }
  const [figures, apart, ...lists] = await Promise.all([
    over
      ? rowsOf(
          db
            .from("player_matches")
            .select("match_id, match_date")
            .eq("user_id", id)
            .lte("match_date", from)
            .order("match_date", LATEST_FIRST)
            .limit(asked),
        )
      : [],
    place
      ? []
      : over
        ? endedAhead(db, id, limit, now)
        : neverStarted(db, id, now),
    ...ways.map((isMine) => {
      const mine = isMine(matchQuery(db)).limit(asked);
      return rowsOf(
        over
          ? mine.lte("scheduled_at", from).order("scheduled_at", LATEST_FIRST)
          : mine
              .eq("status", "scheduled")
              .gte("scheduled_at", from)
              .order("scheduled_at", { ascending: true }),
      );
    }),
  ]);
  // Each was read down to its own last match. Beyond the nearest of those
  // some would be missing: the next part begins there.
  const end = [
    ...lists.map((rows) => rows.map((m) => m.scheduled_at)),
    figures.map((r) => r.match_date),
  ]
    .flatMap((times) => (times.length >= asked ? (times.at(-1) ?? []) : []))
    .sort()
    .at(over ? -1 : 0);
  const known = new Set(lists.flat().map((m) => m.id));
  const left = [...new Set(figures.map((r) => r.match_id))].filter(
    (m) => !known.has(m),
  );
  if (left.length) lists.push(await rowsOf(matchQuery(db).in("id", left)));
  const rows = inTime(lists.flat());
  const part = rows.filter(
    ({ scheduled_at: at, status: is }) =>
      (!end || (over ? (at ?? "") >= end : (at ?? "") <= end)) &&
      (!over || FINISHED.includes(is ?? "")),
  );
  const all = inTime([...apart, ...part]);
  return {
    matches: await attachMatchTeams(db, over ? all.reverse() : all),
    next: placeAt(end, rows),
  };
}

/**
 * Tournament / club leaderboards from the stored accumulators (the
 * scope's LEADERBOARD_SHARDS shard documents `leaderboards/{scope}_{id}_{k}`,
 * a fixed number of reads however many players) plus the innings still
 * in play.
 *
 * The stored document counts completed innings (it follows
 * player_matches). Innings not yet completed (live matches) are folded in
 * from their innings documents, so the page shows the same figures as when
 * it read every scorecard row, at the cost of the live matches' innings.
 * The same documents bring the listed matches' innings in progress up to
 * date (their summary entries do not follow every ball, `live-innings.ts`).
 */

import {
  leaderboardFromPlayers,
  type LeaderboardData,
  type LeaderboardPlayer,
} from "~/lib/leaderboard";
import { playerDirectory } from "./directory";
import { applyFreshInnings } from "./live-innings";
import type { QueryBuilder } from "./query-builder";
import { playerMatchDocs } from "./scorecard";
import { applyPlayerMatch, emptyAcc, leaderboardShardIds } from "./stats.mjs";
import type { InningsRow, MatchesRow, TableName } from "./types";

interface LeaderboardClient {
  from<T extends TableName>(table: T): QueryBuilder<T>;
}

/** The match fields this needs (match lists already select them). */
export type ScopeMatch = Pick<MatchesRow, "id"> &
  Partial<
    Pick<MatchesRow, "team1_id" | "team2_id" | "status" | "club_side">
  > & {
    innings?:
      | ({ id?: string | null; is_completed?: boolean | null } & Record<
          string,
          unknown
        >)[]
      | null;
  };

/**
 * The scope's leaderboard. Also updates, in place, the listed live matches'
 * innings in progress from the innings it reads (see the module comment).
 */

/**
 * Bring listed live matches' scores up to date from their innings in play,
 * which the summary on a match does not follow. For a list that shows scores
 * but no leaderboard: {@link loadScopeLeaderboard} does this too.
 */
export async function freshenOpenInnings(
  db: LeaderboardClient,
  matches: readonly ScopeMatch[],
): Promise<void> {
  const open = matches.filter((m) =>
    (m.innings ?? []).some((i) => i.is_completed === false),
  );
  if (!open.length) return;
  const { data } = await db
    .from("innings")
    .select("*")
    .in(
      "match_id",
      open.map((m) => m.id),
    );
  applyFreshInnings(matches, (data ?? []) as InningsRow[]);
}

export async function loadScopeLeaderboard(
  db: LeaderboardClient,
  scope: "tournament" | "club",
  scopeId: string,
  matches: readonly ScopeMatch[],
  /** For a file: an error when something could not be read, not a board without it. */
  { whole = false } = {},
): Promise<LeaderboardData> {
  const open = matches.filter((m) =>
    (m.innings ?? []).some((i) => i.is_completed === false),
  );
  const [
    { data: shards, error },
    { data: openInnings, error: inningsError },
  ] = await Promise.all([
    db
      .from("leaderboards")
      .select("players")
      .in("id", leaderboardShardIds(scope, scopeId)),
    open.length
      ? db
          .from("innings")
          .select("*")
          .in(
            "match_id",
            open.map((m) => m.id),
          )
      : Promise.resolve({ data: [] as InningsRow[], error: null }),
  ]);
  const failed = error ?? inningsError;
  if (whole && failed) throw new Error(failed.message);
  applyFreshInnings(matches, (openInnings ?? []) as InningsRow[]);

  const players: Record<string, LeaderboardPlayer> = {};
  for (const shard of shards ?? []) {
    Object.assign(
      players,
      structuredClone(
        (shard.players ?? {}) as Record<string, LeaderboardPlayer>,
      ),
    );
  }
  const added = new Set<string>();
  // On a club board, only the club's side of a match counts (`club_side`).
  const inScope = (doc: { club_id: string | null }) =>
    scope !== "club" || doc.club_id === scopeId;
  for (const listed of open) {
    const match = scope === "club" ? { ...listed, club_id: scopeId } : listed;
    const innings = ((openInnings ?? []) as InningsRow[]).filter(
      (i) => i.match_id === match.id,
    );
    const counted = new Set(
      playerMatchDocs(match, innings, "")
        .filter(inScope)
        .map((d) => d.user_id),
    );
    const inPlay = innings
      .filter((i) => !i.is_completed)
      .map((i) => ({ ...i, is_completed: true }));
    for (const doc of playerMatchDocs(match, inPlay, "")) {
      if (!inScope(doc)) continue;
      let p = players[doc.user_id];
      if (!p) {
        p = { ...emptyAcc(), name: null, avatar_url: null };
        players[doc.user_id] = p;
        added.add(doc.user_id);
      }
      applyPlayerMatch(p, doc, 1);
      // The match is already counted for players of its completed innings.
      if (counted.has(doc.user_id)) p.m -= 1;
    }
  }
  if (added.size) {
    const names = await playerDirectory(
      db,
      open.flatMap((m) => [m.team1_id, m.team2_id]),
      added,
    );
    for (const id of added) {
      const u = names.get(id);
      players[id]!.name = u?.full_name ?? null;
      players[id]!.avatar_url = u?.avatar_url ?? null;
    }
  }
  return leaderboardFromPlayers(players);
}

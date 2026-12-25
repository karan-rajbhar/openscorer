"use server";

import { fetchMyTeamIds } from "~/app/matches/match-list";
import { blockedForPage } from "~/lib/blocks/for-page";
import { withoutTheirs, withoutThem } from "~/lib/blocks/hide";
import { prefixSearch } from "~/lib/firebase/search";
import { createServerClient } from "~/lib/firebase/server";
import type { MatchesRow } from "~/lib/firebase/types";
import { isMine } from "~/lib/listed-match";
import type { Match } from "~/lib/match-types";

export interface GlobalSearchResult {
  matches: Array<{
    id: string;
    title: string;
    status: string;
    venue: string | null;
    scheduled_at: string | null;
    actual_end_time?: string | null;
    result_description?: string | null;
    winning_team_id?: string | null;
    through?: MatchesRow["through"];
    team1_snapshot?: MatchesRow["team1_snapshot"];
    team2_snapshot?: MatchesRow["team2_snapshot"];
  }>;
  teams: Array<{
    id: string;
    name: string;
    short_name: string | null;
    logo_url?: string | null;
  }>;
  players: Array<{
    id: string;
    full_name: string;
    avatar_url: string | null;
    username: string | null;
  }>;
  clubs: Array<{
    id: string;
    name: string;
    short_name?: string | null;
    location: string | null;
    logo_url?: string | null;
  }>;
  tournaments: Array<{
    id: string;
    name: string;
    status: string | null;
    start_date?: string | null;
    end_date?: string | null;
  }>;
  /** Groups with more matches than shown (N13): the page links to them. */
  more?: Partial<Record<"matches" | "teams" | "players" | "clubs" | "tournaments", boolean>>;
}

/** Shown per group; one more is read to know whether there are others. */
const SHOWN = 5;

/**
 * Global search across 5 entities, the single entry point for the header
 * search and the /search page. Each collection is one indexed word-prefix
 * query (`search_prefixes`, see lib/firebase/search.ts) limited to 5, so a
 * search reads at most 25 documents instead of scanning every collection.
 */
export async function globalSearch(
  query: string,
): Promise<GlobalSearchResult & { error?: string }> {
  const q = query.trim();
  if (q.length < 2) {
    return { matches: [], teams: [], players: [], clubs: [], tournaments: [] };
  }

  const db = await createServerClient();
  const [matchesRes, teamsRes, playersRes, clubsRes, tournamentsRes, blocked] =
    await Promise.all([
      prefixSearch(db, "matches", q, "id, title, status, venue, scheduled_at, actual_end_time, result_description, winning_team_id, through, team1_snapshot, team2_snapshot, created_by, match_admins, team1_id, team2_id", SHOWN + 1),
      prefixSearch(db, "teams", q, "id, name, short_name, logo_url, created_by", SHOWN + 1),
      prefixSearch(db, "users", q, "id, full_name, avatar_url, username", SHOWN + 1),
      prefixSearch(db, "clubs", q, "id, name, short_name, location, logo_url, is_public, owner_id", SHOWN + 1),
      prefixSearch(db, "tournaments", q, "id, name, status, start_date, end_date, created_by", SHOWN + 1),
      blockedForPage(),
    ]);
  const cut = <T,>(rows: unknown) => ((rows ?? []) as T[]).slice(0, SHOWN);
  const over = (rows: unknown) => ((rows ?? []) as unknown[]).length > SHOWN;
  const me = blocked.size ? (await db.auth.getUser()).data.user?.id : null;
  const who = me ? { id: me, teamIds: await fetchMyTeamIds(db, me) } : null;
  const theirOwn = (m: object) => who !== null && isMine(m as Match, who);

  return {
    matches: cut<GlobalSearchResult["matches"][number]>(
      withoutTheirs(matchesRes.data, blocked, theirOwn),
    ),
    teams: cut<GlobalSearchResult["teams"][number]>(
      withoutTheirs(teamsRes.data, blocked),
    ),
    players: cut<GlobalSearchResult["players"][number]>(
      withoutThem(playersRes.data as { id: string }[], blocked),
    ),
    // A private club is for its members, who have it on their list of clubs.
    clubs: cut<GlobalSearchResult["clubs"][number]>(
      withoutTheirs(clubsRes.data, blocked).filter(
        (c) => c.is_public !== false,
      ),
    ),
    tournaments: cut<GlobalSearchResult["tournaments"][number]>(
      withoutTheirs(tournamentsRes.data, blocked),
    ),
    more: {
      matches: over(matchesRes.data),
      teams: over(teamsRes.data),
      players: over(playersRes.data),
      clubs: over(clubsRes.data),
      tournaments: over(tournamentsRes.data),
    },
  };
}

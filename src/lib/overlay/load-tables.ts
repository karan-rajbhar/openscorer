/**
 * What a match's stream shows of its tournament: the table, the leaders, the
 * next match and its players' figures. Public data (the tournament's page has
 * it), read in one place for the stream (`GET /api/overlay/match/{id}/tables`)
 * and for the control room (`getOverlaySnapshots`).
 *
 * Reads: the match, the tournament, its standings, the teams in them, the
 * leaderboard's shards (8) and the next few fixtures.
 */

import type { OverlaySnapshots } from "~/components/overlay/types";
import { loadScopeLeaderboard } from "~/lib/firebase/leaderboards";
import type { createServerClient } from "~/lib/firebase/server";
import type { RosterEntry } from "~/lib/firebase/types";
import { inTableOrder } from "~/lib/tournament-standings";
import {
  leaderboardSnapshot,
  nextFixtureSnapshot,
  overlaySnapshots,
  pointsTableSnapshot,
  seriesSnapshot,
  type FixtureInput,
  type StandingInput,
  type TeamInput,
} from "./snapshots";

type Db = Awaited<ReturnType<typeof createServerClient>>;

/** What was read; an error is no empty answer, which would be kept. */
function read<T>({ data, error }: { data: unknown; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

interface MatchOf {
  id: string;
  tournament_id: string | null;
  team1_id: string | null;
  team2_id: string | null;
}

/** Null: no such match. `tournament` false: the match is of none. Throws when something could not be read. */
export async function loadOverlayTables(
  db: Db,
  matchId: string,
): Promise<{ tournament: boolean; snapshots: OverlaySnapshots } | null> {
  const match = read<MatchOf | null>(
    await db.from("matches").select("id, tournament_id, team1_id, team2_id").eq("id", matchId).maybeSingle(),
  );
  if (!match) return null;
  const tournamentId = match.tournament_id;
  if (!tournamentId) return { tournament: false, snapshots: {} };
  const sides = [match.team1_id, match.team2_id].filter((id): id is string => !!id);

  const [tournament, standings, fixtures, leaders] = await Promise.all([
    db.from("tournaments").select("id, name").eq("id", tournamentId).maybeSingle().then(read<{ name: string } | null>),
    db.from("tournament_standings").select("*").eq("tournament_id", tournamentId).then(read<StandingInput[]>),
    db
      .from("matches")
      .select("id, title, status, scheduled_at, venue, team1_snapshot, team2_snapshot")
      .eq("tournament_id", tournamentId)
      .gte("scheduled_at", new Date().toISOString())
      .order("scheduled_at", { ascending: true })
      .limit(5)
      .then(read<FixtureInput[]>),
    loadScopeLeaderboard(db, "tournament", tournamentId, [], { whole: true }),
  ]);
  const teamIds = [...new Set([...standings.map((s) => s.team_id), ...sides].filter((id): id is string => !!id))];
  const teams = new Map(
    read<Array<TeamInput & { roster?: RosterEntry[] }>>(
      await db.from("teams").select("id, name, short_name, logo_url, roster").in("id", teamIds),
    ).map((t) => [t.id, t]),
  );
  const players = sides.flatMap((id) =>
    (teams.get(id)?.roster ?? []).map((r) => r.user?.id ?? r.user_id).filter((u): u is string => !!u),
  );

  return {
    tournament: true,
    snapshots: overlaySnapshots({
      pointsTable: pointsTableSnapshot(tournament?.name ?? "Points table", inTableOrder(standings), teams, sides),
      leaderboard: leaderboardSnapshot(leaders, "runs"),
      mostWickets: leaderboardSnapshot(leaders, "wickets"),
      nextFixture: nextFixtureSnapshot(fixtures, matchId, new Date()),
      series: seriesSnapshot(leaders, players),
    }),
  };
}

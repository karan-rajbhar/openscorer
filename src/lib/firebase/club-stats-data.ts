import "server-only";
import { cache } from "react";
import { clubStatsRows, type ClubStatsRow } from "~/lib/club-stats-export";
import type { LeaderboardData } from "~/lib/leaderboard";
import { createServerClient } from "~/lib/firebase/server";
import { loadScopeLeaderboard, type ScopeMatch } from "./leaderboards";

export interface ClubStatsExport {
  club: {
    id: string;
    name: string;
    short_name: string | null;
    logo_url: string | null;
  };
  /** The club leaderboard the tabs and the combined rows come from. */
  data: LeaderboardData;
  rows: ClubStatsRow[];
  /** Matches that count towards the figures. */
  matches: number;
}

/** A file is kept and passed on: none at all is better than one with figures missing. */
function whole<T>({
  data,
  error,
}: {
  data: T;
  error: { message: string } | null;
}): T {
  if (error) throw new Error(error.message);
  return data;
}

/**
 * The club's statistics for the downloads: the stored club leaderboard (8
 * shard reads) plus innings still in play, ranked by points. Null when
 * the club does not exist or is private to a viewer who is not a member
 * (the club page's own rule); an error when something could not be read.
 * Read once per request.
 */
export const loadClubStatsExport = cache(
  async (id: string): Promise<ClubStatsExport | null> => {
    // No id has one, and the database throws at it.
    if (id.includes("/")) return null;
    const db = await createServerClient();
    const club = whole(
      await db
        .from("clubs")
        .select("id, name, short_name, logo_url, owner_id, is_public")
        .eq("id", id)
        .maybeSingle(),
    );
    if (!club) return null;

    if (club.is_public === false) {
      const {
        data: { user },
      } = await db.auth.getUser();
      if (!user) return null;
      if (user.id !== club.owner_id) {
        const membership = whole(
          await db
            .from("club_memberships")
            .select("id")
            .eq("club_id", id)
            .eq("user_id", user.id)
            .maybeSingle(),
        );
        if (!membership) return null;
      }
    }

    const matchRows =
      whole(await db.from("matches").select("id, status").eq("club_id", id)) ??
      [];
    const live = matchRows.filter((m) => m.status === "live");
    const liveMatches =
      live.length > 0
        ? (whole(
            await db
              .from("matches")
              .select("id, team1_id, team2_id, club_side, innings(*)")
              .in(
                "id",
                live.map((m) => m.id),
              ),
          ) as unknown as ScopeMatch[])
        : [];
    const data = await loadScopeLeaderboard(db, "club", id, liveMatches, {
      whole: true,
    });
    return {
      club: {
        id: club.id,
        name: club.name,
        short_name: club.short_name ?? null,
        logo_url: club.logo_url,
      },
      data,
      rows: clubStatsRows(data),
      // Played or being played: a fixture to come has no figures here.
      matches: matchRows.filter((m) => m.status !== "scheduled").length,
    };
  },
);

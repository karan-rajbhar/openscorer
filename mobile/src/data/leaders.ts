import { useQuery } from "@tanstack/react-query";
import { callAction } from "../bridge/call-action";
import { teamsOfPlayers, type PlaysFor } from "../leaders/rankings";
import { createClient } from "~/lib/firebase/client";
import { loadScopeLeaderboard, type ScopeMatch } from "~/lib/firebase/leaderboards";
import type { LeaderboardData } from "~/lib/leaderboard";

export type Scope = "club" | "tournament";

export interface LeadersPage {
  name: string;
  /** Not a private club: its report on the site opens for anybody. */
  open: boolean;
  board: LeaderboardData;
}

/** A page that is pulled down reads these again too. */
export const leadersKey = (scope: Scope, id: string) => ["app", "leaders", scope, id] as const;

/** Null for a club this person may not see. */
const clubMembers = callAction("clubs", "getClubMembers");

/**
 * The site's client, except that a read that failed is an error. The site's
 * loader takes it for nothing there, and on a ground's signal a club with
 * years of figures would have none.
 */
function strictClient(): Pick<ReturnType<typeof createClient>, "from"> {
  const db = createClient();
  return {
    from: (table) => {
      const query = db.from(table);
      const run = query.execute.bind(query);
      query.execute = async () => {
        const answer = await run();
        if (answer.error) throw new Error(answer.error.message);
        return answer;
      };
      return query;
    },
  };
}

/**
 * Who leads in a club or tournament, by the site's own loader on the phone's
 * own client: 8 stored documents however many matches, and the innings in
 * play. Overview, Stats and the full lists share one answer.
 */
export const useLeaders = (scope: Scope, id: string) =>
  useQuery({
    queryKey: leadersKey(scope, id),
    staleTime: 2 * 60_000,
    queryFn: async (): Promise<LeadersPage | null> => {
      if (scope !== "club" && scope !== "tournament") return null;
      const db = strictClient();
      const { data: about } =
        scope === "club"
          ? await db.from("clubs").select("id, name, is_public").eq("id", id).maybeSingle()
          : await db.from("tournaments").select("id, name").eq("id", id).maybeSingle();
      if (!about) return null;
      const open = (about as { is_public?: boolean | null }).is_public !== false;
      // A private club is there for its owner and members only, as on its page.
      if (!open && !(await clubMembers(id))) return null;
      const { data: live } = await db
        .from("matches")
        .select("id, team1_id, team2_id, status, club_side, innings(id, is_completed)")
        .eq(scope === "club" ? "club_id" : "tournament_id", id)
        .eq("status", "live");
      return { name: about.name, open, board: await loadScopeLeaderboard(db, scope, id, (live ?? []) as unknown as ScopeMatch[]) };
    },
  });

type Registered = { team: Parameters<typeof teamsOfPlayers>[0][number] | null }[];

/** The team of each player of a tournament. Read beside the figures, which do not wait for it. */
export const useTeamsOfPlayers = (scope: Scope, id: string) =>
  useQuery({
    queryKey: ["app", "leaders-teams", id],
    enabled: scope === "tournament",
    staleTime: 15 * 60_000,
    queryFn: async (): Promise<Record<string, PlaysFor>> => {
      const db = strictClient();
      const [{ data }, { data: about }] = await Promise.all([
        db.from("tournament_registrations").select("id, team:teams(id, name, logo_url, roster)").eq("tournament_id", id).eq("status", "confirmed"),
        db.from("tournaments").select("id, end_date").eq("id", id).maybeSingle(),
      ]);
      return teamsOfPlayers(((data ?? []) as unknown as Registered).flatMap((r) => r.team ?? []), about?.end_date);
    },
  });

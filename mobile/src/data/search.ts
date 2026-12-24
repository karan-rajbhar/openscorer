import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { clubItem, playerItem, teamItem, tournamentItem, type ClubFound, type PlayerFound, type TeamFound, type TournamentFound } from "../search/items";
import { createClient } from "~/lib/firebase/client";
import { prefixSearch } from "~/lib/firebase/search";
import { SLOW_MS } from "./list-query";

/** Rows of each kind; one more is read to know whether there are others. */
export const SHOWN = 5;

async function find<Row>(table: "users" | "teams" | "clubs" | "tournaments", words: string, columns: string): Promise<Row[]> {
  const { data, error } = await prefixSearch(createClient(), table, words, columns, SHOWN + 1);
  // Not "nothing found".
  if (error) throw new Error(error);
  return data as unknown as Row[];
}

/** Players, teams, clubs and tournaments by name, straight from the database; off without words. What was found stays until the next answer. */
export function useNames(words: string) {
  return useQuery({
    queryKey: ["app", "search", words],
    queryFn: async () => {
      const [players, teams, clubs, tournaments] = await Promise.all([
        find<PlayerFound>("users", words, "id, full_name, username, avatar_url"),
        find<TeamFound>("teams", words, "id, name, short_name, logo_url, created_by"),
        find<ClubFound & { is_public: boolean | null }>("clubs", words, "id, name, short_name, location, logo_url, is_public, owner_id"),
        find<TournamentFound>("tournaments", words, "id, name, status, start_date, end_date, created_by"),
      ]);
      // A private club is for its members, who have it under Clubs.
      const open = clubs.filter((c) => c.is_public !== false);
      return { players: players.map(playerItem), teams: teams.map(teamItem), clubs: open.map(clubItem), tournaments: tournaments.map((t) => tournamentItem(t)) };
    },
    enabled: words !== "",
    placeholderData: keepPreviousData,
    staleTime: SLOW_MS,
    refetchOnWindowFocus: false,
  });
}

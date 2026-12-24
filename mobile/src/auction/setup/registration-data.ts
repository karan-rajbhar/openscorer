import { useQuery, useQueryClient } from "@tanstack/react-query";
import { play } from "@/bridge/haptics";
import { inTime } from "@/claims/claims";
import { SLOW_MS } from "@/data/list-query";
import { read } from "@/data/pages";
import { useSend } from "@/tournaments/send";
import { loadState } from "@/ui/load-state";
import { getAuctionRegistrations } from "~/app/tournaments/auction-actions";
import type { AuctionRegistration } from "~/lib/auction/types";
import { createClient } from "~/lib/firebase/client";
import type { PlayerSearchState } from "~/lib/hooks/usePlayerSearch";
import { lookUpPlayers } from "~/lib/player-lookup";
import { SUGGESTIONS_SHOWN, type FoundPlayer, type PlayerSearchResult } from "~/lib/player-search";
import { entryKey } from "../entry";
import { nearestFirst } from "./registration-words";

const registrationsKey = (id: string) => [...entryKey(id), "registrations"];

/** The names sent in. The server tells them to who runs the auction and to nobody else, so they are not live. */
export const useRegistrations = (id: string) =>
  useQuery({
    queryKey: registrationsKey(id),
    queryFn: async () => {
      const { data, error } = await getAuctionRegistrations(id);
      if (error !== null) throw new Error(error);
      return data;
    },
  });

/** How long a no waits for the list that explains it. */
const LOOK_MS = 8_000;

/**
 * Sends what was decided about somebody. `busy`: their id, and what it was.
 * It has a name of its own: many players going in from another page do not
 * hold it up.
 */
export function useDecide(id: string, uid: string) {
  const queries = useQueryClient();
  const { busy, send } = useSend(`${id} names`);
  const queryKey = registrationsKey(id);
  const decide = (at: AuctionRegistration, what: string, action: () => Promise<{ error: string | null }>, came: Pick<AuctionRegistration, "status" | "player_id">) => {
    const sent = async () => {
      const answer = await action();
      if (answer.error === null) return answer;
      // "Already decided", after a yes that was lost on the way: the tap before has done it, and nothing is wrong.
      await inTime(queries.refetchQueries({ queryKey }), LOOK_MS);
      const row = queries.getQueryData<AuctionRegistration[]>(queryKey)?.find((r) => r.id === at.id);
      return row?.decided_by === uid && row.status === came.status && row.player_id === came.player_id ? { error: null } : answer;
    };
    const done = () => {
      play("sent");
      // Marked here, so the next one waits for nothing. A list that is on its way does not know of it.
      void queries.cancelQueries({ queryKey });
      const updatedAt = queries.getQueryState(queryKey)?.dataUpdatedAt;
      queries.setQueryData<AuctionRegistration[]>(queryKey, (rows) => rows?.map((r) => (r.id === at.id ? { ...r, ...came, decided_by: uid, updated_at: new Date().toISOString() } : r)), { updatedAt });
      // Read again only once it is old: each time costs all the names, and sixty are decided in a row.
      void queries.refetchQueries({ queryKey, stale: true });
    };
    void send(`${at.id} ${what}`, sent, done, true);
  };
  return { busy, decide };
}

/** Three tell whether there are more than the two that are named. */
const teamsOf = async ({ id }: FoundPlayer): Promise<string[]> => {
  const rows = await read<{ team: { name: string } | null }[]>(createClient().from("team_players").select("team:teams(name)").eq("user_id", id).limit(3));
  return [...new Set((rows ?? []).flatMap((row) => row.team?.name ?? []))];
};
/** Nobody waits longer for them: a name and its matches say something too. */
const TEAMS_MS = 1_500;

/** Who on OpenScorer a name may be, likeliest first, and the first few with their teams: two of one name are told apart by those. */
export async function findPlayers(name: string, clubId: string | null): Promise<PlayerSearchResult> {
  const { players, more } = await lookUpPlayers(name, { clubId });
  const nearest = nearestFirst(name, players);
  const teams = await inTime(Promise.all(nearest.slice(0, SUGGESTIONS_SHOWN).map(teamsOf)), TEAMS_MS);
  return { players: nearest.map((p, i) => ({ ...p, teams: teams?.[i] })), more };
}

/** The same for a name sent in. It is kept, so that the next one's can be made while this one is decided about. "": nobody's. */
export function useFound(name: string, clubId: string | null): PlayerSearchState {
  const queries = useQueryClient();
  const queryKey = ["auctionSearch", name, clubId];
  const query = useQuery({ queryKey, queryFn: () => findPlayers(name, clubId), enabled: name !== "", retry: false, staleTime: SLOW_MS });
  const status = !name ? "idle" : ({ ready: "done", missing: "done", failed: "failed", loading: "searching" } as const)[loadState(query)];
  // Asked for by a tap, it begins anew and is seen to search. By itself it tries again without a word.
  return { players: [], more: false, ...query.data, status, retry: () => void queries.resetQueries({ queryKey }) };
}

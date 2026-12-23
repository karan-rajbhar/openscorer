import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryKey, type UseQueryResult } from "@tanstack/react-query";
import { useMemo } from "react";
import { getFollowingFeed } from "~/app/follows/actions";
import { fetchMatchPart, fetchMyMatchPart, fetchMyTeamIds, fetchTeamResults, searchMatchList, type Place } from "~/app/matches/match-list";
import { useAuth } from "~/lib/auth";
import { createClient } from "~/lib/firebase/client";
import { followingFeedQueryKey, followsQueryKey } from "~/lib/follows/use-follows";
import { useMatchesQuery } from "~/lib/hooks/useMatchQueries";
import type { Who } from "~/lib/listed-match";
import type { Match } from "~/lib/match-types";
import { loadState } from "../ui/load-state";

/**
 * The lists of Home and the Matches tab, read straight from the database
 * with the site's own queries. Each match shown is one read. The keys say
 * what a list holds, so that a match that is over finds its way out of the
 * one and into the other (`~/lib/listed-match`).
 */

/** After how long the page in front reads a list again (`useKeptFresh`). */
export const LIVE_MS = 30_000;
export const SLOW_MS = 5 * 60_000;
const SLOW = { staleTime: SLOW_MS, refetchOnWindowFocus: false } as const;
/** Of everybody's, in sight on Home: some more than it shows, as it tells each match once. */
const FEW = 8;
const PART = 20;

export const useLive = (on: boolean) => useMatchesQuery({ status: "live" }, { enabled: on });
/** The first of everybody's fixtures; the latest of all that is over. */
export const useSoon = (on: boolean) => useMatchesQuery({ status: "scheduled", limit: FEW }, { enabled: on });
export const useLatest = (on: boolean) => useMatchesQuery({ status: "finished", limit: FEW }, { enabled: on });

interface Part {
  matches: Match[];
  next: Place | null;
}

/** A long list, read a part at a time. */
function useParts(queryKey: QueryKey, load: (place: Place | null) => Promise<unknown>, enabled: boolean) {
  const queries = useQueryClient();
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => load(pageParam) as Promise<Part>,
    initialPageParam: null as Place | null,
    getNextPageParam: (last) => last.next,
    enabled,
    ...SLOW,
  });
  const { data } = query;
  // Where two parts meet, some matches are in both.
  const matches = useMemo(() => [...new Map(data?.pages.flatMap((p) => p.matches).map((m) => [m.id, m])).values()], [data]);
  return {
    ...query,
    matches,
    /** From the first part on: the others would cost as much again, and who pulls the page down is at its top. */
    refetch: (options?: { cancelRefetch?: boolean }) => {
      queries.setQueryData<InfiniteData<Part, Place | null>>(
        queryKey,
        (d) => d && { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) },
        { updatedAt: query.dataUpdatedAt },
      );
      return query.refetch(options);
    },
  };
}
export type Parts = ReturnType<typeof useParts>;

/** After how long one is read again. One that was read on is left alone: it would begin anew under the finger. */
export const partsMs = (q: Parts): number => ((q.data?.pages.length ?? 0) > 1 ? Infinity : SLOW_MS);

/** Everybody's fixtures, soonest first, or all that is over, latest first. */
export const useAllMatches = (status: "scheduled" | "finished", on: boolean) =>
  useParts(["matches", status, "parts"], (place) => fetchMatchPart(createClient(), status, place, PART), on);

/** The same of one's own. */
export const useMyMatches = (who: Who | null, status: "scheduled" | "finished", on: boolean) =>
  useParts(["matches", "mine", who, status], (place) => fetchMyMatchPart(createClient(), who!, status, place, PART), on && Boolean(who));

/** Who is signed in, with the teams whose squads they are in: that says which matches are theirs. */
export function useWho(on: boolean) {
  const { user } = useAuth();
  const id = user?.id;
  const teams = useQuery({ queryKey: ["app", "my-teams", id ?? ""], queryFn: () => fetchMyTeamIds(createClient(), id!), enabled: on && Boolean(id), ...SLOW });
  const { data: teamIds } = teams;
  const who = useMemo((): Who | null => (id && teamIds ? { id, teamIds } : null), [id, teamIds]);
  return { who, teams };
}

/** What somebody follows and what is next there. Only the server tells: follows are nobody else's business. */
export function useFollowing(on: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: followingFeedQueryKey(user?.id),
    queryFn: async ({ client }) => {
      const { data, error } = await getFollowingFeed();
      if (error) throw new Error(error);
      // The stars know it without asking. Not over what they know already: that may be newer.
      const stars = followsQueryKey(user?.id);
      if (data && !client.getQueryData(stars)) client.setQueryData(stars, data.targets);
      return data;
    },
    enabled: on && Boolean(user),
    ...SLOW,
  });
}

/** The latest results of some teams: on a busy weekend those of all matches would leave them out. */
export function useTeamResults(teamIds: string[], on: boolean) {
  return useQuery({
    queryKey: ["matches", "of-teams", teamIds],
    queryFn: async () => (await fetchTeamResults(createClient(), teamIds, 4)) as unknown as Match[],
    enabled: on && teamIds.length > 0,
    ...SLOW,
  });
}

/** Among all matches there are, by a word of the title; off without words. What was found stays until the next answer. */
export function useMatchSearch(words: string, length: number) {
  return useQuery({
    queryKey: ["matches", "search", words, length],
    queryFn: async () => (await searchMatchList(createClient(), words, length)) as unknown as Match[],
    enabled: words !== "",
    placeholderData: keepPreviousData,
    ...SLOW,
  });
}

/** As `loadState`. Without a network a query waits for one, for ever and without a word: that has failed too. */
export const stateOf = (q: Pick<UseQueryResult, "data" | "status" | "error" | "errorUpdateCount" | "fetchStatus">) =>
  q.data === undefined && q.fetchStatus === "paused" ? "failed" : loadState(q);

/** The same of a search. What was found for the words before is no answer to these. */
export const searchState = (q: UseQueryResult) => stateOf(q.isPlaceholderData ? { ...q, data: undefined, status: "pending" } : q);

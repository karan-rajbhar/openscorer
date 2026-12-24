"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { getMyBlocks, setBlocked } from "~/app/blocked/actions";
import { fetchMyTeamIds } from "~/app/matches/match-list";
import { useAuth } from "~/lib/auth";
import { followKey } from "~/lib/follows/store";
import { followingFeedQueryKey, followsQueryKey } from "~/lib/follows/use-follows";
import { isMine } from "~/lib/listed-match";
import type { Match } from "~/lib/match-types";
import { whyNotDone } from "~/lib/network-error";
import { withoutTheirs } from "./hide";
import { keepBlocks, keptBlocks } from "./on-device";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOBODY: ReadonlySet<string> = new Set();

const blocksQueryKey = (uid: string | undefined) => ["blocks", uid ?? ""] as const;

/**
 * Whom the signed-in person blocked, for `hide.ts`. No list waits for it: it
 * goes by the device's copy, and asks the server behind it once a day.
 */
export function useBlocked(): ReadonlySet<string> {
  const { user } = useAuth();
  const uid = user?.id;
  const { data } = useQuery({
    queryKey: blocksQueryKey(uid),
    enabled: Boolean(uid),
    queryFn: async ({ signal }) => {
      const { data: ids, error } = await getMyBlocks();
      if (error) throw new Error(error);
      if (!signal.aborted) keepBlocks(uid!, ids);
      return ids;
    },
    initialData: () => (uid ? keptBlocks(uid)?.ids : undefined),
    initialDataUpdatedAt: () => (uid ? keptBlocks(uid)?.at : undefined),
    staleTime: DAY_MS,
    refetchOnWindowFocus: false,
    retry: false,
  });
  return useMemo(() => (data?.length ? new Set(data) : NOBODY), [data]);
}

/** The same, asked again now, for the page that lists them: they may have blocked somebody on another device. */
export function useBlockedAnew(): void {
  const uid = useAuth().user?.id;
  const queries = useQueryClient();
  useBlocked();
  useEffect(() => void queries.invalidateQueries({ queryKey: blocksQueryKey(uid) }), [queries, uid]);
}

/**
 * Matches without those that blocked people made. One's own stay, whoever
 * made them. `teamIds`: the teams they are in, where a page knows those; else
 * who blocked somebody asks here (one query, the same as the app's `useWho`).
 */
export function useShownMatches(teamIds?: string[]): (matches: Match[]) => Match[] {
  const { user } = useAuth();
  const id = user?.id ?? "";
  const blocked = useBlocked();
  const { data: theirs } = useQuery({
    queryKey: ["app", "my-teams", id],
    // Loaded when it is asked: Firebase opens a store of its own as soon as it is.
    queryFn: async () => fetchMyTeamIds((await import("~/lib/firebase/client")).createClient(), id),
    enabled: Boolean(id) && blocked.size > 0 && !teamIds,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const who = { id, teamIds: teamIds ?? theirs ?? [] };
  return (matches) => withoutTheirs(matches, blocked, (m) => isMine(m, who));
}

/** Blocks somebody, or no longer: every list goes by it at once. Answers with what went wrong, or null. */
export function useSetBlocked(): (id: string, blocked: boolean) => Promise<string | null> {
  const { user } = useAuth();
  const queries = useQueryClient();
  const uid = user?.id;
  return async (id, blocked) => {
    try {
      const { data, error } = await setBlocked(id, blocked);
      if (!data || !uid) return error;
      // One that was asked for before this would bring back how it was.
      await queries.cancelQueries({ queryKey: blocksQueryKey(uid) });
      keepBlocks(uid, data);
      queries.setQueryData(blocksQueryKey(uid), data);
      const follow = followKey("player", id);
      const follows = queries.getQueryData<string[]>(followsQueryKey(uid));
      if (blocked && follows?.includes(follow)) {
        queries.setQueryData(followsQueryKey(uid), follows.filter((key) => key !== follow));
        void queries.invalidateQueries({ queryKey: followingFeedQueryKey(uid) });
      }
      return null;
    } catch (thrown) {
      return whyNotDone(thrown);
    }
  };
}

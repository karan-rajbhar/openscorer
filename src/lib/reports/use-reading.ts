"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { actOnReport, readReports, reportsWaiting } from "~/app/reports/actions";
import { useAuth } from "~/lib/auth";
import { whyNotDone } from "~/lib/network-error";
import type { ShownReport } from "./moderate";
import { keepWaiting, keptWaiting } from "./on-device";
import type { ReportAct } from "./words";

const DAY_MS = 24 * 60 * 60 * 1000;
/** For who reads them. */
const WAITING_MS = 5 * 60 * 1000;
const freshFor = (waiting: number | null | undefined) => (waiting === null ? DAY_MS : WAITING_MS);

const waitingKey = (uid: string | undefined) => ["reports", "waiting", uid ?? ""] as const;
const readKey = (uid: string | undefined) => ["reports", "read", uid ?? ""] as const;

/**
 * How many reports wait to be looked at, for the row that leads there. Null
 * for everybody who does not read them: that is asked once a day at most.
 * `on`: whether the row is in sight (all tabs of the app are drawn at once).
 */
export function useReportsWaiting(on = true) {
  const uid = useAuth().user?.id;
  const query = useQuery({
    queryKey: waitingKey(uid),
    enabled: on && Boolean(uid),
    queryFn: async () => {
      const { data: waiting, error } = await reportsWaiting();
      if (error) throw new Error(error);
      keepWaiting(uid!, waiting);
      return waiting;
    },
    initialData: () => keptWaiting(uid)?.waiting,
    initialDataUpdatedAt: () => keptWaiting(uid)?.at,
    staleTime: ({ state }) => freshFor(state.data),
    // The device remembers it, until they sign out.
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
  return { query, waiting: query.data ?? null, freshMs: freshFor(query.data) };
}

export interface Reports {
  open: ShownReport[];
  closed: ShownReport[];
}

/** The reports, and what is done about them. `given`: read with the page already. Null data: they are not theirs to read. */
export function useReports(given?: Reports) {
  const uid = useAuth().user?.id;
  const queries = useQueryClient();
  const query = useQuery<Reports | null>({
    queryKey: readKey(uid),
    enabled: Boolean(uid),
    queryFn: async () => {
      const { data, error } = await readReports();
      if (error) throw new Error(error);
      return data;
    },
    initialData: given,
    staleTime: WAITING_MS,
    // The website's page comes with them each time it is opened.
    ...(given && { gcTime: 0 }),
    // One that was dealt with stays where it is while they look at it.
    refetchOnWindowFocus: false,
  });

  const { data } = query;
  useEffect(() => {
    if (!uid || data === undefined) return;
    const waiting = data && data.open.filter((r) => r.open).length;
    keepWaiting(uid, waiting);
    queries.setQueryData(waitingKey(uid), waiting);
  }, [uid, data, queries]);

  /** Answers with what went wrong, or null. */
  const act = async (id: string, what: ReportAct): Promise<string | null> => {
    try {
      const { data: now, error } = await actOnReport(id, what);
      if (now) {
        queries.setQueryData<Reports | null>(readKey(uid), (was) => was && { ...was, open: was.open.map((r) => (r.id === id ? now : r)) });
      } else {
        void queries.invalidateQueries({ queryKey: readKey(uid) });
      }
      return error;
    } catch (thrown) {
      return whyNotDone(thrown);
    }
  };
  return { query, act };
}

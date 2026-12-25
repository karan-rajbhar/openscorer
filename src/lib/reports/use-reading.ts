"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { actOnReport, readReports, reportsWaiting } from "~/app/reports/actions";
import { useAuth } from "~/lib/auth";
import { whyNotDone } from "~/lib/network-error";
import type { ShownReport } from "./moderate";
import { keepWaiting, keptWaiting } from "./on-device";
import { doneOf } from "./shown";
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
    // Not again and again by itself, as the app has a page do: nobody waits for it.
    refetchInterval: false,
  });
  return { query, waiting: query.data ?? null, freshMs: freshFor(query.data) };
}

export interface Reports {
  open: ShownReport[];
  closed: ShownReport[];
}

/** What is being done, and about which report. */
export interface UnderWay {
  id: string;
  what: ReportAct;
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

  const [busy, setBusy] = useState<UnderWay | null>(null);
  const underWay = useRef(false);
  /** Does one thing at a time, and says how it went. */
  const act = async ({ id, picture, covered }: ShownReport, what: ReportAct): Promise<void> => {
    // Not told from what is drawn: a second tap can come before that.
    if (underWay.current) return;
    underWay.current = true;
    setBusy({ id, what });
    // There may be another picture by now, which nobody has seen.
    const looked = [picture, ...covered.map(({ link }) => link)].filter((link) => link !== null);
    const { data: now, error } = await actOnReport(id, what, looked).catch((thrown: unknown) => ({ data: null, error: whyNotDone(thrown) }));
    underWay.current = false;
    setBusy(null);
    if (now) {
      const renewed = (reports: ShownReport[]) => reports.map((r) => (r.id === id ? now : r));
      queries.setQueryData<Reports | null>(readKey(uid), (was) => was && { open: renewed(was.open), closed: renewed(was.closed) });
      toast.success(doneOf(now.done.at(-1)!));
    } else {
      // It may be done all the same, or no longer be possible.
      void queries.invalidateQueries({ queryKey: readKey(uid) });
      toast.error(error);
    }
  };
  return { query, act, busy };
}

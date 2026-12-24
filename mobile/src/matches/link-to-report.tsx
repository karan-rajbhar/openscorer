import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import { matchReport } from "@/files/app-files";
import { useAsked } from "@/links/use-asked";
import type { Match } from "~/lib/match-types";
import { openShare } from "./match-sheet-store";

/** As old as this, a match on the page may be from before its last ball. */
const OLD_MS = 10_000;
/** What is newer is waited for no longer: without a signal it never comes. */
const WAIT_MS = 5_000;

/** How the page reads its match. */
interface Read { dataUpdatedAt: number; refetch: () => Promise<{ data?: Match | null }> }

async function newest(match: Match, { dataUpdatedAt, refetch }: Read): Promise<Match> {
  if (Date.now() - dataUpdatedAt < OLD_MS) return match;
  const late = new Promise<null>((ok) => { setTimeout(() => ok(null), WAIT_MS); });
  return (await Promise.race([refetch(), late]))?.data ?? match;
}

/** On a match's page, for who came by a link to its report: the sheet that hands it out. The page may lie there since before the last ball, so it is read anew. Before the first ball there is no report. */
export function LinkToReport({ match, read }: { match: Match; read: Read }) {
  const front = useIsFocused();
  const here = useRef(false);
  useEffect(() => {
    here.current = front;
    return () => { here.current = false; };
  }, [front]);
  useAsked("report", () => void newest(match, read).then((now) => { if (here.current && matchReport(now)) openShare(now); }));
  return null;
}

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "@/bridge/toast";
import { readListsAgain } from "@/data/list-query";
import { useSending } from "@/data/use-sending";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/** Everything that shows a tournament, its teams and its matches. */
export const readAgain = (queries: QueryClient) => readListsAgain(queries, "matches", "matchDetail", "tournamentRegistrations");

/**
 * Sends the server's actions for a tournament, one at a time: `busy` says
 * which, also in a sheet that was closed and opened again, and a tap
 * meanwhile does nothing. Done, `done` comes first and then the pages are
 * read again. It is told whether who sent it is still there: if not, it may
 * say that it is done, and close or open nothing. Refused, it says why, and
 * they are read again too: what is on screen may be old. `later`: whoever
 * calls it reads them again (`readAgain`).
 *
 * `of`: what is sent for a part of the page only, a row with its own buttons.
 */
export function useSend(of?: string) {
  const queries = useQueryClient();
  const { busy, there, once } = useSending(of);
  /** What was sent from here, until the pages show it. */
  const [own, setOwn] = useState<string | null>(null);
  const on = useRef(false);
  const send = async <A extends object>(what: string, action: () => Promise<A>, done?: (answer: A, there: boolean) => unknown, later = false): Promise<void> => {
    if (on.current) return;
    const sent = await once(what, async () => {
      on.current = true;
      setOwn(what);
      const answer = await action().catch(() => ({ error: NETWORK_ERROR_MESSAGE }));
      const refused = (answer as { error?: string | null }).error;
      if (refused) toast.error(refused);
      else await done?.(answer as A, there.current);
      return { refused: Boolean(refused) };
    });
    if (!sent) return;
    const read = later && !sent.refused ? null : readAgain(queries);
    if (!sent.refused) await read;
    on.current = false;
    setOwn(null);
  };
  return { busy: own ?? busy, send };
}

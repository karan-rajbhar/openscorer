import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "@/bridge/toast";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * Sends the server's actions for a tournament, one at a time: `busy` says
 * which, and a tap meanwhile does nothing. Done, `done` comes first and then
 * the pages are read again. Refused, it says why, and they are read again
 * too: what is on screen may be old.
 */
export function useSend() {
  const queries = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  // Not told from `busy`: a second tap can come before the first is drawn.
  const on = useRef(false);
  const send = async <A extends object>(what: string, action: () => Promise<A>, done?: (answer: A) => unknown): Promise<void> => {
    if (on.current) return;
    on.current = true;
    setBusy(what);
    const answer = await action().catch(() => ({ error: NETWORK_ERROR_MESSAGE }));
    const refused = (answer as { error?: string | null }).error;
    if (refused) toast.error(refused);
    else await done?.(answer as A);
    const read = Promise.all([["matches"], ["app"], ["tournamentRegistrations"]].map((queryKey) => queries.invalidateQueries({ queryKey })));
    if (!refused) await read;
    on.current = false;
    setBusy(null);
  };
  return { busy, send };
}

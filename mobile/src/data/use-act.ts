import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "@/bridge/toast";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * Asks the server for a change: `busy` while it runs, says why it was not
 * done, and the pages read again when it was. True when done.
 */
export function useAct() {
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const act = async (ask: () => Promise<{ error?: string | null } | null | undefined>, done?: string): Promise<boolean> => {
    setBusy(true);
    const answer = await ask().catch(() => ({ error: NETWORK_ERROR_MESSAGE }));
    setBusy(false);
    if (answer?.error) {
      toast.error(answer.error);
      return false;
    }
    if (done) toast.success(done);
    void queries.invalidateQueries({ queryKey: ["app"] });
    return true;
  };
  return { act, busy };
}

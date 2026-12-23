import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "@/bridge/toast";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { useSending } from "./use-sending";

/** The app's pages, and what somebody runs: kept for minutes, for a new team or match to choose from. */
const LISTS = ["app", "myClubs", "userManagedClubs", "matchWizardData", "matchWizardScope"];

/** After a change; and after one that was not answered, as it may be there all the same. */
export const readListsAgain = (queries: QueryClient, ...more: string[]) =>
  Promise.all([...LISTS, ...more].map((list) => queries.invalidateQueries({ queryKey: [list] })));

/**
 * Asks the server for a change: `busy` while it runs, and `what` it is, also
 * for a sheet that was closed and opened again; a second tap does nothing.
 * Says why it was not done; either way the pages are read again. True when it
 * is done and who asked is still there: only then may a sheet close or turn.
 * What has to happen in any case belongs into `ask`.
 */
export function useAct() {
  const queries = useQueryClient();
  const { busy, there, once } = useSending();
  const act = async (ask: () => Promise<{ error?: string | null } | null | undefined>, done?: string, what = "act"): Promise<boolean> => {
    const changed = await once(what, async () => {
      const answer = await ask().catch(() => ({ error: NETWORK_ERROR_MESSAGE }));
      if (answer?.error) toast.error(answer.error);
      else if (done) toast.success(done);
      void readListsAgain(queries);
      return !answer?.error;
    });
    return changed === true && there.current;
  };
  return { act, busy: busy !== null, what: busy };
}

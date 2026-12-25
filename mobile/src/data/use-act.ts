import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/bridge/toast";
import { whyNotDone } from "~/lib/network-error";
import { readListsAgain } from "./list-query";
import { useSending } from "./use-sending";

/** `shareEmail`: by which somebody can sign in now. `message`: what was done, in words. */
interface Said { error?: string | null; shareEmail?: string | null; message?: string }

/** An invitation says in its own sheet what came of it, with the message to send. Closed by then, this is all they hear. */
const tellLate = ({ shareEmail, message }: Said) => {
  const words = shareEmail ? `${shareEmail} is invited. Tell them: no email is sent from here.` : message;
  if (words) toast.success(words, { duration: 6000 });
};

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
  const act = async (ask: () => Promise<Said | null | undefined>, done?: string, what = "act"): Promise<boolean> => {
    const changed = await once(what, async () => {
      const answer = await ask().catch((e): Said => ({ error: whyNotDone(e) }));
      if (answer?.error) toast.error(answer.error);
      else if (done) toast.success(done);
      else if (answer && !there.current) tellLate(answer);
      void readListsAgain(queries);
      return !answer?.error;
    });
    return changed === true && there.current;
  };
  return { act, busy: busy !== null, what: busy };
}

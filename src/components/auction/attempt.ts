import { toast } from "sonner";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/** What the auction's server actions answer. */
export type Result<T> =
  | { data: T; error: null }
  | { data: null; error: string };

/**
 * Runs a server action and answers its data, or null after a toast saying
 * why not: the action's own refusal as it came, or that the server could
 * not be reached.
 */
export async function attempt<T>(
  work: () => Promise<Result<T>>,
): Promise<T | null> {
  try {
    const result = await work();
    if (result.error !== null) {
      toast.error(result.error);
      return null;
    }
    return result.data;
  } catch {
    toast.error(NETWORK_ERROR_MESSAGE);
    return null;
  }
}

import "server-only";
import { after } from "next/server";

/**
 * Runs `work` once the response is sent, so nobody waits for it; what it
 * follows never fails for it.
 */
export function afterResponse(what: string, work: () => Promise<unknown>): void {
  const run = async () => {
    try {
      await work();
    } catch (err) {
      console.error(`${what} failed:`, err);
    }
  };
  try {
    after(run);
  } catch {
    // Outside a request (scripts): run now, unawaited.
    void run();
  }
}

/**
 * Calls a server action that may get no answer (no signal at the ground):
 * a network failure becomes an error the scorer can read, not a silent
 * rejection that leaves a dialog waiting.
 */
export async function callServer<T extends { error?: string | null }>(
  run: () => Promise<T>,
): Promise<T | { error: string }> {
  try {
    return await run();
  } catch {
    return { error: "No connection: nothing was saved. Try again." };
  }
}

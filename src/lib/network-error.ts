/**
 * Shown when a request to the server fails without an answer (offline, a
 * dropped connection, or a deploy that replaced the server action).
 */
export const NETWORK_ERROR_MESSAGE = "Could not reach the server. Try again.";

/**
 * What the app says of an action that was not done, by what it threw. On the
 * day of a release the app is there some minutes before the site: what the
 * server does not know yet (`mobile/src/bridge/call-action.ts`) is no bad line.
 */
export const whyNotDone = (thrown: unknown): string =>
  thrown instanceof Error && /: (unknown_action|HTTP 404)$/.test(thrown.message)
    ? "The server does not know this yet. Try again in a few minutes."
    : NETWORK_ERROR_MESSAGE;

interface Loading { data: unknown; status: "pending" | "error" | "success"; errorUpdateCount: number; error?: unknown; fetchStatus?: "fetching" | "paused" | "idle" }

const wordsOf = (error: unknown): string => {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return `${typeof code === "string" ? code : ""} ${typeof message === "string" ? message : String(error)}`;
};

/** The server answered: there is no such thing. */
const isMissing = (error: unknown): boolean => /not found|invalid match id|\(or no\) rows|PGRST116/i.test(wordsOf(error));

/** No answer came. "fetch failed" is how Expo begins whatever the phone has to say about that. */
const isConnection = (error: unknown): boolean =>
  (typeof navigator !== "undefined" && navigator.onLine === false) ||
  /network|fetch failed|failed to fetch|could not reach|unreachable|abort|timed? ?out|offline|unavailable/i.test(wordsOf(error));

/** Neither their signal nor a dead link: something we have to mend. */
export const isOurFault = (error: unknown): boolean => Boolean(error) && !isMissing(error) && !isConnection(error);

/** Said to who is waiting for the page. A phone with four bars is not told to check them. */
export const whyFailed = (error: unknown): string =>
  isOurFault(error) ? "This is a mistake on our side, not your connection. Try again in a while." : "Check your connection and try again.";

/**
 * What a page about one query shows. A page that failed keeps saying so while
 * it tries again by itself, instead of turning to its loading look each time.
 * "paused": there is no connection, and it goes on once there is one.
 */
export function loadState(q: Loading): "ready" | "missing" | "failed" | "loading" {
  if (q.data !== undefined && q.data !== null) return "ready";
  if (q.status === "success" || (q.error && isMissing(q.error))) return "missing";
  return q.errorUpdateCount > 0 || q.fetchStatus === "paused" ? "failed" : "loading";
}

/** A page with nothing to show tries again by itself, less and less often. */
export const retryEvery = (q: Loading): number | false =>
  loadState(q) === "failed" && q.errorUpdateCount > 0 ? Math.min(5_000 * q.errorUpdateCount, 30_000) : false;

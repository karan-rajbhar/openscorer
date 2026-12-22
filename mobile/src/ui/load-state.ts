interface Loading { data: unknown; status: "pending" | "error" | "success"; errorUpdateCount: number }

/**
 * What a page about one query shows. A page that failed keeps saying so while
 * it tries again by itself, instead of turning to its loading look each time.
 */
export function loadState(q: Loading): "ready" | "missing" | "failed" | "loading" {
  if (q.data !== undefined && q.data !== null) return "ready";
  if (q.status === "success") return "missing";
  return q.errorUpdateCount > 0 ? "failed" : "loading";
}

/** A page with nothing to show tries again by itself, less and less often. */
export const retryEvery = (q: Loading): number | false =>
  loadState(q) === "failed" ? Math.min(5_000 * q.errorUpdateCount, 30_000) : false;

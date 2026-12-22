/**
 * A list of matches split the way fixture pages show them: live, upcoming,
 * results, and no result (abandoned or cancelled: they count in the points
 * table's NR column, so they stay listed with their reason).
 */
export function matchGroupsOf<T extends { status: string | null }>(
  matches: readonly T[],
) {
  return {
    live: matches.filter((m) => m.status === "live"),
    upcoming: matches.filter((m) => m.status === "scheduled"),
    results: matches.filter((m) => m.status === "completed"),
    noResult: matches.filter(
      (m) => m.status === "abandoned" || m.status === "cancelled",
    ),
  };
}

/**
 * Whether a match belongs under a status filter: "all", "live", "scheduled"
 * or "completed" (Results: all that is over, an abandoned or cancelled one
 * too, which would otherwise be listed under "all" and no other choice).
 */
export function fitsStatus(status: string | null, filter: string): boolean {
  if (filter === "all") return true;
  if (filter === "completed") return status !== "live" && status !== "scheduled";
  return status === filter;
}

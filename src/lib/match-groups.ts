/**
 * A list of matches split the way fixture pages show them: live, upcoming,
 * results, and no result (abandoned or cancelled: they count in the points
 * table's NR column, so they stay listed with their reason). One that was
 * awarded is stored as abandoned too, but a side won it: a result.
 */
export function matchGroupsOf<
  T extends { status: string | null; winning_team_id?: string | null },
>(matches: readonly T[]) {
  const awarded = (m: T) => m.status === "abandoned" && !!m.winning_team_id;
  return {
    live: matches.filter((m) => m.status === "live"),
    upcoming: matches.filter((m) => m.status === "scheduled"),
    results: matches.filter((m) => m.status === "completed" || awarded(m)),
    noResult: matches.filter(
      (m) =>
        (m.status === "abandoned" && !awarded(m)) || m.status === "cancelled",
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

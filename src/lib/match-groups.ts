import { pitchOf } from "./timetable";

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

interface Listed {
  status: string | null;
  scheduled_at?: string | null;
  actual_end_time?: string | null;
}

/**
 * The time a match is listed under: the one it is planned for. One that was
 * over before that (awarded, called off, played early) goes by when it was:
 * no result belongs under a day to come.
 */
export function listedAt({
  status,
  scheduled_at: planned = null,
  actual_end_time: ended,
}: Listed): string | null {
  const ahead =
    planned && ended && Date.parse(ended) < Date.parse(planned);
  return ahead && fitsStatus(status, "completed") ? ended : planned;
}

/**
 * The order of a list, the latest first. One without a day comes before all
 * while it is still to be played, and after all once it is over.
 */
export const latestFirst = (a: Listed, b: Listed): number =>
  place(b).localeCompare(place(a));
const place = (m: Listed) =>
  listedAt(m) ?? (fitsStatus(m.status, "completed") ? "" : "9999");

/** The same list, with those that begin at the same time in the order of their pitches. */
export function byPitch<
  T extends { scheduled_at?: string | null; venue?: string | null },
>(matches: readonly T[]): T[] {
  const turn = new Map<T["scheduled_at"], number>();
  for (const { scheduled_at } of matches)
    if (!turn.has(scheduled_at)) turn.set(scheduled_at, turn.size);
  return [...matches].sort(
    (a, b) =>
      turn.get(a.scheduled_at)! - turn.get(b.scheduled_at)! ||
      (pitchOf(a.venue) ?? 0) - (pitchOf(b.venue) ?? 0),
  );
}

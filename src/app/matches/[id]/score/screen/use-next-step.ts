import { useNextMatchQuery } from "~/lib/hooks/useMatchQueries";
import { againPath, againWords, NO_SIGNAL, whenNext } from "../after-match";
import type { LoadedScreen } from "./use-scoring-screen";

/** The one row for what a scorer goes on to. */
export interface NextStep {
  kind: "match" | "table" | "again";
  title: string;
  note: string | null;
  /** Where a tap leads; null while that is not known, or without a signal. */
  path: string | null;
  busy?: boolean;
  /** It did not load: a tap asks once more. */
  retry?: () => void;
}

/**
 * What comes after a match that is over, for its scorer: the next one of the
 * tournament or, when none is left, the points table; else the same two teams
 * again. Shared by the site's scoring screen and the app's. Null for anybody
 * else, and nothing is read for them. `inFront`: the app keeps this page
 * under those opened from it, where it asks nothing.
 */
export function useNextStep(
  s: Pick<LoadedScreen, "match" | "isScorer" | "isOffline" | "user">,
  inFront = true,
): NextStep | null {
  const { match, isScorer, isOffline } = s;
  const { id, venue } = match;
  const over = match.status === "completed" || match.status === "abandoned";
  const cup = (isScorer && over && match.tournament_id) || null;
  const next = useNextMatchQuery(
    cup ? { id, tournament_id: cup, venue } : null,
    s.user?.id,
    inFront,
  );
  if (!isScorer || !over) return null;

  const to = (
    kind: NextStep["kind"],
    title: string,
    note: string | null,
    path: string | null,
  ): NextStep =>
    isOffline
      ? { kind, title, note: NO_SIGNAL, path: null }
      : { kind, title, note, path };
  if (!cup) return to("again", "Play again", againWords(match), againPath(id));
  if (next.data) {
    const { team1, team2 } = next.data;
    return to(
      "match",
      `Next: ${team1?.name ?? "Team 1"} v ${team2?.name ?? "Team 2"}`,
      whenNext(next.data, venue),
      `/matches/${next.data.id}/score`,
    );
  }
  if (next.data === null) {
    return to("table", "Points table", null, `/tournaments/${cup}?tab=standings`);
  }
  if (next.isError && !next.isFetching && !isOffline) {
    return {
      ...to("match", "Next match", "It did not load. Tap to try again.", null),
      retry: () => void next.refetch(),
    };
  }
  return {
    ...to("match", "Next match", "Looking for it", null),
    ...(!isOffline && { busy: true }),
  };
}

import { useInfiniteQuery, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { createClient } from "~/lib/firebase/client";
import type { KeysetCursor } from "~/lib/keyset";
import type { Match } from "~/lib/match-types";
import { MATCH_COLUMNS, newestFirst, readMatches } from "./pages";

/** Where a query goes on from; null: it has given all it has. */
type From = (Pick<KeysetCursor, "id"> & { value: string | null }) | null;
interface MatchPage {
  matches: Match[];
  next: From[] | null;
}

/** Read at a time; of a team, half as many of each side. */
const PAGE = 20;
/** The first page has as many that are not still to come: a team's form is its last five. */
const PLAYED = 5;
const dateOf = (m: Match) => String(m.scheduled_at ?? "");

/** The newest matches of each side that are not read yet. A team is on either side of a match, and no query asks for both. */
async function readPage(sides: readonly string[], id: string, from: readonly (From | undefined)[]): Promise<MatchPage> {
  const size = PAGE / sides.length;
  const rows = await Promise.all(
    sides.map((side, i) =>
      from[i] === null
        ? []
        : readMatches(createClient().from("matches").select(`season_id, ${MATCH_COLUMNS}`).eq(side, id).order("scheduled_at", { ascending: false }).keyset(from[i] ?? null).limit(size)),
    ),
  );
  const next = rows.map((r): From => (r.length < size ? null : { value: r.at(-1)!.scheduled_at ?? null, id: r.at(-1)!.id }));
  return { matches: rows.flat(), next: next.some(Boolean) ? next : null };
}

/** The first page goes on past the fixtures, however long their list: the next match is among them, and so are the latest results. */
async function readFirst(sides: readonly string[], id: string): Promise<MatchPage> {
  let page = await readPage(sides, id, []);
  while (page.next && matchesSoFar([page]).filter((m) => m.status !== "scheduled").length < PLAYED) {
    const more = await readPage(sides, id, page.next);
    page = { matches: [...page.matches, ...more.matches], next: more.next };
  }
  return page;
}

/**
 * What has been read, newest first, each match once. Older than what one of
 * the sides has got to is held back: its own matches of that time are still
 * to come, and would push themselves in between.
 */
export function matchesSoFar(pages: readonly MatchPage[]): Match[] {
  const last = pages.at(-1)?.next;
  const reached = (last ?? []).reduce((date, from) => (from && (from.value ?? "") > date ? (from.value ?? "") : date), "");
  return newestFirst(pages.flatMap((p) => p.matches)).filter((m) => !last || dateOf(m) >= reached);
}

export const matchPages = (of: "club" | "team", id: string) => {
  const sides = of === "club" ? ["club_id"] : ["team1_id", "team2_id"];
  return {
    // Not under "app", which is read again for every member, player or season that changes: none of them changes a match.
    queryKey: ["matches", of, id],
    queryFn: ({ pageParam }: { pageParam: From[] | null }) => (pageParam ? readPage(sides, id, pageParam) : readFirst(sides, id)),
    initialPageParam: null as From[] | null,
    getNextPageParam: (page: MatchPage) => page.next,
    /** One that was read on is left alone (as by `partsMs`): all its pages would be read again whenever the app comes back. */
    staleTime: ({ state: { data } }: { state: { data?: { pages: unknown[] } } }) => ((data?.pages.length ?? 0) > 1 ? Infinity : 30_000),
  };
};

/** Pulled down: all about this club or team anew. Its matches from the first page on: the others would cost as much again, and who pulls is at the top. */
export function readAgain(queries: QueryClient, of: "club" | "team", id: string): Promise<void> {
  queries.setQueryData<InfiniteData<MatchPage>>(matchPages(of, id).queryKey, (d) => d && { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) });
  return queries.invalidateQueries({ predicate: ({ queryKey }) => queryKey.includes(id) });
}

/** All matches of a club or team, the newest first and older ones on request. */
export function useMatchPages(of: "club" | "team", id: string) {
  const query = useInfiniteQuery(matchPages(of, id));
  return { query, matches: matchesSoFar(query.data?.pages ?? []), all: !query.hasNextPage };
}

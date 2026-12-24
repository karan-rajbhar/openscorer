import { keepPreviousData, useInfiniteQuery, useQueryClient, type InfiniteData, type QueryClient, type QueryKey, type UseInfiniteQueryResult } from "@tanstack/react-query";

/** The app's pages, and what somebody runs: kept for minutes, for a new team or match to choose from. */
const LISTS = ["app", "myClubs", "userManagedClubs", "matchWizardData", "matchWizardScope"];

/** After a change; and after one that was not answered, as it may be there all the same. */
export const readListsAgain = (queries: QueryClient, ...more: string[]) =>
  Promise.all([...LISTS, ...more].map((list) => queries.invalidateQueries({ queryKey: [list] })));

/** After a name or a picture was changed here: whatever shows it, and that is also the match that lies open under this page. */
export const readNamesAgain = (queries: QueryClient) => readListsAgain(queries, "matches", "matchDetail", "matchBallLog");

/** After how long the page in front reads a list again that nobody scores in (`useKeptFresh`). */
export const SLOW_MS = 5 * 60_000;
/** Such a list: only the page in front reads it again. */
export const SLOW = { staleTime: SLOW_MS, refetchOnWindowFocus: false } as const;

const isReadOn = (data?: { pages: unknown[] }): boolean => (data?.pages.length ?? 0) > 1;

/** After how long one is read again. One that was read on is left alone for longer: it begins anew under the finger. */
export const partsMs = (list: { data?: { pages: unknown[] } }): number => (isReadOn(list.data) ? 60 * 60_000 : SLOW_MS);

/** The next part, after a refresh that is on its way: it would end that, and its news would be lost. */
export async function nextPart(list: Pick<UseInfiniteQueryResult, "isRefetching" | "refetch" | "fetchNextPage">): Promise<unknown> {
  if (list.isRefetching) await list.refetch({ cancelRefetch: false });
  // Asked for twice meanwhile, it is read once.
  return list.fetchNextPage({ cancelRefetch: false });
}

interface LongList {
  enabled: boolean;
  /** What was shown stays until the answer to other words is there. */
  placeholderData?: typeof keepPreviousData;
}

/** A long list, read a part at a time. `load`: the part from a place on, null at the start. */
export function useLongList<Place, Part extends { next: Place | null }>(queryKey: QueryKey, load: (place: Place | null) => Promise<Part>, more: LongList) {
  const queries = useQueryClient();
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => load(pageParam as Place | null),
    initialPageParam: null as Place | null,
    getNextPageParam: (last) => last.next,
    ...more,
    ...SLOW,
    // By itself it would read every part again. Once read on, only `refetch` below does it.
    staleTime: (q) => (isReadOn(q.state.data) ? Infinity : SLOW_MS),
  });
  return {
    ...query,
    fetchNextPage: () => nextPart(query),
    /** From the first part on: the others would cost as much again, and who pulls the page down is at its top. */
    refetch: (options?: { cancelRefetch?: boolean }) => {
      // Nothing would come, and what was read on would be gone.
      if (!navigator.onLine) return Promise.resolve(query);
      queries.setQueryData<InfiniteData<Part, Place | null>>(
        queryKey,
        (d) => d && { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) },
        { updatedAt: query.dataUpdatedAt },
      );
      return query.refetch(options);
    },
  };
}

/** One page of a list by name. `cut`: more were found than are given. */
export interface Listed<R> {
  rows: R[];
  next: string | null;
  cut: boolean;
}

/** Those there are, or those with these words in their name. */
export const useNames = <R>(what: string, words: string, load: (after: string | null) => Promise<Listed<R>>, enabled = true) =>
  useLongList(["app", what, words], load, { enabled, placeholderData: keepPreviousData });

/** One page of a list by name. `cut`: more were found than are given. */
export interface Listed<R> {
  rows: R[];
  next: string | null;
  cut: boolean;
}

/** A long list read page by page. What was shown stays until the answer to other words is there. */
export const listQuery = <R>(what: string, words: string, load: (after: string | null) => Promise<Listed<R>>) => ({
  queryKey: ["app", what, words],
  queryFn: ({ pageParam }: { pageParam: string | null }) => load(pageParam),
  initialPageParam: null as string | null,
  getNextPageParam: (page: Listed<R>) => page.next,
  placeholderData: <D>(before: D | undefined) => before,
  staleTime: 5 * 60_000,
});

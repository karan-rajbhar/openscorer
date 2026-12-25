import type { UseQueryResult } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import { useEffect, type ReactNode } from "react";
import type { Item } from "@/search/items";
import { forgetGone, renewOpened } from "@/search/opened";
import { loadState } from "./load-state";
import { Screen, usePull } from "./screen";
import { Bone, CouldNotLoad, Empty } from "./states";

type Query<D> = Pick<UseQueryResult<D | null>, "data" | "status" | "error" | "errorUpdateCount" | "fetchStatus"> & { refetch: () => Promise<unknown> };

/** A page about one thing: loading, missing, failed, or there. `whole`: what is there is a page of its own (`TabbedPage`). `asItem`: how the search lists it, for what was opened from there under an older name or photo. */
export function Detail<D>({ query, what, icon, whole = false, asItem, children }: { query: Query<D>; what: string; icon: LucideIcon; whole?: boolean; asItem?: (data: D) => Item | null; children: (data: D) => ReactNode }) {
  const pull = usePull(query.refetch);
  const state = loadState(query);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const gone = state === "missing" ? id : undefined;
  useEffect(() => {
    if (gone) forgetGone(gone);
  }, [gone]);
  const { data } = query;
  useEffect(() => {
    const item = data && asItem?.(data);
    if (item) renewOpened(item);
  }, [data, asItem]);
  if (whole && query.data) return children(query.data);
  return (
    <Screen refreshControl={pull}>
      {/* What stood there was for the thing that is gone, and stays by itself. */}
      {state === "missing" ? <Stack.Screen options={{ headerRight: undefined }} /> : null}
      {query.data ? children(query.data)
        : state === "loading" ? <><Bone height={76} /><Bone height={150} /><Bone height={150} /></>
        : state === "failed" ? <CouldNotLoad what={what} error={query.error} onRetry={() => void query.refetch()} />
        : <Empty icon={icon} title={`This ${what} does not exist`} note="It may have been removed." />}
    </Screen>
  );
}

import type { UseQueryResult } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import { useEffect, type ReactNode } from "react";
import { forgetGone } from "@/search/opened";
import { loadState } from "./load-state";
import { Screen, usePull } from "./screen";
import { Bone, CouldNotLoad, Empty } from "./states";

type Query<D> = Pick<UseQueryResult<D | null>, "data" | "status" | "error" | "errorUpdateCount" | "fetchStatus"> & { refetch: () => Promise<unknown> };

/** A page about one thing: loading, missing, failed, or there. `whole`: what is there is a page of its own (`TabbedPage`). */
export function Detail<D>({ query, what, icon, whole = false, children }: { query: Query<D>; what: string; icon: LucideIcon; whole?: boolean; children: (data: D) => ReactNode }) {
  const pull = usePull(query.refetch);
  const state = loadState(query);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const gone = state === "missing" ? id : undefined;
  useEffect(() => {
    if (gone) forgetGone(gone);
  }, [gone]);
  if (whole && query.data) return children(query.data);
  return (
    <Screen refreshControl={pull}>
      {query.data ? children(query.data)
        : state === "loading" ? <><Bone height={76} /><Bone height={150} /><Bone height={150} /></>
        : state === "failed" ? <CouldNotLoad what={what} error={query.error} onRetry={() => void query.refetch()} />
        : <Empty icon={icon} title={`This ${what} does not exist`} note="It may have been removed." />}
    </Screen>
  );
}

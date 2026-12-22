import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Screen, usePull } from "./screen";
import { Bone, CouldNotLoad, Empty } from "./states";

interface Query<D> { data: D | null | undefined; isLoading: boolean; error: unknown; refetch: () => Promise<unknown> }

/** A page about one thing: loading, missing, failed, or there. */
export function Detail<D>({ query, what, icon, children }: { query: Query<D>; what: string; icon: LucideIcon; children: (data: D) => ReactNode }) {
  const pull = usePull(query.refetch);
  return (
    <Screen refreshControl={pull}>
      {query.data ? children(query.data)
        : query.isLoading ? <><Bone height={76} /><Bone height={150} /><Bone height={150} /></>
        : query.error ? <CouldNotLoad what={what} onRetry={() => void query.refetch()} />
        : <Empty icon={icon} title={`This ${what} does not exist`} note="It may have been removed." />}
    </Screen>
  );
}

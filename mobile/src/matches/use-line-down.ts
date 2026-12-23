import { useSyncExternalStore } from "react";
import { useLiveState } from "~/lib/hooks/useLiveState";
import type { Match } from "~/lib/match-types";
import { lineDown, watchLine } from "./line";

const never = () => () => undefined;

/** Whether what a page shows of a live match may be old by now. Asks only while the page is in `front`. */
export function useLineDown(match: Match, front: boolean): boolean {
  const id = front && match.status === "live" ? match.id : null;
  const { status, loaded } = useLiveState(id);
  const down = useSyncExternalStore(id ? watchLine : never, lineDown);
  return id !== null && (down || (loaded && (status === "connecting" || status === "error")));
}

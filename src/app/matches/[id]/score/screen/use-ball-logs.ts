import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { getPendingActions, type QueuedAction } from "~/lib/offline-queue";
import { getMatchBallLog } from "../../../queries";
import type { LoggedBall } from "../ball-correction";
import { isCorrection, withCorrections } from "../saving/corrections";

/** Every read of a match's ball log is kept under this. */
export const ballLogsOf = (matchId: string) =>
  ["scoringBallLog", matchId] as const;

/**
 * Reads the match's ball log. An earlier read stands in while it is read
 * again, for as long as there is no signal, and when nobody says that it
 * changed: so what is corrected here goes into it once the server has it
 * (`onSaved`), or the ball would show its old runs, and get them back.
 */
export function useBallLogs(matchId: string) {
  const queryClient = useQueryClient();
  const saved = useRef<QueuedAction[]>([]);
  const fetchBallLog = useCallback(async (): Promise<LoggedBall[]> => {
    const before = saved.current.length;
    const res = await getMatchBallLog(matchId);
    if (res.error) throw new Error(res.error);
    // What was corrected while it was read may not be in it.
    return withCorrections(
      (res.data ?? []) as unknown as LoggedBall[],
      saved.current.slice(before),
    );
  }, [matchId]);
  const onSaved = useCallback(
    (action: QueuedAction) => {
      if (!isCorrection(action)) return;
      saved.current.push(action);
      for (const { queryKey, state } of queryClient
        .getQueryCache()
        .findAll({ queryKey: ballLogsOf(matchId) })) {
        if (!state.data) continue;
        // As old as it was: the newest one stands in.
        queryClient.setQueryData(
          queryKey,
          withCorrections(state.data as LoggedBall[], [action]),
          { updatedAt: state.dataUpdatedAt },
        );
        // Read since it was made, it can have held it already, and what was
        // corrected after it.
        if (state.dataUpdatedAt > action.enqueuedAt)
          void queryClient.invalidateQueries({ queryKey, exact: true });
      }
    },
    [queryClient, matchId],
  );
  // What is still queued is sent without this screen too, and they would not
  // hear of it.
  useEffect(
    () => () => {
      if (getPendingActions(matchId).some(isCorrection))
        queryClient.removeQueries({ queryKey: ballLogsOf(matchId) });
    },
    [queryClient, matchId],
  );
  return { fetchBallLog, onSaved };
}

import { loadState } from "@/ui/load-state";
import { useAuth } from "~/lib/auth";
import { useCanProduceOverlayQuery, useMatchAdminQuery } from "~/lib/hooks/useMatchQueries";

/** Whether this person runs the graphics of a match: those who score it do, and its streamers. */
export function useRuns(matchId: string) {
  const { user, loading } = useAuth();
  const scorer = useMatchAdminQuery(matchId, user?.id);
  const streamer = useCanProduceOverlayQuery(matchId, user?.id, scorer.data === false);
  const asked = scorer.data === false ? streamer : scorer;
  return {
    scores: scorer.data === true,
    may: asked.data === true,
    /** The question that decides it, to ask again. */
    asked,
    state: user ? loadState(asked) : loading ? "loading" as const : "ready" as const,
  };
}

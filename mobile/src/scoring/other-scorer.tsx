import { useEffect, useRef } from "react";
import { toast } from "@/bridge/toast";
import { otherScorerChange } from "~/app/matches/[id]/score/other-scorer";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useLiveState, type LiveLastChange } from "~/lib/hooks/useLiveState";
import { otherScorerWords } from "./words";

/** The change seen last in each match: opening the page again does not tell it again. */
const told = new Map<string, LiveLastChange>();

/** Somebody else scores this match on another phone: what they just did, in one line for some seconds. */
export function useOtherScorer({ matchId, user, battingTeamPlayers, bowlingTeamPlayers }: LoadedScreen) {
  const { state, lastChange } = useLiveState(matchId);
  const before = useRef<typeof state>(null);
  useEffect(() => {
    const was = before.current;
    before.current = state;
    const change = otherScorerChange(lastChange, user?.id, Date.now());
    const seen = told.get(matchId) ?? null;
    if (!change || !state || change.at === seen?.at) return;
    const nameOf = (id: string) => [...battingTeamPlayers, ...bowlingTeamPlayers].find((p) => p.user_id === id)?.user?.full_name;
    const text = otherScorerWords({ change, was, is: state, told: seen, nameOf });
    told.set(matchId, change);
    if (text) toast.info(text, { id: "other-scorer", duration: 6000 });
  }, [matchId, state, lastChange, user?.id, battingTeamPlayers, bowlingTeamPlayers]);
}

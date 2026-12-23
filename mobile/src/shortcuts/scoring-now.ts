import { useEffect } from "react";
import { AppState } from "react-native";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { useScoringScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { createClient } from "~/lib/firebase/client";
import { isOn, scoringOf, without, type Scoring } from "./choose";

/** Kept over a restart: the shortcut on the icon is there after one too. */
const useStore = create<{ scoring: Scoring | null }>()(
  persist(() => ({ scoring: null as Scoring | null }), { name: "openscorer-scoring-now", storage: createJSONStorage(() => localStorage) }),
);

export const useScoringNow = () => useStore((s) => s.scoring);

/** It is over, or deleted here: neither Home nor the icon leads back to it. */
export function forgetScoring(matchId: string): void {
  useStore.setState(({ scoring }) => ({ scoring: without(scoring, matchId) }));
}

/** On the scoring page: this is the match being scored, until it is over. */
export function useRememberScoring(s: ReturnType<typeof useScoringScreen>): void {
  const text = JSON.stringify(scoringOf(s));
  const { matchId } = s;
  useEffect(() => {
    if (!text) return;
    const next = JSON.parse(text) as Scoring | null;
    if (next) useStore.setState({ scoring: next });
    else forgetScoring(matchId);
  }, [text, matchId]);
}

/** Ended by another scorer, or deleted? One read, and only while a match is remembered. */
async function look(): Promise<void> {
  const { scoring } = useStore.getState();
  if (!scoring) return;
  const { data, error } = await createClient().from("matches").select("status").eq("id", scoring.matchId).maybeSingle();
  // No signal is no answer: the shortcut stays.
  if (!error && !isOn(data?.status) && useStore.getState().scoring === scoring) useStore.setState({ scoring: null });
}

/** Looks when the app starts, and each time it comes back. */
export function watchScoring(): () => void {
  const ask = () => void look().catch(() => undefined);
  ask();
  const sub = AppState.addEventListener("change", (state) => { if (state === "active") ask(); });
  return () => sub.remove();
}

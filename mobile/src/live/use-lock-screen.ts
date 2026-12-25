import { useEffect, useId } from "react";
import { AppState, Linking } from "react-native";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { toast } from "@/bridge/toast";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { liveScoreOf, type LiveScore } from "./score";
import { askToShow, clear, mayShow, show } from "./surface";

interface LockScreen {
  /** What the scorer chose; on until they say otherwise. */
  wanted: boolean;
  /** What the phone allows; asked for only when the scorer turns it on. */
  allowed: boolean;
}

const useStore = create<LockScreen>()(
  persist<LockScreen, [], [], Pick<LockScreen, "wanted">>(() => ({ wanted: true, allowed: false }), {
    name: "openscorer-lock-screen",
    storage: createJSONStorage(() => localStorage),
    partialize: ({ wanted }) => ({ wanted }),
  }),
);

const look = () => void mayShow().then((allowed) => useStore.setState({ allowed }), () => undefined);

/** One at a time and in order: a slow one never lands on a newer score. */
let last: Promise<unknown> = Promise.resolve();
const inTurn = (work: () => Promise<void>) => {
  // The score on the lock screen is an extra: it never stops the scoring.
  last = last.then(work).catch(() => undefined);
};

/** What each open scoring page has to show, the one opened last at the end. */
const pages = new Map<string, { matchId: string; text: string | null }>();
/** The match whose score is there. */
let there: string | null = null;

/** The page opened last has the place. Closed, the one under it has it back at once, and not with its next ball. */
const showTop = () => {
  const top = [...pages.values()].filter((p) => p.text).at(-1);
  // Another match starts anew: on an iPhone a tap goes on opening the page it was started with.
  if (there && there !== top?.matchId) inTurn(clear);
  there = top?.matchId ?? null;
  if (top) inTurn(() => show(JSON.parse(top.text!) as LiveScore, `openscorer://matches/${top.matchId}/score`));
};

/** Called once when the app starts: no score left from a match before. */
export function startLockScreen(): () => void {
  inTurn(clear);
  look();
  // Allowed or not may have been changed in the phone's settings meanwhile.
  const sub = AppState.addEventListener("change", (state) => { if (state === "active") look(); });
  return () => sub.remove();
}

/** The switch for it, in the match's tools and in the settings. */
export function useLockScreenSwitch(): { on: boolean; toggle: () => void } {
  const on = useStore((l) => l.wanted && l.allowed);
  const toggle = () => {
    if (on) return useStore.setState({ wanted: false });
    void askToShow().then((allowed) => {
      useStore.setState({ wanted: true, allowed });
      if (!allowed) {
        toast.error("Notifications are off for OpenScorer", {
          action: { label: "Settings", onClick: () => void Linking.openSettings() },
        });
      }
    }, () => undefined);
  };
  return { on, toggle };
}

/** Keeps the score of the match being scored on the lock screen. */
export function useLockScreenScore(s: LoadedScreen): void {
  const { on } = useLockScreenSwitch();
  const score = on && s.isScorer ? liveScoreOf(s) : null;
  const text = score && JSON.stringify(score);
  const { matchId } = s;
  const page = useId();
  useEffect(() => {
    pages.set(page, { matchId, text });
    showTop();
  }, [page, text, matchId]);
  useEffect(() => () => {
    pages.delete(page);
    showTop();
  }, [page]);
}

import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { playNext } from "@/bridge/haptics";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { inningsBalls } from "~/lib/cricket";
import { momentBetween, wentBack, type Seen } from "./moments";

const SHOWN_MS = 4_000;

function seenOn(s: LoadedScreen): Seen {
  const inn = s.currentInnings;
  const perOver = s.match.balls_per_over ?? 6;
  const batters: Record<string, number> = {};
  if (s.strikerId && s.strikerDisplay) batters[s.strikerId] = s.strikerDisplay.runs;
  if (s.nonStrikerId && s.nonStrikerDisplay) batters[s.nonStrikerId] = s.nonStrikerDisplay.runs;
  return {
    status: s.match.status ?? "",
    innings: inn?.innings_number ?? 0,
    runs: inn?.total_runs ?? 0,
    balls: inn ? inningsBalls(inn, perOver) : 0,
    perOver,
    inningsDone: Boolean(s.isInningsComplete),
    chase: Boolean(s.isChase),
    batters,
  };
}

/** Feels a moment on the scorer's phone, and gives the words for the board. */
export function useMoments(s: LoadedScreen): string | null {
  const before = useRef<Seen | null>(null);
  const [words, setWords] = useState<string | null>(null);
  const { isScorer } = s;
  // As text: the screen makes these anew at every render.
  const key = JSON.stringify({ seen: seenOn(s), names: namesOn(s) });

  useEffect(() => {
    const { seen, names } = JSON.parse(key) as { seen: Seen; names: Record<string, string> };
    const moment = momentBetween(before.current, seen);
    if (wentBack(before.current, seen)) setWords(null);
    before.current = seen;
    if (!moment || !isScorer) return;
    playNext(moment.kind);
    if (!("player" in moment)) return;
    const said = `${moment.runs} for ${names[moment.player] ?? "the batter"}`;
    setWords(said);
    AccessibilityInfo.announceForAccessibility(said);
  }, [key, isScorer]);

  useEffect(() => {
    if (!words) return;
    const timer = setTimeout(() => setWords(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [words]);
  return words;
}

function namesOn(s: LoadedScreen): Record<string, string> {
  const names: Record<string, string> = {};
  if (s.strikerId && s.strikerDisplay) names[s.strikerId] = s.strikerDisplay.name;
  if (s.nonStrikerId && s.nonStrikerDisplay) names[s.nonStrikerId] = s.nonStrikerDisplay.name;
  return names;
}

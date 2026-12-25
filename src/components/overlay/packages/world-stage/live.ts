"use client";

/** What the bar has seen change since it came: from that, and from nothing else, things move in it. */
import { useContext, useEffect, useState } from "react";
import type { LiveMatchState } from "../../types";
import { MotionPreferenceContext, motionAllowed } from "../motion";
import { shortName } from "../shared";

/** How often `value` has changed while it was on the picture: 0 for what was there when it came. */
export function useTurns(value: string | number | null | undefined): number {
  const [seen, setSeen] = useState({ value, turns: 0 });
  if (seen.value !== value) setSeen({ value, turns: seen.turns + 1 });
  return seen.turns;
}

/** What stood there until `id` changed, as it was at the last: it goes while the next one comes. */
export function useLast<T>(id: string, now: T): T | null {
  const text = JSON.stringify(now);
  const [seen, setSeen] = useState<{ id: string; text: string; last: string | null }>({ id, text, last: null });
  if (seen.text !== text || seen.id !== id) setSeen({ id, text, last: seen.id === id ? seen.last : seen.text });
  return seen.last === null ? null : (JSON.parse(seen.last) as T);
}

/** The fours, sixes and wickets seen: the rose behind the plate opens for them. */
export function useHot({ total_runs, total_wickets }: LiveMatchState): number {
  const [runs, wickets] = [total_runs ?? 0, total_wickets ?? 0];
  const [seen, setSeen] = useState({ runs, wickets, times: 0 });
  if (seen.runs !== runs || seen.wickets !== wickets) setSeen({ runs, wickets, times: seen.times + (runs - seen.runs >= 4 || wickets > seen.wickets ? 1 : 0) });
  return seen.times;
}

const WICKET_MS = 6_500;

/** "L. Fernandes 31 (22)", for a moment after a wicket. */
export function useWicket(state: LiveMatchState): string[] | null {
  const wickets = state.total_wickets ?? 0;
  const [seen, setSeen] = useState({ wickets, fell: false });
  if (seen.wickets !== wickets) setSeen({ wickets, fell: wickets > seen.wickets });
  useEffect(() => {
    if (!seen.fell) return;
    const timer = setTimeout(() => setSeen((now) => ({ ...now, fell: false })), WICKET_MS);
    return () => clearTimeout(timer);
  }, [seen]);
  const out = seen.fell ? state.last_wicket : null;
  if (!out) return null;
  return [out.name, shortName(out.name, 14)].map((name) => `${name} ${out.runs ?? 0} (${out.balls ?? 0})`);
}

/** Whether things move at all: not in a preview where somebody asked for less motion. */
export function useMotion(): boolean {
  return motionAllowed(useContext(MotionPreferenceContext).respectReducedMotion);
}

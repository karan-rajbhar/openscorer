import { recomputeInnings, type BallInput, type RecomputeInput } from "~/lib/firebase/scoring/recompute";
import type { BallEvent, BattingPerformance, Innings } from "~/lib/match-types";
import { makeInnings } from "./factories";

const NAMES: Record<string, string> = { mehta: "Arjun Mehta", field: "Sam Field", brook: "Lee Brook", stone: "Max Stone", wood: "Rob Wood" };
const who = (id?: string | null) => (id ? { id, full_name: NAMES[id]! } : null);

/** Balls as they are logged: numbered by the legal balls before them. */
export function log(...entries: Partial<BallEvent>[]): BallEvent[] {
  let legal = 0;
  return entries.map((e, i) => {
    const between = e.dismissal_type?.startsWith("retired") || e.extra_type === "penalty";
    const b = {
      id: `b${i + 1}`, match_id: "m1", innings_id: "inn-1", seq: i + 1, over_number: Math.floor(legal / 6), ball_number: (legal % 6) + 1,
      batsman_id: "mehta", non_striker_id: "field", bowler_id: between ? null : "stone", runs_scored: 0, extras: 0, is_wicket: false, ...e,
    } as BallEvent;
    if (b.bowler_id && !["wide", "no_ball", "penalty"].includes(b.extra_type ?? "")) legal += 1;
    return { ...b, batsman: who(b.batsman_id), bowler: who(b.bowler_id), fielder: who(b.fielder_id), dismissed_player: who(b.dismissed_player_id) };
  });
}
export const dots = (n: number, more: Partial<BallEvent> = {}) => Array.from({ length: n }, () => ({ ...more }));
export const out = (dismissal_type: string, dismissed_player_id = "mehta", more: Partial<BallEvent> = {}) => ({ is_wicket: true, dismissal_type, dismissed_player_id, ...more });

/** The innings as the scoring engine leaves it after these balls. */
export function after(balls: BallEvent[], more: Partial<Innings> = {}): Innings {
  const { inningsPatch, batting } = recomputeInnings({
    match: { id: "m1", balls_per_over: 6 } as RecomputeInput["match"], innings: { id: "inn-1", match_id: "m1", team_id: "t1" },
    balls: balls as unknown as BallInput[], existingBatting: [], existingBowling: [], now: "2026-07-15T09:00:00.000Z",
  });
  return makeInnings({ ...(inningsPatch as Partial<Innings>), batting_performances: batting as unknown as BattingPerformance[], ...more });
}

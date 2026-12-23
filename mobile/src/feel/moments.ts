/**
 * What a ball brought besides its runs: the over, a fifty, the innings, the
 * match. Worked out from the score before and after, so it is the same with
 * and without internet, and nothing happens for a ball taken back.
 */

/** As much of the scoring screen as a moment depends on. */
export interface Seen {
  status: string;
  innings: number;
  runs: number;
  balls: number;
  overDone: boolean;
  inningsDone: boolean;
  /** Runs of who is in, by player. */
  batters: Readonly<Record<string, number>>;
}

export type Moment =
  | { kind: "over" | "innings" | "result" }
  | { kind: "fifty" | "hundred"; player: string; runs: number };

export function momentBetween(before: Seen | null, now: Seen): Moment | null {
  if (!before) return null;
  if (before.status === "live" && now.status === "completed") return { kind: "result" };
  if (now.status !== "live" || before.innings !== now.innings) return null;
  // Taken back or corrected downwards.
  if (now.runs < before.runs || now.balls < before.balls) return null;
  const mark = markPassed(before.batters, now.batters);
  if (now.inningsDone && !before.inningsDone) return { kind: "innings" };
  if (mark) return mark;
  if (now.overDone && !before.overDone && now.balls > before.balls) return { kind: "over" };
  return null;
}

function markPassed(before: Seen["batters"], now: Seen["batters"]): Moment | null {
  for (const [player, runs] of Object.entries(now)) {
    const had = before[player];
    // Not in before: just came to the crease, with runs from before a rest.
    if (had === undefined) continue;
    const mark = Math.floor(runs / 50) * 50;
    if (mark > had) return { kind: mark % 100 === 0 ? "hundred" : "fifty", player, runs: mark };
  }
  return null;
}

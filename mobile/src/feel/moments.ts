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
  perOver: number;
  inningsDone: boolean;
  /** The innings that decides the match. */
  chase: boolean;
  /** Runs of who is in, by player. */
  batters: Readonly<Record<string, number>>;
}

export type Moment =
  | { kind: "over" | "innings" | "result" }
  | { kind: "fifty" | "hundred"; player: string; runs: number };

/** Taken back, or corrected downwards. */
export const wentBack = (before: Seen | null, now: Seen): boolean =>
  before !== null && before.innings === now.innings && (now.runs < before.runs || now.balls < before.balls);

export function momentBetween(before: Seen | null, now: Seen): Moment | null {
  if (!before) return null;
  if (before.status === "live" && now.status === "completed") return { kind: "result" };
  if (now.status !== "live" || before.innings !== now.innings || wentBack(before, now)) return null;
  if (now.inningsDone && !before.inningsDone) {
    // The end of a chase is the end of the match: the result says so, once
    // the server has it. Both would be two endings for one ball.
    return now.chase ? null : { kind: "innings" };
  }
  // By the count: with a wicket on the last ball nobody is in yet, and the
  // screen only calls the over complete when somebody is.
  const overDone = now.balls > before.balls && now.balls % now.perOver === 0;
  return markPassed(before.batters, now.batters) ?? (overDone ? { kind: "over" } : null);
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

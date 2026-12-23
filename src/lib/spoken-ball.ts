/**
 * What "say each ball aloud" says. It follows the balls on screen, not the
 * keys: a scorer who is looking at the field hears what was recorded, also
 * for a wicket, a ball put back and one another scorer recorded.
 */
import type { DeliveryFields } from "./cricket";

export interface SpokenLine {
  text: string;
  /** 1 is the voice as it is. */
  pitch?: number;
}

const RUNS: Record<number, SpokenLine> = {
  0: { text: "Dot ball" },
  1: { text: "Single" },
  2: { text: "Two runs" },
  3: { text: "Three runs" },
  4: { text: "Four!", pitch: 1.1 },
  6: { text: "Six!", pitch: 1.2 },
};
const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** `who`: the batter who is out; `freeHits`: whether a no-ball gives one. */
export function spokenBall(
  b: DeliveryFields,
  { who, freeHits }: { who?: string | null; freeHits: boolean },
): SpokenLine {
  const runs = b.runs_scored ?? 0;
  const extras = b.extras ?? 0;
  if (b.is_wicket) {
    const name = who?.trim();
    if (b.dismissal_type?.startsWith("retired")) return { text: `${name || "Batter"} retires` };
    return { text: name ? `Wicket! ${name} is out.` : "Wicket!", pitch: 1.15 };
  }
  switch (b.extra_type) {
    case "wide":
      return { text: extras + runs > 1 ? `${extras + runs} wides` : "Wide ball" };
    case "no_ball": {
      // Off the bat, or run as byes: those are held with the no-ball's own.
      const more = runs + Math.max(0, extras - 1);
      const parts = ["No ball", more > 0 && count(more, "run"), freeHits && "free hit"];
      return { text: parts.filter(Boolean).join(", "), pitch: 1.1 };
    }
    case "bye":
      return { text: count(extras, "bye") };
    case "leg_bye":
      return { text: count(extras, "leg bye") };
    case "penalty":
      return { text: `Penalty, ${count(extras, "run")}` };
    case "bonus":
      return { text: `Bonus, ${count(extras, "run")}` };
    default:
      return RUNS[runs] ?? { text: count(runs, "run") };
  }
}

type Ball = DeliveryFields & { over_number?: number };

/** What was on screen when last looked at. */
export interface Heard {
  innings: string;
  /** How far the innings is: the over, and the balls of it. */
  place: number;
  /** The undo already spoken of. */
  undo: unknown;
}

const OVER = 1000;
function placeOf(balls: readonly Ball[]): number | null {
  const last = balls.at(-1);
  if (!last) return null;
  const over = last.over_number ?? 0;
  return over * OVER + balls.filter((b) => (b.over_number ?? 0) === over).length;
}

/**
 * What there is to say now that `balls` (this over's, or the last one's
 * between overs) are on screen. `undo` is the screen's note of an undone
 * ball, null without one. Nothing is said of what a page opens with.
 */
export function whatToSay<B extends Ball>(
  before: Heard | null,
  { innings, balls, undo }: { innings: string; balls: readonly B[]; undo: unknown },
): { heard: Heard; say: B | "undone" | null } {
  const now = placeOf(balls);
  if (!before) return { heard: { innings, place: now ?? 0, undo }, say: null };
  if (before.innings !== innings) {
    // Its first ball is news; an innings opened further on is not.
    const first = now === 1 ? balls[0]! : null;
    return { heard: { innings, place: now ?? 0, undo }, say: first };
  }
  const undone = undo && undo !== before.undo && (now ?? -1) < before.place;
  // The strip is also emptied when a new over begins: nothing was undone.
  const start = Math.floor(before.place / OVER) * OVER;
  const place = now ?? (undone ? start : before.place);
  return {
    heard: { innings, place, undo: undone ? undo : before.undo },
    say: undone ? "undone" : now !== null && now > before.place ? balls.at(-1)! : null,
  };
}

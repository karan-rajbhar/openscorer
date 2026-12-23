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

type Ball = DeliveryFields & { over_number?: number; ball_number?: number };

/** What was on screen when last looked at. */
export interface Heard {
  /** The innings' number. */
  innings: number;
  /** How far it is: the over, and the balls of it. Null: opened between overs. */
  place: number | null;
  /** The number of the first ball on the strip; null with none on it. */
  first: number | null;
  /** The undo already spoken of. */
  undo: unknown;
}

const OVER = 1000;
function stripOf(balls: readonly Ball[]): Pick<Heard, "place" | "first"> {
  const last = balls.at(-1);
  if (!last) return { place: null, first: null };
  const over = last.over_number ?? 0;
  const its = balls.filter((b) => (b.over_number ?? 0) === over);
  return { place: over * OVER + its.length, first: its[0]!.ball_number ?? 1 };
}

/**
 * What there is to say now that `balls` (this over's, or the last one's
 * between overs) are on screen. `undo` is the screen's note of an undone
 * ball, null without one: it is there before the ball is gone, and also
 * when the server then refuses. Nothing is said of what a page opens with,
 * nor of a strip that was read again (more than one ball came at once).
 */
export function whatToSay<B extends Ball>(
  before: Heard | null,
  { innings, balls, undo }: { innings: number; balls: readonly B[]; undo: unknown },
): { heard: Heard; say: B | "undone" | null } {
  const { place: now, first } = stripOf(balls);
  if (!before) return { heard: { innings, place: now, first, undo }, say: null };
  const asked = Boolean(undo) && undo !== before.undo;
  const opensOver = now !== null && now % OVER === 1;
  if (before.innings !== innings) {
    const back = innings < before.innings;
    return {
      heard: { innings, place: now, first, undo },
      // Its first ball is news; an innings opened further on is not.
      say: back ? (asked ? "undone" : null) : opensOver ? balls[0]! : null,
    };
  }
  const was = before.place;
  // The strip is also emptied when a new over begins: nothing was undone.
  const wentBack =
    now === null ? before.first !== null : was === null ? !opensOver : now < was;
  if (asked && wentBack) {
    const start = was === null ? null : Math.floor(was / OVER) * OVER;
    return { heard: { innings, place: now ?? start, first, undo }, say: "undone" };
  }
  const isNew =
    now !== null &&
    (opensOver
      ? was === null || now > was
      : was !== null && now === was + 1 && (before.first ?? first) === first);
  return {
    heard: { innings, place: now ?? was, first, undo: before.undo },
    say: isNew ? balls.at(-1)! : null,
  };
}

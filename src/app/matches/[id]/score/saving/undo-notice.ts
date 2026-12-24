/** What the scoring screen says after an undo. */

import { type UndoneBall } from "~/lib/scoring-undo";

/** On the pad, its keys shut, while only the server can take the ball back. */
export const TAKING_BACK = "Taking the last ball back…";

/** An undone event (a retirement, penalty or bonus runs) in words. */
export function eventNotice(
  ball: UndoneBall,
  name: (id: string | null) => string | null,
): { heading: string; label: string } | null {
  const e = ball.event;
  if (e.isWicket && e.dismissalType?.startsWith("retired")) {
    const who = name(e.dismissedPlayerId ?? ball.batsmanId) ?? "Batter";
    const how = e.dismissalType === "retired_out" ? "retired out" : "retired hurt";
    return { heading: "Retirement", label: `${who}, ${how}` };
  }
  if (e.extraType === "penalty" || e.extraType === "bonus") {
    const runs = e.extras ?? 0;
    return {
      heading: e.extraType === "bonus" ? "Bonus" : "Penalty",
      label: `${runs} ${runs === 1 ? "run" : "runs"}`,
    };
  }
  return null;
}

/** What the over strip shows after an undo (see `scoring-undo`). */
export interface UndoNotice {
  /**
   * For an undone event (not a delivery): what it was, "Retirement" or
   * "Penalty" (the notice then reads "Retirement removed: <label>").
   */
  heading?: string | null;
  /**
   * The undone ball as the over strip labels it ("4", "W+3", "wd"...), or an
   * event in words ("Kohli, retired hurt", "5 runs").
   */
  label: string;
  /** Where it was, "3.6" (over.ball), when known. */
  position: string | null;
  /** "Starc to Kohli", when known. */
  players: string | null;
  /**
   * What else the undo took back, e.g. the bowler chosen for the next over
   * ("Pick the bowler for the next over again").
   */
  note: string | null;
  /** Still waiting for the server's undo (it could not be shown at once). */
  pending: boolean;
  canRedo: boolean;
}

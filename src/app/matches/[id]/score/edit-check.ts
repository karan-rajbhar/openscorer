/**
 * What correcting one ball would do, worked out before it is saved: the
 * figures it changes, and what it leaves wrong in the balls after it. Shared
 * by the site's Edit ball and the phone apps'.
 */

import { dismissesEitherBatter, isWicketFall } from "~/lib/cricket";
import { editedBall } from "~/lib/firebase/scoring/ball-docs";
import { crossingRunsOf } from "~/lib/firebase/scoring/recompute";
import type { BallByBallRow } from "~/lib/firebase/types";
import {
  battedOnAfter,
  battingAfterOut,
  laterBallsTo,
  laterBatterProblem,
} from "~/lib/scoring-correction";
import {
  correctionMissing,
  type BallCorrection,
  type DeliveryToEdit,
  type EditPreview,
  type Form,
  type LoggedBall,
} from "./ball-correction";
import { previewOf } from "./correction-preview";
import { RETIREMENT_TYPES } from "./wicket-rules";

/** What an edit does to its innings, worked out on the phone. */
export interface EditCheck {
  result: ReturnType<typeof previewOf>;
  /**
   * The edit makes this ball a wicket of a batter the later balls still
   * have batting: who came in must be said (`laterBallsTo`). `canComeIn`:
   * whether a player can have been that batter (not the partner at the
   * other end, nor a batter already out: `laterBatterProblem`).
   */
  conflict: {
    outId: string;
    positions: string[];
    canComeIn: (id: string) => boolean;
  } | null;
  /** The log would still have a batter at the crease after they were out. */
  blocked: boolean;
  /**
   * The edit changes whether the batters crossed on this ball, and a later
   * ball still has them at the old ends: that ball's id, where Fix a
   * mistake's "wrong ends from here" starts. Null: nothing to fix.
   */
  endsFrom: { id: string; position: string; crossesNow: boolean } | null;
}

/**
 * The innings' log with the edit applied (and the later balls given to
 * whoever came in, when a wicket is added after the batter batted on), as
 * `update_ball` would store it; null until the log is read.
 */
export function editPreviewOf(
  preview: EditPreview,
  log: readonly LoggedBall[] | null | undefined,
  delivery: DeliveryToEdit,
  correction: BallCorrection,
  laterBatterId: string | null,
): EditCheck | null {
  if (!log) return null;
  const stored = log.find((b) => b.id === delivery.id);
  if (!stored) return null;
  const innings = log
    .filter((b) => b.innings_id === stored.innings_id)
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const edited = editedBall(
    stored as unknown as BallByBallRow,
    correction,
  ) as unknown as LoggedBall;
  let after: LoggedBall[] = innings.map((b) =>
    b.id === stored.id ? edited : b,
  );
  const on = battedOnAfter(after, edited);
  const withEdit = after;
  const conflict = on
    ? {
        outId: on.outId,
        positions: on.later.map(
          (b) => `${b.over_number ?? 0}.${b.ball_number ?? 1}`,
        ),
        canComeIn: (id: string) =>
          !laterBatterProblem(withEdit, edited.id, on.outId, id),
      }
    : null;
  if (on && laterBatterId) {
    after = laterBallsTo(after, edited.id, on.outId, laterBatterId);
  }
  const already = battingAfterOut(innings);
  const blocked =
    (!on || Boolean(laterBatterId)) &&
    [...battingAfterOut(after)].some((k) => !already.has(k));
  const result = previewOf(
    preview.rules,
    { id: stored.innings_id ?? "", team_id: preview.teamId },
    innings,
    after,
    null,
  );
  // Odd runs made even (or the other way) on a plain ball: the later balls
  // keep the striker they were stored with, now at the wrong end. (A
  // wicket's ends depend on who came in: Edit ball asks that itself.)
  const crossedBefore = crossingRunsOf(stored) % 2 === 1;
  const crossedNow = crossingRunsOf(edited) % 2 === 1;
  // The next delivery: not an event between balls (penalty or bonus runs,
  // a retirement), which no batter faced.
  const next = innings.find(
    (b) =>
      (b.seq ?? 0) > (stored.seq ?? 0) &&
      Boolean(b.bowler_id) &&
      b.extra_type !== "penalty" &&
      b.extra_type !== "bonus" &&
      !(
        b.is_wicket &&
        RETIREMENT_TYPES.some((r) => r.value === b.dismissal_type)
      ),
  );
  // (Where somebody bats alone there are no ends to be wrong.)
  const endsFrom =
    crossedBefore !== crossedNow &&
    !stored.is_wicket &&
    !edited.is_wicket &&
    stored.non_striker_id &&
    next?.non_striker_id
      ? {
          id: next.id,
          position: `${next.over_number ?? 0}.${next.ball_number ?? 1}`,
          crossesNow: crossedNow,
        }
      : null;
  return { result, conflict, blocked, endsFrom };
}

/** Runs awarded between balls are not deliveries: undone, not corrected. */
export const isBallEvent = (d: DeliveryToEdit): boolean =>
  d.extra_type === "penalty" || d.extra_type === "bonus" || !d.bowler_id;

/** Why the edit cannot be saved yet, with what it does to later balls. */
export function editMissing(
  form: Form,
  checked: EditCheck | null,
  laterBatterId: string | null,
): string | null {
  return (
    correctionMissing(form) ??
    (checked?.conflict && !laterBatterId ? "Choose who came in" : null) ??
    (checked?.blocked ? "Check the later balls first" : null)
  );
}

/** A striker-only wicket that may have been given to the wrong batter. */
export function canGoToOtherBatter(d: DeliveryToEdit): boolean {
  return (
    isWicketFall(d) &&
    !dismissesEitherBatter(d.dismissal_type) &&
    Boolean(d.non_striker_id)
  );
}

/**
 * What the scoring keys record: a run key alone, or after an extra was
 * chosen first ("Wide", then 2). Shared by the site's keypad and the phone
 * apps', so a tap is the same ball in both.
 */

import { deliveryLabel } from "~/lib/cricket";

/** What the runs completed on a no-ball were. */
export type NoBallRunsKind = "bat" | "bye" | "leg_bye";

/** An extra as the keypad records it. */
export interface KeypadExtra {
  type: string;
  runs: number;
  /** A no-ball's completed runs were byes / leg byes, not off the bat. */
  noBallRuns?: NoBallRunsKind;
}

export const RUN_KEYS = [0, 1, 2, 3, 4, 6, 5] as const;

/** A bye or a leg bye needs a run: there is no "0 byes". */
export const needsRun = (extra: string | null): boolean =>
  extra === "bye" || extra === "leg_bye";

/** The ball a run key records, with `extra` chosen first (null: none). */
export function keypadBall(
  runs: number,
  extra: string | null,
  noBallRuns: NoBallRunsKind = "bat",
): { effectiveRuns: number; extra: KeypadExtra | undefined } {
  if (!extra) return { effectiveRuns: runs, extra: undefined };
  if (extra === "wide") {
    return { effectiveRuns: 0, extra: { type: "wide", runs: 1 + runs } };
  }
  if (extra === "no_ball") {
    // Not hit: the runs they completed are byes (or leg byes), held with
    // the penalty in the extras.
    return noBallRuns !== "bat" && runs > 0
      ? {
          effectiveRuns: 0,
          extra: { type: "no_ball", runs: 1 + runs, noBallRuns },
        }
      : { effectiveRuns: runs, extra: { type: "no_ball", runs: 1 } };
  }
  if (needsRun(extra)) {
    return {
      effectiveRuns: 0,
      extra: { type: extra, runs: runs === 0 ? 1 : runs },
    };
  }
  return {
    effectiveRuns: runs,
    extra: { type: extra, runs: runs === 0 ? 1 : runs },
  };
}

const NAMES: Record<number, string> = { 0: "Dot", 4: "Four", 5: "Five", 6: "Six" };

/**
 * The words under a run key. With an extra chosen, the ball it records in
 * the app's one spelling (`deliveryLabel`: "wd+1", "nb+2", "nb+2b", "lb1"),
 * as the over strip will show it; null when the key does nothing.
 */
export function keyCaption(
  runs: number,
  extra: string | null,
  noBallRuns: NoBallRunsKind = "bat",
): string | null {
  if (!extra) return NAMES[runs] ?? "";
  if (needsRun(extra) && runs === 0) return null;
  if (extra === "no_ball" && noBallRuns !== "bat") {
    return deliveryLabel({
      extra_type: "no_ball",
      no_ball_runs: noBallRuns,
      extras: 1 + runs,
      runs_scored: 0,
    });
  }
  const ball = keypadBall(runs, extra, noBallRuns);
  return deliveryLabel({
    extra_type: extra,
    extras: ball.extra?.runs ?? 0,
    runs_scored: ball.effectiveRuns,
  });
}

/** What to tap next, once an extra is chosen (short: read mid-over). */
export function armedPrompt(
  extra: string | null,
  noBallRuns: NoBallRunsKind,
  freeHitsOn: boolean,
): string | null {
  if (!extra) return null;
  if (extra === "wide") {
    return "Wide selected: tap the runs (0 for just the wide)";
  }
  if (extra === "no_ball") {
    const next = freeHitsOn ? ". Free hit next" : "";
    if (noBallRuns === "bye") return `No ball: tap the byes they ran${next}`;
    if (noBallRuns === "leg_bye") {
      return `No ball: tap the leg byes they ran${next}`;
    }
    return `No ball: tap the runs off the bat${next}`;
  }
  if (extra === "bye") return "Byes selected: tap the runs taken";
  if (extra === "leg_bye") return "Leg byes selected: tap the runs taken";
  return "Tap the runs to record the ball";
}

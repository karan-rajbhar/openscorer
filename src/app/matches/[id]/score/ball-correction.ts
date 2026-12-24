/**
 * Correcting a recorded ball, apart from how it is asked for: the ball as
 * the keypad thinks of it (an extra, then the runs), and back to what is
 * stored. Shared by the site's Edit ball and the phone apps'.
 */

import { dismissesEitherBatter } from "~/lib/cricket";
import type { ExtraType, NoBallRuns } from "../../types";
import type { PreviewRules } from "./correction-preview";
import {
  ALL_DISMISSAL_TYPES,
  fielderIdOf,
  RETIREMENT_TYPES,
  UNKNOWN_FIELDER,
} from "./wicket-rules";

export interface DeliveryToEdit {
  id: string;
  over_number?: number;
  ball_number?: number;
  runs_scored?: number | null;
  extras?: number | null;
  extra_type?: string | null;
  is_wicket?: boolean | null;
  dismissal_type?: string | null;
  bowler_id?: string | null;
  batsman_id?: string | null;
  non_striker_id?: string | null;
  dismissed_player_id?: string | null;
  fielder_id?: string | null;
  /** On a no-ball: its completed runs were byes / leg byes. */
  no_ball_runs?: string | null;
  shot_zone?: string | null;
}

/** A ball-log row as `getMatchBallLog` returns it. */
export type LoggedBall = DeliveryToEdit & {
  innings_id?: string | null;
  seq?: number | null;
  penalty_team_id?: string | null;
};

/** What Edit ball needs to show the figures an edit changes. */
export interface EditPreview {
  /** The match's ball log, when already read (Fix a mistake has it). */
  log?: readonly LoggedBall[] | null;
  /** Reads the match's ball log otherwise (when the dialog opens). */
  load?: () => Promise<LoggedBall[]>;
  rules: PreviewRules;
  /** The side batting in the ball's innings. */
  teamId: string | null;
  /** The match is over: a new total gives a new result. */
  finished: boolean;
  nameOf: (id: string | null | undefined) => string;
}

/** What the dialog saves (`handleUpdateBall`). */
export interface BallCorrection {
  ballId: string;
  runsScored: number;
  extras: number;
  extraType: ExtraType | null;
  isWicket: boolean;
  dismissalType: string | null;
  fielderId: string | null;
  /** Null for a wicket: whoever faced the ball. */
  dismissedPlayerId: string | null;
  noBallRuns: NoBallRuns | null;
  /**
   * Null: as they are stored by then. Another correction (the over's bowler,
   * the batters' ends) may have put them right while this one was open.
   */
  batsmanId?: string | null;
  bowlerId?: string | null;
  /** A wicket added after the batter batted on: who came in. */
  laterBatterId?: string | null;
}

export type Kind = "none" | "wide" | "no_ball" | "bye" | "leg_bye";

export const KINDS: Array<[Kind, string]> = [
  ["none", "No extra"],
  ["wide", "Wide"],
  ["no_ball", "No ball"],
  ["bye", "Byes"],
  ["leg_bye", "Leg byes"],
];

/** The form as the keypad thinks of a ball: an extra, then the runs. */
export interface Form {
  kind: Kind;
  /** Off the bat; besides the wide; the byes. */
  runs: number;
  noBallRuns: NoBallRuns;
  isWicket: boolean;
  dismissalType: string;
  fielderId: string;
  dismissedPlayerId: string | null;
  batsmanId: string | null;
  bowlerId: string | null;
}

/** A stored ball in the keypad's terms. */
export function formOfDelivery(d: DeliveryToEdit): Form {
  const extras = d.extras ?? 0;
  const t = d.extra_type;
  const byesOffNoBall =
    t === "no_ball" &&
    (d.no_ball_runs === "bye" || d.no_ball_runs === "leg_bye");
  const kind: Kind =
    t === "wide" || t === "no_ball" || t === "bye" || t === "leg_bye"
      ? t
      : "none";
  const runs =
    kind === "wide"
      ? Math.max(0, extras - 1)
      : byesOffNoBall
        ? Math.max(0, extras - 1)
        : kind === "bye" || kind === "leg_bye"
          ? extras
          : (d.runs_scored ?? 0);
  return {
    kind,
    runs,
    noBallRuns: byesOffNoBall ? (d.no_ball_runs as NoBallRuns) : "bat",
    isWicket: Boolean(d.is_wicket),
    dismissalType: d.is_wicket ? (d.dismissal_type ?? "") : "",
    fielderId:
      d.fielder_id ??
      // Recorded without one ("Not sure who"): that is an answer too.
      (d.is_wicket && needsFielder(d.dismissal_type ?? "")
        ? UNKNOWN_FIELDER
        : ""),
    dismissedPlayerId: d.dismissed_player_id ?? d.batsman_id ?? null,
    batsmanId: d.batsman_id ?? null,
    bowlerId: d.bowler_id ?? null,
  };
}

/** The ball's stored values from the form (the keypad's payloads). */
export function correctionOf(d: DeliveryToEdit, f: Form): BallCorrection {
  let runsScored = 0;
  let extras = 0;
  let noBallRuns: NoBallRuns | null = null;
  switch (f.kind) {
    case "none":
      runsScored = f.runs;
      break;
    case "wide":
      extras = 1 + f.runs;
      break;
    case "no_ball":
      if (f.noBallRuns !== "bat" && f.runs > 0) {
        extras = 1 + f.runs;
        noBallRuns = f.noBallRuns;
      } else {
        runsScored = f.runs;
        // A no-ball off the bat keeps its stored penalty (1 unless the
        // match recorded more).
        extras =
          d.extra_type === "no_ball" && !d.no_ball_runs
            ? Math.max(1, d.extras ?? 1)
            : 1;
      }
      break;
    case "bye":
    case "leg_bye":
      extras = Math.max(1, f.runs);
      break;
  }
  const out = f.isWicket && f.dismissalType;
  return {
    ballId: d.id,
    runsScored,
    extras,
    extraType: f.kind === "none" ? null : f.kind,
    isWicket: Boolean(out),
    dismissalType: out ? f.dismissalType : null,
    fielderId:
      out && needsFielder(f.dismissalType) ? fielderIdOf(f.fielderId) : null,
    dismissedPlayerId:
      out && dismissesEitherBatter(f.dismissalType)
        ? (f.dismissedPlayerId ?? f.batsmanId)
        : null,
    noBallRuns,
    batsmanId: f.batsmanId === d.batsman_id ? null : f.batsmanId,
    bowlerId: f.bowlerId === d.bowler_id ? null : f.bowlerId,
  };
}

/** Somebody else faced the ball: when the striker was out, so are they. */
export function withStriker(f: Form, batsmanId: string | null): Partial<Form> {
  const wasOut = f.dismissedPlayerId === f.batsmanId;
  return wasOut ? { batsmanId, dismissedPlayerId: batsmanId } : { batsmanId };
}

export function needsFielder(type: string): boolean {
  return Boolean(
    ALL_DISMISSAL_TYPES.find((d) => d.value === type)?.needsFielder,
  );
}

/** The dismissals the ball's extra allows (as the wicket dialog offers them). */
export function dismissalsFor(kind: Kind, current: string) {
  const list = ALL_DISMISSAL_TYPES.filter((d) =>
    kind === "no_ball"
      ? d.allowedOnNoBall
      : kind === "wide"
        ? d.allowedOnWide
        : true,
  );
  // A retirement recorded as a ball long ago: kept so it can be changed.
  const retired = RETIREMENT_TYPES.filter((r) => r.value === current);
  return [...list, ...retired];
}

/** Why the correction cannot be saved yet (null: it can). */
export function correctionMissing(f: Form): string | null {
  if (f.isWicket && !f.dismissalType) return "Choose how the batter was out";
  if (f.isWicket && needsFielder(f.dismissalType) && !f.fielderId) {
    return f.dismissalType === "stumped"
      ? "Choose the keeper"
      : f.dismissalType === "caught"
        ? "Choose the catcher"
        : "Choose the fielder";
  }
  if ((f.kind === "bye" || f.kind === "leg_bye") && f.runs < 1) {
    return "Byes need at least one run";
  }
  return null;
}

/** What the runs were called for the ball's extra. */
export function runsLabelOf(form: Form): string {
  if (form.kind === "wide") return "Runs they ran besides the wide";
  if (form.kind === "bye") return "Byes";
  if (form.kind === "leg_bye") return "Leg byes";
  if (form.kind === "no_ball" && form.noBallRuns === "bye") {
    return "Byes they ran off the no-ball";
  }
  if (form.kind === "no_ball" && form.noBallRuns === "leg_bye") {
    return "Leg byes they ran off the no-ball";
  }
  return "Runs off the bat";
}

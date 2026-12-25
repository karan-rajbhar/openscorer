/**
 * Server-side validation of replay batches (`POST /api/scoring/replay`).
 * Kept apart from `protocol.ts` so the browser bundle does not load zod.
 * Versioning rules: see `protocol.ts`.
 */

import { z } from "zod";
import type { QueuedActionType } from "~/lib/offline-queue";
import {
  MAX_REPLAY_ACTIONS,
  type ReplayActionErrorCode,
  type ReplayBatchAction,
} from "./protocol";

// ---------------------------------------------------------------------------
// v1
// ---------------------------------------------------------------------------

const id = z.string().min(1).max(128);
const optText = (max: number) => z.string().max(max).nullish();

const extraType = z.enum([
  "wide",
  "no_ball",
  "bye",
  "leg_bye",
  "penalty",
  "bonus",
]);

/** Optional; a stored `null` reads as absent. */
const opt = <T extends z.ZodTypeAny>(schema: T) =>
  schema.nullish().transform((v): z.output<T> | undefined => v ?? undefined);

const runs = z.number().int().min(0).max(99);

/** What a no-ball's completed runs were (absent: off the bat). */
const noBallRuns = z.enum(["bat", "bye", "leg_bye"]);

const ballEvent = z.object({
  runsScored: opt(runs),
  extras: opt(runs),
  extraType: opt(extraType),
  isWicket: opt(z.boolean()),
  dismissalType: opt(z.string().max(64)),
  fielderId: id.nullish(),
  dismissedPlayerId: id.nullish(),
  commentary: opt(z.string().max(2000)),
  shotZone: optText(64),
  // Optional (v1 still): absent means runs off the bat, as before.
  noBallRuns: opt(noBallRuns),
});

const empty = z.object({});

/**
 * Payload schema per queued action type (the offline queue's type names,
 * `QueuedActionType`). Unknown keys are dropped, so a newer client adding
 * an optional field still validates here.
 */
export const replayPayloadSchemasV1 = {
  recordBall: z.object({
    /** Stored in queued balls; must match the batch's match when present. */
    matchId: id.optional(),
    bowlerId: id,
    batsmanId: id,
    // Null (v1 still): the last batter bats on alone.
    nonStrikerId: id.nullable(),
    event: ballEvent,
  }),
  undoLastBall: empty,
  // Optional (v1 still): the innings meant; absent ends the current one.
  endInnings: z.object({
    inningsNumber: opt(z.number().int().min(1).max(99)),
    // Optional (v1 still): a two-innings match's declaration.
    declared: opt(z.boolean()),
  }),
  startSuperOver: empty,
  // `nonStrikerId` null (v1 still): the striker bats on alone.
  setBatsmen: z.object({ strikerId: id, nonStrikerId: id.nullable() }),
  setBowler: z.object({ bowlerId: id }),
  retireBatter: z.object({
    playerId: id,
    type: z.enum(["retired_hurt", "retired_out"]),
    reason: optText(500),
  }),
  awardPenalty: z.object({
    teamId: id,
    runs: z.number().int().min(1).max(99),
    reason: z.string().max(500),
    type: z.enum(["penalty", "bonus"]),
  }),
  reassignOverBowler: z.object({ bowlerId: id }),
  replaceBatter: z.object({ fromId: id, toId: id }),
  updateBall: z.object({
    ballId: id,
    runsScored: runs,
    extras: runs,
    extraType: extraType.nullish(),
    isWicket: z.boolean(),
    dismissalType: z.string().max(64).nullish(),
    // Optional (v1 still): an older client's edit sends neither.
    fielderId: id.nullish(),
    dismissedPlayerId: id.nullish(),
    noBallRuns: noBallRuns.nullish(),
    batsmanId: id.nullish(),
    bowlerId: id.nullish(),
    // Optional (v1 still): a wicket added after the batter batted on.
    laterBatterId: id.nullish(),
  }),
  // New action types (v1 still: an older queue never holds them).
  swapBatters: z.object({
    inningsId: id,
    fromBallId: id,
    toBallId: id.nullable(),
    // Optional (v1 still): who faced the first of them.
    strikerId: id.nullish(),
  }),
  correctOverBowler: z.object({
    inningsId: id,
    overNumber: z.number().int().min(0).max(999),
    bowlerId: id,
  }),
  setFollowOn: z.object({ enforce: z.boolean() }),
  drawMatch: empty,
  // A player put in a squad from the scoring screen (shown there at once).
  // `userId` of a new player is checked against the id the server works
  // out itself; it is never used to make the profile.
  addSquadPlayer: z.object({
    teamId: id,
    userId: id,
    name: z.string().trim().min(1).max(120),
    isNew: z.boolean(),
  }),
  // Exactly the queue's types: adding one to the queue fails to compile here.
} as const satisfies Record<QueuedActionType, z.ZodTypeAny>;

export type ReplayActionType = keyof typeof replayPayloadSchemasV1;

export type ReplayPayload<T extends ReplayActionType> = z.infer<
  (typeof replayPayloadSchemasV1)[T]
>;

/** A validated action, ready to dispatch. */
export type ValidReplayAction = {
  [T in ReplayActionType]: { id: string; type: T; payload: ReplayPayload<T> };
}[ReplayActionType];

export function isReplayActionType(type: string): type is ReplayActionType {
  return Object.prototype.hasOwnProperty.call(replayPayloadSchemasV1, type);
}

/**
 * The batch envelope. Actions are checked one by one afterwards
 * ({@link parseReplayAction}), so one bad action fails in its place in the
 * order instead of rejecting the whole batch.
 */
export const replayBatchSchemaV1 = z.object({
  v: z.literal(1),
  matchId: id,
  actions: z
    .array(
      z.object({
        id,
        type: z.string().min(1).max(64),
        // Optional, not just unknown: an action queued with no payload key must
        // still pass, or zod 4 refuses the whole batch and the queue sticks.
        payload: z.unknown().optional(),
        queuedAt: z.number().optional(),
        resent: z.boolean().optional(),
        // Optional (v1 still): the score the action was entered against. A
        // malformed one is dropped rather than failing the batch. The balls
        // alone when the phone cannot tell the rest.
        basis: z
          .object({
            innings: z.number().int().min(1).max(99),
            balls: z.number().int().min(0).max(100_000),
            runs: z.number().int().min(0).max(100_000).optional(),
            wickets: z.number().int().min(0).max(99).optional(),
          })
          .optional()
          .catch(undefined),
      }),
    )
    .min(1)
    .max(MAX_REPLAY_ACTIONS),
});

export type ParsedReplayAction =
  | { ok: true; action: ValidReplayAction }
  | { ok: false; code: ReplayActionErrorCode; error: string };

export function parseReplayAction(
  matchId: string,
  raw: ReplayBatchAction,
): ParsedReplayAction {
  if (!isReplayActionType(raw.type)) {
    return {
      ok: false,
      code: "unsupported_action_type",
      error: `unsupported_action_type: ${raw.type}`,
    };
  }
  const parsed = replayPayloadSchemasV1[raw.type].safeParse(raw.payload ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join(".") || "payload";
    return {
      ok: false,
      code: "invalid_action",
      error: `invalid_action: ${where} ${issue?.message ?? "is not valid"}`,
    };
  }
  const payload = parsed.data as { matchId?: string };
  if (payload.matchId !== undefined && payload.matchId !== matchId) {
    return {
      ok: false,
      code: "invalid_action",
      error: "invalid_action: payload matchId differs from the batch",
    };
  }
  return {
    ok: true,
    action: {
      id: raw.id,
      type: raw.type,
      payload: parsed.data,
    } as ValidReplayAction,
  };
}

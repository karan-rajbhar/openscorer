/**
 * Offline-first action queue for live cricket scoring.
 * Prevents loss of scoring data during intermittent cellular/hotspot drops at match venues.
 *
 * Supports all scoring actions (recordBall, setBatsmen, setBowler, endInnings, undoLastBall,
 * startSuperOver, retireBatter, awardPenalty, reassignOverBowler, updateBall, swapBatters,
 * correctOverBowler, setFollowOn, drawMatch) and ensures
 * strict sequential replay on reconnect to preserve cricket delivery order.
 *
 * The queue replays through `POST /api/scoring/replay` (a stable, versioned route; see
 * `~/lib/scoring-replay/protocol.ts`), never through server actions, whose ids change with
 * every build: a queue recorded on one deploy still replays after the next.
 *
 * Every action's `queueId` doubles as its idempotency key: the server receives it as
 * `p_client_action_id` and ignores an action it has already applied. A replay after a
 * lost response (the server applied the action, the client never heard back) is therefore
 * a no-op instead of a second ball. Only one flush per match runs at a time.
 */

import type { BallEvent } from "~/app/matches/types";
import { isDatabaseFailure } from "~/lib/db-errors";
import { noteRoundTrip } from "~/lib/connection-keeper";
import { reportStorageFull } from "~/lib/device-store";
import { endHold, heldBall } from "~/lib/held-ball";
import { forgetMyPlayer } from "~/lib/my-players";
import { isQuotaError, pruneScorerData } from "~/lib/offline-match-cache";
import { forgetRecentPlayer } from "~/lib/recent-players";
import type { ScoreBasis } from "~/lib/score-basis";
import type { ScoringDelta } from "~/lib/scoring-delta";
import {
  MAX_REPLAY_ACTIONS,
  REPLAY_BATCH_SIZE,
  REPLAY_PATH,
  REPLAY_VERSION,
  type ReplayBatch,
  type ReplayErrorResponse,
  type ReplayResponse,
} from "~/lib/scoring-replay/protocol";

// ---------------------------------------------------------------------------
// Ball-specific types (backwards-compatible)
// ---------------------------------------------------------------------------

export interface PendingBallParams {
  matchId: string;
  bowlerId: string;
  batsmanId: string;
  /** Null: the last batter bats on alone. */
  nonStrikerId: string | null;
  event: BallEvent;
}

export interface QueuedBall extends PendingBallParams {
  queueId: string;
  enqueuedAt: number;
}

// ---------------------------------------------------------------------------
// Generic action types (supports all scoring operations)
// ---------------------------------------------------------------------------

export type QueuedActionType =
  | "recordBall"
  | "setBatsmen"
  | "setBowler"
  | "endInnings"
  | "undoLastBall"
  | "startSuperOver"
  | "retireBatter"
  | "awardPenalty"
  | "reassignOverBowler"
  | "replaceBatter"
  | "updateBall"
  | "swapBatters"
  | "correctOverBowler"
  | "setFollowOn"
  | "drawMatch"
  | "addSquadPlayer";

export interface QueuedActionBase {
  queueId: string;
  matchId: string;
  type: QueuedActionType;
  enqueuedAt: number;
  retryCount?: number;
  lastError?: string | null;
  /**
   * The last attempt got an answer from the server refusing it (as opposed
   * to no answer at all): only such an action may be skipped by the scorer.
   */
  refused?: boolean;
  /**
   * Queued by instant scoring while online (the screen already shows it,
   * see `~/lib/scoring-prediction`), not by offline mode.
   */
  instant?: boolean;
  /** When it was last sent (ms since epoch); set before each attempt. */
  sentAt?: number;
  /** Sent on its own, and shown only once it was answered: closed before that, no copy of the screen has it. */
  unseen?: boolean;
  /**
   * The score it was entered against (instant scoring's actions): the
   * server refuses it once the score has moved on, e.g. another phone
   * scored meanwhile (`~/lib/score-basis`). Dropped when the scorer sends
   * it again from the unsaved actions, having seen the score.
   */
  basis?: ScoreBasis;
}

export interface QueuedRecordBall extends QueuedActionBase {
  type: "recordBall";
  payload: PendingBallParams;
}

export interface QueuedSetBatsmen extends QueuedActionBase {
  type: "setBatsmen";
  /** `nonStrikerId` null: the last batter bats on alone. */
  payload: { strikerId: string; nonStrikerId: string | null };
}

export interface QueuedSetBowler extends QueuedActionBase {
  type: "setBowler";
  payload: { bowlerId: string };
}

export interface QueuedEndInnings extends QueuedActionBase {
  type: "endInnings";
  /**
   * `inningsNumber`: the innings the scorer ended. Once that innings has
   * ended (the last ball closed it) the server does nothing, so a queued
   * End innings never ends the next one. Absent in older queues.
   * `declared`: a two-innings match's batting side declared (Law 15).
   */
  payload: { inningsNumber?: number; declared?: boolean };
}

export interface QueuedUndoLastBall extends QueuedActionBase {
  type: "undoLastBall";
  /** `ballId`: the ball it takes back, where known; for this device only. */
  payload: { ballId?: string };
}

export interface QueuedStartSuperOver extends QueuedActionBase {
  type: "startSuperOver";
  payload: Record<string, never>;
}

export interface RetireBatterPayload {
  playerId: string;
  type: "retired_hurt" | "retired_out";
  reason?: string | null;
}

export interface QueuedRetireBatter extends QueuedActionBase {
  type: "retireBatter";
  payload: RetireBatterPayload;
}

export interface AwardPenaltyPayload {
  teamId: string;
  runs: number;
  reason: string;
  type: "penalty" | "bonus";
}

export interface QueuedAwardPenalty extends QueuedActionBase {
  type: "awardPenalty";
  payload: AwardPenaltyPayload;
}

export interface QueuedReassignOverBowler extends QueuedActionBase {
  type: "reassignOverBowler";
  payload: { bowlerId: string };
}

/** The wrong player was recorded as batting: credit their innings to another. */
export interface ReplaceBatterPayload {
  fromId: string;
  toId: string;
}

export interface QueuedReplaceBatter extends QueuedActionBase {
  type: "replaceBatter";
  payload: ReplaceBatterPayload;
}

/** An edit of a delivery the server already has (never an offline-queued one). */
export interface UpdateBallPayload {
  ballId: string;
  runsScored: number;
  extras: number;
  extraType: BallEvent["extraType"] | null;
  isWicket: boolean;
  dismissalType: string | null;
  /** The catcher / fielder / keeper (kept: the server sets what it is sent). */
  fielderId?: string | null;
  /** Who was out (either batter for a run out or obstructing). */
  dismissedPlayerId?: string | null;
  /** On a no-ball: byes / leg byes rather than runs off the bat. */
  noBallRuns?: BallEvent["noBallRuns"];
  batsmanId?: string | null;
  bowlerId?: string | null;
  /** A wicket added after the batter batted on: who came in. */
  laterBatterId?: string | null;
}

export interface QueuedUpdateBall extends QueuedActionBase {
  type: "updateBall";
  payload: UpdateBallPayload;
}

/**
 * The batters were at the wrong ends from one ball to another (null: the
 * end of the innings): they change places on every ball between.
 */
export interface SwapBattersPayload {
  inningsId: string;
  fromBallId: string;
  toBallId: string | null;
  /** Who faces the first of them before it: at the other end by then, it is made already. */
  strikerId?: string | null;
}

export interface QueuedSwapBatters extends QueuedActionBase {
  type: "swapBatters";
  payload: SwapBattersPayload;
}

/** Someone else bowled a whole over (0-based `overNumber`). */
export interface CorrectOverBowlerPayload {
  inningsId: string;
  overNumber: number;
  bowlerId: string;
}

export interface QueuedCorrectOverBowler extends QueuedActionBase {
  type: "correctOverBowler";
  payload: CorrectOverBowlerPayload;
}

/** The follow-on decided (two-innings matches, before the third innings). */
export interface QueuedSetFollowOn extends QueuedActionBase {
  type: "setFollowOn";
  payload: { enforce: boolean };
}

/** A two-innings match ended as a draw. */
export interface QueuedDrawMatch extends QueuedActionBase {
  type: "drawMatch";
  payload: Record<string, never>;
}

/**
 * A player put in a squad from the scoring screen: shown and chosen there
 * at once, and sent in its turn, ahead of the balls that name them.
 */
export interface AddSquadPlayerPayload {
  teamId: string;
  /**
   * Their profile id: an existing player's, or the one a new player gets
   * (worked out from the team and this action's id, the same on the phone
   * and on the server: `~/lib/squad-player-id`).
   */
  userId: string;
  name: string;
  /** Someone with no profile yet, to be made under `userId`. */
  isNew: boolean;
}

export interface QueuedAddSquadPlayer extends QueuedActionBase {
  type: "addSquadPlayer";
  payload: AddSquadPlayerPayload;
}

export type QueuedAction =
  | QueuedRecordBall
  | QueuedSetBatsmen
  | QueuedSetBowler
  | QueuedEndInnings
  | QueuedUndoLastBall
  | QueuedStartSuperOver
  | QueuedRetireBatter
  | QueuedAwardPenalty
  | QueuedReassignOverBowler
  | QueuedReplaceBatter
  | QueuedUpdateBall
  | QueuedSwapBatters
  | QueuedCorrectOverBowler
  | QueuedSetFollowOn
  | QueuedDrawMatch
  | QueuedAddSquadPlayer;

/** Queued actions that add an entry to the ball log (what an undo removes). */
export const LOG_ENTRY_TYPES: ReadonlySet<QueuedActionType> = new Set([
  "recordBall",
  "retireBatter",
  "awardPenalty",
]);

// ---------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------

const STORAGE_KEY_PREFIX = "cric_pending_balls_";
const ACTIONS_KEY_PREFIX = "cric_pending_actions_";
const DLQ_KEY_PREFIX = "cric_dead_letter_actions_";
const UNREAD_KEY_PREFIX = "cric_saved_unread_";

function getDlqKey(matchId: string): string {
  return `${DLQ_KEY_PREFIX}${matchId}`;
}

export interface DeadLetterItem {
  action: QueuedAction;
  failedAt: number;
  error: string;
  retryCount: number;
}

function getLegacyKey(matchId: string): string {
  return `${STORAGE_KEY_PREFIX}${matchId}`;
}

function getActionsKey(matchId: string): string {
  return `${ACTIONS_KEY_PREFIX}${matchId}`;
}

function safeGetItem(key: string): string | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes `value`; the error when the browser refuses it (null: written). */
function setItem(key: string, value: string): unknown {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
    return null;
  } catch (err) {
    return err ?? new Error("setItem failed");
  }
}

/** The match a queue key (pending or not-saved actions) belongs to. */
function matchIdOfKey(key: string): string | null {
  for (const prefix of [ACTIONS_KEY_PREFIX, DLQ_KEY_PREFIX, UNREAD_KEY_PREFIX, STORAGE_KEY_PREFIX]) {
    if (key.startsWith(prefix)) return key.slice(prefix.length);
  }
  return null;
}

/**
 * Writes a queue (pending or not-saved actions); false when it could not
 * be written. When the site's storage is full, the scoring screen's copies
 * of matches make room first (they are rebuilt from the server): those of
 * other matches, then every match's, and the write is tried again. Before,
 * a full storage dropped the write with only a console warning: the action
 * showed on screen but was never queued, so never sent (12 Dec).
 */
let makingRoom = false;
function safeSetItem(key: string, value: string): boolean {
  let err = setItem(key, value);
  // Not again while making room (reading the queues may write one back).
  if (err && isQuotaError(err) && !makingRoom) {
    makingRoom = true;
    try {
      const queued = matchesWithPendingActions();
      const own = matchIdOfKey(key);
      if (own) queued.add(own);
      // Gentlest first: other matches' copies; then every undo history
      // (undo then goes by the documents); then every copy (a match then
      // reopens without signal only once it has been read again).
      const passes: Array<() => number> = [
        () => pruneScorerData(queued, { all: true }),
        () => pruneScorerData(new Set(), { all: true, undoOnly: true }),
        () => pruneScorerData(new Set(), { all: true }),
      ];
      for (const pass of passes) {
        if (pass() === 0) continue;
        err = setItem(key, value);
        if (!err) break;
      }
    } finally {
      makingRoom = false;
    }
  }
  if (err) {
    console.warn("OfflineQueue: Failed to persist queue:", err);
    if (isQuotaError(err)) reportStorageFull("scoring actions", err);
    return false;
  }
  return true;
}

/**
 * Moves actions from one list to another (queue, not-saved list) without
 * ever losing them: `to` is written first and `from` is left as `fromAfter`
 * (null: removed) only once it is. When the storage is too full for both
 * at once, `from` gives way first to make the room and is put back if `to`
 * still cannot be written. False when nothing moved.
 */
function moveBetween(
  to: { key: string; value: string },
  from: { key: string; after: string | null },
): boolean {
  const before = safeGetItem(from.key);
  const leave = () =>
    from.after === null
      ? safeRemoveItem(from.key)
      : void safeSetItem(from.key, from.after);
  if (safeSetItem(to.key, to.value)) {
    leave();
    return true;
  }
  leave();
  if (safeSetItem(to.key, to.value)) return true;
  if (before === null) safeRemoveItem(from.key);
  else safeSetItem(from.key, before);
  return false;
}

function safeRemoveItem(key: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

function generateQueueId(): string {
  return `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * A new action id. Generate it before calling the server directly so that, if the call
 * fails on the network, the action can be queued under the same id (the server then
 * recognises a replay of something it already applied).
 */
export function newActionId(): string {
  return generateQueueId();
}

/** The latest actions this page sent, however they were answered. */
const sent = new Set<string>();
const SENT_KEPT = 200;

export function noteSent(ids: readonly string[]): void {
  for (const id of ids) {
    sent.delete(id);
    sent.add(id);
  }
  while (sent.size > SENT_KEPT) sent.delete(sent.values().next().value!);
}

/** Taken back here though the server may have it: then its change is news. */
export function forgetSent(id: string): void {
  sent.delete(id);
}

/** Whether this page sent the action `id`: the change it made is not news here. */
export function sentFromHere(id: string): boolean {
  return sent.has(id);
}

// ---------------------------------------------------------------------------
// Unified actions queue
// ---------------------------------------------------------------------------

/**
 * Get all pending queued actions for a specific match in strict FIFO order.
 */
export function getPendingActions(matchId: string): QueuedAction[] {
  const raw = safeGetItem(getActionsKey(matchId));
  const legacyRaw = safeGetItem(getLegacyKey(matchId));

  let actions: QueuedAction[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) actions = parsed;
    } catch {
      actions = [];
    }
  }

  // Migrate any legacy balls from cric_pending_balls_${matchId}
  if (legacyRaw) {
    try {
      const legacyBalls: QueuedBall[] = JSON.parse(legacyRaw);
      if (Array.isArray(legacyBalls) && legacyBalls.length > 0) {
        const converted: QueuedAction[] = legacyBalls.map((b) => ({
          type: "recordBall",
          queueId: b.queueId,
          matchId: b.matchId,
          enqueuedAt: b.enqueuedAt,
          payload: {
            matchId: b.matchId,
            bowlerId: b.bowlerId,
            batsmanId: b.batsmanId,
            nonStrikerId: b.nonStrikerId,
            event: b.event,
          },
        }));
        // Not twice if an earlier migration wrote them but could not
        // remove the old list.
        const ids = new Set(actions.map((a) => a.queueId));
        actions = [...converted.filter((a) => !ids.has(a.queueId)), ...actions];
        // The new list written before the old one goes (never lost when
        // the storage is full: the converted list is the larger).
        moveBetween(
          { key: getActionsKey(matchId), value: JSON.stringify(actions) },
          { key: getLegacyKey(matchId), after: null },
        );
      }
    } catch {
      // Ignore migration errors
    }
  }

  return actions;
}

/**
 * Those of them that may be sent now: all but the last one while that is held
 * back (`~/lib/held-ball`). One that was sent before never is.
 */
export function getSendableActions(matchId: string): QueuedAction[] {
  const pending = getPendingActions(matchId);
  const last = pending.at(-1);
  const isHeld = last && !last.sentAt && last.queueId === heldBall(matchId)?.queueId;
  return isHeld ? pending.slice(0, -1) : pending;
}

/**
 * Actions the server has saved that the confirmed state kept on this device
 * (`cacheConfirmedState`) does not hold: the read after them got no answer.
 * No longer queued, yet part of the score, so a page opened without signal
 * counts them too.
 */
export function getSavedUnread(matchId: string): QueuedAction[] {
  try {
    const parsed: unknown = JSON.parse(
      safeGetItem(`${UNREAD_KEY_PREFIX}${matchId}`) ?? "[]",
    );
    return Array.isArray(parsed) ? (parsed as QueuedAction[]) : [];
  } catch {
    return [];
  }
}

/** Keeps them; none: the confirmed state holds everything saved. */
export function setSavedUnread(
  matchId: string,
  actions: readonly QueuedAction[],
): void {
  const key = `${UNREAD_KEY_PREFIX}${matchId}`;
  if (actions.length > 0) safeSetItem(key, JSON.stringify(actions));
  else if (safeGetItem(key) !== null) safeRemoveItem(key);
}

/**
 * Check if there are any pending offline actions.
 */
export function hasPendingActions(matchId: string): boolean {
  return getPendingActions(matchId).length > 0;
}

/**
 * Total count of all pending items.
 */
export function getPendingCount(matchId: string): number {
  return getPendingActions(matchId).length;
}

/** Matches with actions still waiting to be sent from this device. */
export function matchesWithPendingActions(): Set<string> {
  const ids = new Set<string>();
  try {
    if (typeof window === "undefined" || !window.localStorage) return ids;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(ACTIONS_KEY_PREFIX)) {
        ids.add(key.slice(ACTIONS_KEY_PREFIX.length));
      } else if (key?.startsWith(STORAGE_KEY_PREFIX)) {
        ids.add(key.slice(STORAGE_KEY_PREFIX.length));
      }
    }
  } catch {
    // Storage unavailable: nothing queued here.
  }
  return new Set([...ids].filter((id) => getPendingCount(id) > 0));
}

/**
 * Pending actions across every match on this device (used to hold back an
 * app update, or a sign-out, while anything is still waiting to sync).
 */
export function getTotalPendingCount(): number {
  let total = 0;
  for (const id of matchesWithPendingActions()) total += getPendingCount(id);
  return total;
}

/**
 * Enqueue any scoring action for offline replay.
 */
export function enqueueAction(
  matchId: string,
  type: QueuedActionType,
  payload: QueuedAction["payload"],
  queueId: string = generateQueueId(),
  options?: {
    instant?: boolean;
    /**
     * Already sent once with no reply (the server may have applied it):
     * the next send is marked a resend, and it is never taken back as if
     * the server had not seen it.
     */
    sent?: boolean;
    /** Not on the screen yet (see `QueuedActionBase.unseen`). */
    unseen?: boolean;
    /** The score it was entered against (see `QueuedActionBase.basis`). */
    basis?: ScoreBasis | null;
  },
): QueuedAction {
  const current = getPendingActions(matchId);
  const now = Date.now();
  const action = {
    queueId,
    matchId,
    type,
    payload,
    enqueuedAt: now,
    ...(options?.instant ? { instant: true } : {}),
    ...(options?.sent ? { sentAt: now } : {}),
    ...(options?.unseen ? { unseen: true } : {}),
    ...(options?.basis ? { basis: options.basis } : {}),
  } as QueuedAction;

  current.push(action);
  safeSetItem(getActionsKey(matchId), JSON.stringify(current));
  // One held back goes first, and now.
  endHold(matchId);
  return action;
}

/**
 * Whether the action `queueId` is in the match's queue on the device: an
 * {@link enqueueAction} that could not be written (storage full) left it
 * out, and the caller must not show it as if it would be sent.
 */
export function isQueued(matchId: string, queueId: string): boolean {
  return getPendingActions(matchId).some((a) => a.queueId === queueId);
}

/**
 * Remove a specific action by its unique queue ID.
 */
export function removeAction(matchId: string, queueId: string): void {
  if (heldBall(matchId)?.queueId === queueId) endHold(matchId);
  const current = getPendingActions(matchId);
  const filtered = current.filter((a) => a.queueId !== queueId);
  if (filtered.length === 0) {
    clearPendingActions(matchId);
  } else {
    safeSetItem(getActionsKey(matchId), JSON.stringify(filtered));
  }
}

/**
 * The server says which of a match's last actions it has (`ids`, read with
 * its state): those still queued here only miss their reply. They leave the
 * queue, or they would be shown on top of a score that holds them. Returns
 * them.
 */
export function dropSaved(matchId: string, ids: readonly string[]): QueuedAction[] {
  const saved = getPendingActions(matchId).filter((a) => ids.includes(a.queueId));
  for (const a of saved) removeAction(matchId, a.queueId);
  return saved;
}

/**
 * Pop the last queued action (for undo support).
 */
export function popLastAction(matchId: string): QueuedAction | null {
  const current = getPendingActions(matchId);
  if (current.length === 0) return null;
  const last = current.pop()!;
  if (current.length === 0) {
    clearPendingActions(matchId);
  } else {
    safeSetItem(getActionsKey(matchId), JSON.stringify(current));
  }
  return last;
}

/**
 * Clear all pending actions for a match.
 */
export function clearPendingActions(matchId: string): void {
  safeRemoveItem(getActionsKey(matchId));
  safeRemoveItem(getLegacyKey(matchId));
}

/**
 * Retrieve all dead-letter actions for a match.
 */
export function getDeadLetterActions(matchId: string): DeadLetterItem[] {
  const raw = safeGetItem(getDlqKey(matchId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** How long a not-saved list of a match nobody has open is kept. */
export const DEAD_LETTER_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Removes the not-saved lists of other matches whose every entry is older
 * than {@link DEAD_LETTER_MAX_AGE_MS}: a list is only ever cleared by the
 * scorer from that match's screen, and one from a match long over stayed
 * on the phone for good. Never the list of `keepMatchId` (the match on
 * screen), never a queue. Returns how many lists went.
 */
export function pruneOldDeadLetters(
  keepMatchId: string,
  now: number = Date.now(),
): number {
  let removed = 0;
  try {
    if (typeof window === "undefined" || !window.localStorage) return 0;
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(DLQ_KEY_PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      const matchId = key.slice(DLQ_KEY_PREFIX.length);
      if (matchId === keepMatchId) continue;
      const items = getDeadLetterActions(matchId);
      const latest = Math.max(0, ...items.map((item) => item.failedAt ?? 0));
      if (now - latest > DEAD_LETTER_MAX_AGE_MS) {
        safeRemoveItem(key);
        removed += 1;
      }
    }
  } catch {
    // Storage unavailable: nothing kept.
  }
  return removed;
}

/**
 * Total count of dead-letter actions.
 */
export function getDeadLetterCount(matchId: string): number {
  return getDeadLetterActions(matchId).length;
}

/**
 * Clear all dead-letter actions for a match.
 */
export function clearDeadLetterActions(matchId: string): void {
  safeRemoveItem(getDlqKey(matchId));
}

/**
 * Move a failing action to the dead-letter queue and persist it.
 */
export function moveToDeadLetter(
  matchId: string,
  action: QueuedAction,
  error: string,
): boolean {
  return deadLetter(matchId, [{ action, error }], getPendingActions(matchId));
}

/** `action` as the not-saved list keeps it. */
function deadLetterItem(action: QueuedAction, error: string): DeadLetterItem {
  return {
    action,
    failedAt: Date.now(),
    error,
    retryCount: (action.retryCount ?? 0) + 1,
  };
}

/**
 * The undo `pending` has for `action`, a ball or a logged event: each takes
 * back the last entry before it that still stands.
 */
function undoOf(
  action: QueuedAction,
  pending: readonly QueuedAction[],
): QueuedAction | undefined {
  const at = pending.findIndex((a) => a.queueId === action.queueId);
  if (at < 0 || !LOG_ENTRY_TYPES.has(action.type)) return undefined;
  let standing = 1;
  return pending.slice(at + 1).find((a) => {
    if (LOG_ENTRY_TYPES.has(a.type)) standing += 1;
    if (a.type === "undoLastBall") standing -= 1;
    return standing === 0;
  });
}

/**
 * Adds `moved` to the match's not-saved list, then leaves `pending` as its
 * queue, never losing one (`moveBetween`): false when the storage could
 * not take them, and they stayed queued as they were.
 *
 * One that was taken back here is gone, and its undo with it: there is
 * nothing to send again, and the undo alone would take back the ball before.
 */
function deadLetter(
  matchId: string,
  moved: Array<{ action: QueuedAction; error: string }>,
  pending: QueuedAction[],
): boolean {
  const undone = new Set(
    moved.flatMap(({ action }) => {
      const undo = undoOf(action, pending);
      return undo ? [action.queueId, undo.queueId] : [];
    }),
  );
  const ids = new Set([...undone, ...moved.map((m) => m.action.queueId)]);
  const list = [
    ...getDeadLetterActions(matchId),
    ...moved
      .filter((m) => !undone.has(m.action.queueId))
      .map((m) => deadLetterItem(m.action, m.error)),
  ];
  const kept = pending.filter((a) => !ids.has(a.queueId));
  const done = moveBetween(
    { key: getDlqKey(matchId), value: JSON.stringify(list) },
    {
      key: getActionsKey(matchId),
      after: kept.length ? JSON.stringify(kept) : null,
    },
  );
  if (done && ids.has(heldBall(matchId)?.queueId ?? "")) endHold(matchId);
  // The server has no such player: not one to offer for the next squad.
  for (const { action } of done ? moved : []) {
    if (action.type !== "addSquadPlayer" || !action.payload.isNew) continue;
    forgetRecentPlayer(action.payload.userId);
    forgetMyPlayer(action.payload.userId);
  }
  return done;
}

/**
 * The action at the head of the queue when the server answered its last
 * attempt with a refusal (it stays queued until retried or skipped). Null
 * when the head has only gone unanswered (weak signal): that one is never
 * to be skipped, the server may yet apply it.
 */
export function refusedHeadAction(matchId: string): QueuedAction | null {
  const head = getPendingActions(matchId)[0];
  return head?.refused ? head : null;
}

/** Remove one dead-letter action (the scorer discarded it). */
export function discardDeadLetter(matchId: string, queueId: string): void {
  const kept = getDeadLetterActions(matchId).filter(
    (d) => d.action.queueId !== queueId,
  );
  if (kept.length) safeSetItem(getDlqKey(matchId), JSON.stringify(kept));
  else clearDeadLetterActions(matchId);
}

/**
 * Put every dead-letter action back at the end of the queue, in the order
 * they were made, to be sent again (as offline-mode actions: the screen
 * shows what the server makes of them). Same ids, so one the server did
 * apply is not applied twice. Returns how many were re-queued.
 */
export function requeueDeadLetters(matchId: string): number {
  const dead = getDeadLetterActions(matchId)
    .slice()
    .sort((a, b) => a.action.enqueuedAt - b.action.enqueuedAt);
  if (!dead.length) return 0;
  const pending = getPendingActions(matchId);
  const queued = new Set(pending.map((a) => a.queueId));
  const back = dead
    .filter((d) => !queued.has(d.action.queueId))
    .map(({ action }) => {
      const {
        retryCount: _retries,
        lastError: _error,
        refused: _refused,
        instant: _instant,
        // Sent again by the scorer, who has seen the score: not checked
        // against the score it was first entered against.
        basis: _basis,
        ...rest
      } = action;
      void _retries;
      void _error;
      void _refused;
      void _instant;
      void _basis;
      return rest as QueuedAction;
    });
  // Never lost: the not-saved list stays until the queue has them.
  const moved = moveBetween(
    {
      key: getActionsKey(matchId),
      value: JSON.stringify([...pending, ...back]),
    },
    { key: getDlqKey(matchId), after: null },
  );
  if (moved) endHold(matchId);
  return moved ? back.length : 0;
}

/**
 * Manually skip and discard the current head-of-queue action,
 * moving it to the Dead Letter Queue so subsequent queued actions can flush.
 */
export function skipHeadAction(matchId: string): QueuedAction | null {
  const pending = getPendingActions(matchId);
  if (pending.length === 0) return null;
  const head = pending[0]!;
  // Not skipped when the not-saved list cannot take it (storage full).
  if (!deadLetter(matchId, [{ action: head, error: "Manually skipped by scorer" }], pending)) {
    return null;
  }
  return head;
}

/**
 * Update an existing queued action in place (e.g. to increment retryCount).
 */
export function updateAction(matchId: string, updated: QueuedAction): void {
  const current = getPendingActions(matchId);
  const idx = current.findIndex((a) => a.queueId === updated.queueId);
  if (idx !== -1) {
    current[idx] = updated;
    safeSetItem(getActionsKey(matchId), JSON.stringify(current));
  }
}

/**
 * Determines whether a sync error is fatal/unrecoverable (meaning retrying the
 * exact same action will never succeed) or transient (e.g. network timeout).
 * A database that did not answer never is, whatever words its error uses
 * ("16 UNAUTHENTICATED: Request had invalid authentication credentials").
 */
export function isFatalSyncError(error: string): boolean {
  if (isDatabaseFailure(error)) return false;
  const lower = error.toLowerCase();
  return (
    lower.includes("not_authorized") ||
    lower.includes("not authorized") ||
    lower.includes("permission") ||
    lower.includes("logged in") ||
    lower.includes("invalid") ||
    lower.includes("unrecoverable") ||
    lower.includes("match_not_found") ||
    lower.includes("no_innings_found") ||
    lower.includes("innings_already_completed") ||
    lower.includes("cannot_score_after_match_complete") ||
    lower.includes("striker_mismatch") ||
    lower.includes("scored_elsewhere") ||
    lower.includes("awaiting_new_batsman") ||
    lower.includes("p0001") ||
    lower.includes("42501") ||
    lower.includes("22000")
  );
}

/**
 * Clear everything for a match (pending queue and dead letter queue).
 */
export function clearAllPending(matchId: string): void {
  clearPendingActions(matchId);
  clearDeadLetterActions(matchId);
}

// ---------------------------------------------------------------------------
// Ball queue (backwards-compatible wrappers that use the unified actions store)
// ---------------------------------------------------------------------------

/**
 * Get all pending queued balls for a specific match.
 */
export function getPendingBalls(matchId: string): QueuedBall[] {
  return getPendingActions(matchId)
    .filter((a): a is QueuedRecordBall => a.type === "recordBall")
    .map((a) => ({
      matchId: a.matchId,
      bowlerId: a.payload.bowlerId,
      batsmanId: a.payload.batsmanId,
      nonStrikerId: a.payload.nonStrikerId,
      event: a.payload.event,
      queueId: a.queueId,
      enqueuedAt: a.enqueuedAt,
    }));
}

/**
 * Check if there are any pending offline deliveries.
 */
export function hasPendingBalls(matchId: string): boolean {
  return getPendingBalls(matchId).length > 0;
}

/**
 * Enqueue a ball delivery when network is unreachable.
 */
export function enqueuePendingBall(
  params: PendingBallParams,
  queueId?: string,
  options?: { sent?: boolean; basis?: ScoreBasis | null },
): QueuedBall {
  const action = enqueueAction(
    params.matchId,
    "recordBall",
    params,
    queueId,
    options,
  ) as QueuedRecordBall;
  return {
    ...params,
    queueId: action.queueId,
    enqueuedAt: action.enqueuedAt,
  };
}

/**
 * Remove a specific queued ball by its unique queue ID.
 */
export function removePendingBall(matchId: string, queueId: string): void {
  removeAction(matchId, queueId);
}

/**
 * Clear all pending balls for a match.
 */
export function clearPendingBalls(matchId: string): void {
  const remaining = getPendingActions(matchId).filter((a) => a.type !== "recordBall");
  if (remaining.length === 0) {
    clearPendingActions(matchId);
  } else {
    safeSetItem(getActionsKey(matchId), JSON.stringify(remaining));
  }
  safeRemoveItem(getLegacyKey(matchId));
}

// ---------------------------------------------------------------------------
// Flushing: replay through POST /api/scoring/replay
// ---------------------------------------------------------------------------

export interface FlushOptions {
  maxRetries?: number;
  /** Actions per request (at most MAX_REPLAY_ACTIONS). */
  batchSize?: number;
  /**
   * The server has `action`, and it has just left the queue (not when a
   * read had it leave before, {@link dropSaved}); more may be
   * sent before the flush ends. Whoever shows the score as "what the server
   * had, plus the queue" keeps it until what they hold of the server has it.
   * Also said to who asks for a flush that is running already.
   */
  onApplied?: (action: QueuedAction) => void;
}

export interface FlushResult {
  synced: number;
  failed: number;
  /** Ids of the actions the server applied (or had applied), in order. */
  applied?: string[];
  /**
   * The documents the last batch's applied actions committed
   * (`ReplayResponse.delta`); null or absent when not known. Only set
   * when every applied action was in that last batch.
   */
  delta?: ScoringDelta | null;
  /**
   * An instant action the server refused: it and every action queued
   * after it (predicted on top of it) moved to the Dead Letter Queue.
   */
  rejected?: { action: QueuedAction; error: string; dependents: number };
  /**
   * Set when the server refused the whole batch (`unsupported_version`,
   * `not_authenticated`, ...): nothing was applied and the queue is kept
   * as it was, to retry later.
   */
  errorCode?: string;
  errorMessage?: string;
}

/** What a replay request came back with (a network failure throws). */
export type ReplayTransportResult =
  | { ok: true; response: ReplayResponse }
  | { ok: false; status: number; code: string; message: string };

/** Sends one replay batch. The default posts it to the replay route. */
export type ReplayTransport = (
  batch: ReplayBatch,
) => Promise<ReplayTransportResult>;

/** keepalive bodies share a 64 KiB budget per page; stay well inside it. */
const KEEPALIVE_MAX_BYTES = 32 * 1024;

/**
 * How long a replay request may take before it counts as unanswered. A
 * connection that stalls without failing (a phone switching from 5G to LTE,
 * a power saver cutting the radio) would otherwise hold the request, and
 * every flush and action waiting behind it, until the page is reloaded.
 * The actions stay queued and are re-sent under the same ids, so any the
 * server did apply are not applied twice.
 */
export function replayTimeoutMs(actions: number): number {
  return 10_000 + 2_000 * actions;
}

/**
 * POSTs a batch to the replay route. `keepalive` lets a small batch finish
 * when the scorer closes or reloads the page mid-sync. Throws (like a
 * network failure) when no reply comes within {@link replayTimeoutMs}.
 */
export const postReplayBatch: ReplayTransport = async (batch) => {
  noteSent(batch.actions.map((action) => action.id));
  const body = JSON.stringify(batch);
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    replayTimeoutMs(batch.actions.length),
  );
  let res: Response;
  let json: unknown = null;
  const startedAt = Date.now();
  try {
    res = await fetch(REPLAY_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      credentials: "same-origin",
      cache: "no-store",
      keepalive:
        new TextEncoder().encode(body).byteLength <= KEEPALIVE_MAX_BYTES,
      signal: controller.signal,
    });
    try {
      json = await res.json();
    } catch (err) {
      // The body stalled or broke off: no reply.
      if (controller.signal.aborted || res.ok) throw err;
      // Not JSON (a proxy error page): handled below by status.
    }
    // An answer, whatever it says: the connection was in use, and how long
    // it took tells whoever keeps it from idling (`~/lib/connection-keeper`).
    noteRoundTrip(startedAt, Date.now());
  } finally {
    clearTimeout(timer);
  }
  const results = (json as Partial<ReplayResponse> | null)?.results;
  if (res.ok && Array.isArray(results)) {
    return { ok: true, response: json as ReplayResponse };
  }
  const error = (json as Partial<ReplayErrorResponse> | null)?.error;
  return {
    ok: false,
    status: res.status,
    code: error?.code ?? `http_${res.status}`,
    message: error?.message ?? (res.statusText || `HTTP ${res.status}`),
  };
};

export function toReplayBatch(
  matchId: string,
  actions: QueuedAction[],
): ReplayBatch {
  return {
    v: REPLAY_VERSION,
    matchId,
    actions: actions.map((a) => ({
      id: a.queueId,
      type: a.type,
      payload: a.payload,
      queuedAt: a.enqueuedAt,
      ...(a.sentAt ? { resent: true } : {}),
      ...(a.basis ? { basis: a.basis } : {}),
    })),
  };
}

/** Flushes in progress, by match: a second flush waits for (and shares) the first. */
const inFlight = new Map<string, { run: Promise<FlushResult>; tell: Set<(action: QueuedAction) => void> }>();

/** The flush of a match in progress, whoever began it. */
export const flushInProgress = (matchId: string): Promise<unknown> | undefined =>
  inFlight.get(matchId)?.run;

/**
 * Replays all pending actions for a match, in order, through the replay
 * route (not server actions, whose ids change with each deploy). Each
 * action's queue id is its idempotency key, so a batch re-sent after a
 * lost reply is not applied twice.
 *
 * Applied and duplicate actions leave the queue. A failed action is retried
 * on the next flush; a fatal error (see {@link isFatalSyncError}) or more
 * than `maxRetries` (default 3) failures move it to the Dead Letter Queue,
 * unblocking the actions behind it.
 */
export function flushPendingActions(
  matchId: string,
  send: ReplayTransport = postReplayBatch,
  options?: FlushOptions,
): Promise<FlushResult> {
  // Two flushes of one queue at once (the "online" event and a scorer's tap)
  // would each send every pending action.
  const running = inFlight.get(matchId);
  if (running) {
    if (options?.onApplied) running.tell.add(options.onApplied);
    return running.run;
  }
  const tell = new Set(options?.onApplied ? [options.onApplied] : []);
  const run = flushSequentially(matchId, send, {
    ...options,
    onApplied: (action) => tell.forEach((hear) => hear(action)),
  }).finally(() => {
    inFlight.delete(matchId);
  });
  inFlight.set(matchId, { run, tell });
  return run;
}

/**
 * Records a failed attempt of `action`. Returns true when it was moved to
 * the Dead Letter Queue (the queue can move on), false when it stays at
 * the head to be retried.
 */
function recordFailure(
  matchId: string,
  action: QueuedAction,
  error: string,
  maxRetries: number,
  {
    noReply = false,
    refused = false,
  }: {
    noReply?: boolean;
    /** The server refused it by its rules: sending it again cannot work. */
    refused?: boolean;
  } = {},
): boolean {
  const retries = (action.retryCount ?? 0) + 1;
  const updated: QueuedAction = {
    ...action,
    retryCount: retries,
    lastError: error,
    refused: !noReply,
  };
  // No reply (offline, a dropped connection): the server may not even have
  // seen it, so it is never given up on; it waits at the head, in order.
  if (noReply) {
    updateAction(matchId, updated);
    return false;
  }
  if (refused || isFatalSyncError(error) || retries >= maxRetries) {
    console.warn(
      `OfflineQueue: Moving action ${action.type} (id: ${action.queueId}) to Dead Letter Queue:`,
      error,
    );
    // Kept at the head (retried later) when the not-saved list cannot
    // take it: never lost.
    if (deadLetter(matchId, [{ action: updated, error }], getPendingActions(matchId))) {
      return true;
    }
    updateAction(matchId, updated);
    return false;
  }
  updateAction(matchId, updated);
  return false;
}

/**
 * Records that `batch` is being sent (a later send of it is a resend);
 * returns the batch as now stored.
 */
function markSent(matchId: string, batch: QueuedAction[]): QueuedAction[] {
  const ids = new Set(batch.map((a) => a.queueId));
  const now = Date.now();
  const current = getPendingActions(matchId).map((a) =>
    ids.has(a.queueId) ? { ...a, sentAt: now } : a,
  );
  safeSetItem(getActionsKey(matchId), JSON.stringify(current));
  return batch.map((a) => ({ ...a, sentAt: now }));
}

/** Undoes {@link markSent} for a batch the server refused unread. */
function restoreSent(matchId: string, batch: QueuedAction[]): void {
  const before = new Map(batch.map((a) => [a.queueId, a.sentAt]));
  const current = getPendingActions(matchId).map((a) => {
    if (!before.has(a.queueId)) return a;
    const { sentAt: _sent, ...rest } = a;
    void _sent;
    const prev = before.get(a.queueId);
    return (prev ? { ...rest, sentAt: prev } : rest) as QueuedAction;
  });
  safeSetItem(getActionsKey(matchId), JSON.stringify(current));
}

/**
 * Moves `action` and every action queued after it to the Dead Letter
 * Queue (instant actions were predicted on top of the ones before them).
 * Returns how many came after it; null when the storage could not take
 * them and they stay queued (sent again later, never lost).
 */
function rejectWithDependents(
  matchId: string,
  action: QueuedAction,
  error: string,
): number | null {
  const pending = getPendingActions(matchId);
  const at = pending.findIndex((a) => a.queueId === action.queueId);
  const dropped = at >= 0 ? pending.slice(at) : [action];
  // All in one write, before the queue lets them go (`deadLetter`): when
  // the storage cannot take them they stay queued, never lost.
  const moved = deadLetter(
    matchId,
    dropped.map((a) =>
      a.queueId === action.queueId
        ? { action: { ...a, lastError: error }, error }
        : { action: a, error: `Not sent: an earlier action was refused (${error})` },
    ),
    pending,
  );
  return moved ? dropped.length - 1 : null;
}

/** Instant actions that take nothing with them when they are refused. */
const STANDS_ALONE: ReadonlySet<QueuedAction["type"]> = new Set([
  "addSquadPlayer",
  "updateBall",
  "swapBatters",
  "correctOverBowler",
]);

async function flushSequentially(
  matchId: string,
  send: ReplayTransport,
  options?: FlushOptions,
): Promise<FlushResult> {
  const maxRetries = options?.maxRetries ?? 3;
  const batchSize = Math.min(
    Math.max(1, options?.batchSize ?? REPLAY_BATCH_SIZE),
    MAX_REPLAY_ACTIONS,
  );
  let synced = 0;
  let failed = 0;
  const applied: string[] = [];
  let delta: ScoringDelta | null | undefined;
  let rejected: FlushResult["rejected"];
  const result = (): FlushResult => ({
    synced,
    failed,
    applied,
    delta: synced > 0 ? delta : undefined,
    rejected,
  });

  for (;;) {
    const unsent = getSendableActions(matchId).slice(0, batchSize);
    if (!unsent[0]) break;
    const request = toReplayBatch(matchId, unsent);
    const batch = markSent(matchId, unsent);
    const head = batch[0]!;

    let out: ReplayTransportResult;
    try {
      out = await send(request);
    } catch (err) {
      // No reply (offline, or the reply was lost): the server may have
      // applied some of the batch; the retry is recognised by id.
      const message = err instanceof Error ? err.message : String(err);
      console.error("OfflineQueue: Network error during replay:", err);
      failed++;
      recordFailure(matchId, head, message, maxRetries, { noReply: true });
      break;
    }

    if (!out.ok) {
      if (out.status >= 500) {
        // A server error (a rollout, a cold start, the route's own 500)
        // says nothing about the actions, and some may have been applied:
        // like no reply, the queue stays whole and in order, to be re-sent.
        failed++;
        recordFailure(matchId, head, out.message, maxRetries, {
          noReply: true,
        });
        break;
      }
      // The batch itself was refused (nothing applied): keep the queue
      // untouched, as it was before this attempt.
      restoreSent(matchId, unsent);
      console.error(
        `OfflineQueue: Replay refused (${out.status} ${out.code}):`,
        out.message,
      );
      return {
        ...result(),
        errorCode: out.code,
        errorMessage: out.message,
      };
    }

    const byId = new Map(out.response.results.map((r) => [r.id, r]));
    let progressed = false;
    let blocked = false;
    // The response's documents follow every action applied before them
    // only when this batch holds all of them.
    delta = applied.length === 0 ? (out.response.delta ?? null) : null;
    for (const action of batch) {
      const res = byId.get(action.queueId);
      // No result: not attempted (an earlier action failed).
      if (!res) break;
      if (res.status === "applied" || res.status === "duplicate") {
        const queued = isQueued(matchId, action.queueId);
        removeAction(matchId, action.queueId);
        if (queued) options?.onApplied?.(action);
        synced++;
        applied.push(action.queueId);
        progressed = true;
        continue;
      }
      const error = res.error ?? "Replay failed";
      console.error(`OfflineQueue: Failed to sync ${action.type}:`, error);
      failed++;
      // The server words its refusals for people ("The batters at the
      // crease had changed..."), so the code says which failures are final.
      const refused = res.code === "action_refused";
      // What was scored after a player who could not be put in the squad,
      // after a correction or a ball taken back, goes on: the server says of
      // each ball whether it still fits.
      const alone = STANDS_ALONE.has(action.type) || undoOf(action, getPendingActions(matchId));
      if (action.instant && !alone) {
        // One more try for a transient failure, then give up on it and on
        // what was predicted on top of it: the screen re-reads.
        if (!refused && !isFatalSyncError(error) && (action.retryCount ?? 0) < 1) {
          updateAction(matchId, {
            ...action,
            retryCount: (action.retryCount ?? 0) + 1,
            lastError: error,
            refused: true,
          });
          progressed = true;
          break;
        }
        const dependents = rejectWithDependents(matchId, action, error);
        if (dependents !== null) rejected = { action, error, dependents };
        blocked = true;
        break;
      }
      // A dead-lettered action unblocks the ones behind it.
      if (recordFailure(matchId, action, error, maxRetries, { refused })) {
        progressed = true;
      }
      else blocked = true;
      break;
    }
    if (blocked || !progressed) break;
  }

  return result();
}

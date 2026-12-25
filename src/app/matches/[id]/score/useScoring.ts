"use client";

import { onCardFor, sideRuleOf } from "~/lib/match-players";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getMatch, getTeamPlayers, getScoringState } from "../../queries";
import type { ScoringAccess } from "../../types";
import { withoutContact } from "~/lib/auction/names";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { squadPlayerIdOf } from "~/lib/squad-player-id";
import { startMatch } from "../../mutations";
import {
  enqueuePendingBall,
  enqueueAction,
  flushPendingActions,
  forgetSent,
  getPendingCount,
  removeAction,
  getPendingActions,
  getSendableActions,
  getSavedUnread,
  setSavedUnread,
  dropSaved,
  flushInProgress,
  isQueued,
  matchesWithPendingActions,
  pruneOldDeadLetters,
  getDeadLetterActions,
  clearDeadLetterActions,
  discardDeadLetter,
  refusedHeadAction,
  requeueDeadLetters,
  skipHeadAction,
  newActionId,
  postReplayBatch,
  toReplayBatch,
  LOG_ENTRY_TYPES,
  type AwardPenaltyPayload,
  type DeadLetterItem,
  type FlushResult,
  type QueuedAction,
  type QueuedAddSquadPlayer,
  type QueuedSwapBatters,
  type QueuedUpdateBall,
  type ReplaceBatterPayload,
  type SwapBattersPayload,
  type UpdateBallPayload,
  type CorrectOverBowlerPayload,
  type RetireBatterPayload,
} from "~/lib/offline-queue";
import { endHold, holdBack, letGo } from "~/lib/held-ball";
import { useHeldBall } from "~/lib/hooks/useHeldBall";
import type { ScoreBasis } from "~/lib/score-basis";
import {
  baseWithDelta,
  baseWithDocs,
  foldPending,
  hasCorrected,
  isPendingBallId,
  PENDING_BALL_MARK,
  type PredictionBase,
} from "~/lib/scoring-prediction";
import { isPageHidden, onPageVisibility } from "~/lib/page-visibility";
import { HAND_OVER_MS, isSentWhenClosed, ownQueue, ownerOf, sentElsewhere, tellOwner } from "~/lib/queue-owner";
import { reportClientError } from "~/lib/report-error";
import { isAlone } from "~/lib/crease-order";
import { deliveryLabel } from "~/lib/cricket";
import {
  entryForChange,
  entryFromDocs,
  pushEntry,
  redoToSave,
  restoredRedo,
  takeUndo,
  undoableSeq,
  undoneBallOf,
  type UndoEntry,
  type UndoneBall,
} from "~/lib/scoring-undo";
import {
  processDeliveryLocally,
  buildContextFromMatch,
  deliveryResultToScoringState,
  withBatters,
  withPlayersIn,
  isInningsOver,
} from "~/lib/offline-scoring-engine";
import type { LocalScoringContext } from "~/lib/offline-scoring-engine";
import {
  cacheConfirmedState,
  cacheMatchData,
  getCachedMatchData,
  getConfirmedState,
  loadUndoHistory,
  moveLegacyCopies,
  pruneDeviceCopies,
  saveUndoHistory as saveUndoCopy,
} from "~/lib/offline-match-cache";
import {
  reportStorageFilling,
  requestPersistentStorage,
} from "~/lib/device-store";
import {
  addExistingPlayerQuick,
  createPlayerQuick,
} from "../../../teams/actions";
import { toast } from "sonner";
import type { Match } from "~/lib/match-types";
import type {
  BallEvent,
  ScoringState,
  ExtraType,
  NoBallRuns,
} from "../../types";
import type { DeliveryToEdit } from "./components/EditBallDialog";
import { ballBehind } from "./fix-mistake";
import {
  isChaseInnings,
  nextInningsOnDevice,
  OFFLINE_MATCH_OVER,
} from "./innings-notice";
import {
  applyLiveResync,
  applyScoringDelta,
  liveResyncReads,
  type LiveChanges,
  type ScoringDelta,
} from "~/lib/scoring-delta";
import { getFirebaseDb } from "~/lib/firebase/client";
import { readDoc } from "~/lib/firebase/realtime";
import { bySeq, overDocIdOfBall, type OversRow } from "~/lib/firebase/scorecard";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import type { InningsRow } from "~/lib/firebase/types";
import {
  type ShownState,
  type Snapshot,
  type Player,
  shownFigures,
  awaitingOf,
} from "./saving/shown-state";
import {
  basisOf,
  withBasis,
  isRefused,
  NOT_KEPT_ON_PHONE,
  queueAction,
  isSquadAddition,
  queuedAdditions,
} from "./saving/queueing";
import { changesBalls, isCorrection, replacedCorrection, withCorrections } from "./saving/corrections";
import { eventNotice, type UndoNotice } from "./saving/undo-notice";
import {
  type ReplayedContext,
  changesWhatWas,
  inOfflineMode,
  endInningsLocally,
  deliveriesThisOver,
  matchWithEnded,
  matchWithInningsEnded,
  matchWithSuperOver,
  isEnded,
  isSameScore,
  leavesOpen,
  missingFrom,
  replayOnDevice,
  undoneOnDevice,
  withoutUndone,
  matchWithInningsReopened,
  matchWithLoneBatter,
} from "./saving/on-device";

/**
 * Instant scoring (see `~/lib/scoring-prediction`): deliveries, crease and
 * bowler changes show at once and are saved in the background. Build with
 * `NEXT_PUBLIC_INSTANT_SCORING=false` to wait for the server instead.
 */
const INSTANT_SCORING = process.env.NEXT_PUBLIC_INSTANT_SCORING !== "false";

/** Actions after which the innings has the same balls, runs and wickets. */
const LEAVES_THE_SCORE: ReadonlySet<QueuedAction["type"]> = new Set([
  "setBowler",
  "setBatsmen",
  "addSquadPlayer",
]);

/** A server action that got no answer (the toss needs a connection). */
export const NO_CONNECTION_TOSS =
  "No connection: the toss was not saved. Try again when you have signal.";

/** Retry delays (ms) while queued actions cannot reach the server. */
const RETRY_DELAYS = [2_000, 4_000, 8_000, 15_000, 30_000];

/**
 * How long the screen waits for a read of the scoring state. Past it the
 * read counts as unanswered (the screen keeps what it shows and scoring
 * carries on, queued on the device), instead of waiting on a dead
 * connection.
 */
const SYNC_TIMEOUT_MS = 15_000;

/**
 * How long the screen waits, once the server has answered, for what the
 * device is still reading (the undo history). Past it the screen shows
 * without: undo then goes by the documents, as on a new phone.
 */
const DEVICE_WAIT_MS = 1_000;

/**
 * How long the server's answer to "may this user score?" stands before a
 * read of the state asks again (the browser's own check stood for as long).
 */
const ACCESS_FRESH_MS = 5 * 60_000;

/** `work`, or nothing once `ms` have passed; never throws. */
function atMost(work: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    work.then(done, done);
  });
}

function isOfflineNow(): boolean {
  return typeof navigator !== "undefined" && !navigator.onLine;
}

/**
 * Whether the first thing the confirmed state lacks is an undo this phone
 * could not work out: nobody here knows the score the next ball goes on.
 */
function awaitsUndo(pending: readonly QueuedAction[]): boolean {
  const first = pending.find((a) => !isSquadAddition(a));
  return first?.type === "undoLastBall" && !first.instant;
}

/** An End innings sent with no reply: queued, and said so. */
const END_NOT_CONFIRMED =
  "No connection: the end of the innings is not confirmed yet. It is sent again.";
/** Undo of that one. */
const END_MAY_BE_SAVED =
  "The innings may be over already. Undo works again once there is a signal.";

/**
 * Single-responsibility hook: all scoring state + data fetching.
 * Page component now only handles rendering.
 */
export function useScoring(
  matchId: string,
  options?: {
    onNeedsBowler?: () => void;
    /**
     * Batters are needed. `inningsBreak`: the next innings is open with
     * nobody in and no ball bowled (the screen shows its break card first).
     */
    onNeedsBatsman?: (at: { inningsBreak: boolean }) => void;
    /**
     * Whether who is signed in is known to score this match. What waits here
     * may be another person's: opened by somebody else, it is not sent (it
     * would be theirs, or refused). Once known, `sendQueued`.
     */
    maySend?: () => boolean;
    /** The server has `action`; what was read before does not hold it. */
    onSaved?: (action: QueuedAction) => void;
  },
) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const [match, setMatch] = useState<Match | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [battingTeamPlayers, setBattingTeamPlayers] = useState<Player[]>([]);
  const [bowlingTeamPlayers, setBowlingTeamPlayers] = useState<Player[]>([]);

  const [strikerId, setStrikerId] = useState<string | null>(null);
  const [nonStrikerId, setNonStrikerId] = useState<string | null>(null);
  const [currentBowlerId, setCurrentBowlerId] = useState<string | null>(null);
  const [lastOverBowlerId, setLastOverBowlerId] = useState<string | null>(null);

  const [lastBalls, setLastBalls] = useState<string[]>([]);
  const [rawDeliveries, setRawDeliveries] = useState<DeliveryToEdit[]>([]);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isOffline, setIsOffline] = useState(
    () => (typeof navigator !== "undefined" ? !navigator.onLine : false),
  );
  const [pendingCount, setPendingCount] = useState(() =>
    getPendingCount(matchId),
  );
  /** Actions the server refused (or that came after one), kept for review. */
  const [deadLetters, setDeadLetters] = useState<DeadLetterItem[]>(() =>
    getDeadLetterActions(matchId),
  );
  /** The queue's head, when the server answered it with a refusal. */
  const [refusedHead, setRefusedHead] = useState<QueuedAction | null>(() =>
    refusedHeadAction(matchId),
  );
  const localCtxRef = useRef<LocalScoringContext | null>(null);
  const playersRef = useRef<{ batting: Player[]; bowling: Player[] }>({
    batting: [],
    bowling: [],
  });
  const loadedSquadTeamsRef = useRef<{
    batting: string | null;
    bowling: string | null;
  } | null>(null);

  const resolveSquadTeamIds = useCallback(
    (matchData: Match): { batting: string | null; bowling: string | null } => {
      const currentInnings = matchData.innings?.find(
        (i) => i.innings_number === matchData.current_innings,
      );
      const battingTeamId = currentInnings
        ? currentInnings.team_id
        : matchData.team1_id;
      const bowlingTeamId = currentInnings
        ? (battingTeamId === matchData.team1_id
            ? matchData.team2_id
            : matchData.team1_id)
        : matchData.team2_id;
      return { batting: battingTeamId ?? null, bowling: bowlingTeamId ?? null };
    },
    [],
  );

  /**
   * Players put in a squad on this screen, until the server's squads have
   * answered for them. `confirmedAt`: when the server said it has them
   * (null while the addition is queued). A read of the squads that began
   * before that says nothing about them (it can come back after the
   * addition was sent, and would take the player off the screen while
   * they bowl); one that began after is the server's word, with or
   * without them (someone may have taken them out again).
   */
  const addedHereRef = useRef(
    new Map<string, { player: Player; confirmedAt: number | null }>(),
  );

  const loadPlayers = useCallback(async (matchData: Match) => {
    const { batting: battingTeamId, bowling: bowlingTeamId } =
      resolveSquadTeamIds(matchData);

    if (!battingTeamId || !bowlingTeamId) return;

    const startedAt = Date.now();
    try {
      const [battingResult, bowlingResult] = await Promise.all([
        getTeamPlayers(battingTeamId),
        getTeamPlayers(bowlingTeamId),
      ]);
      // Not read: the squads on screen stay.
      const failed = battingResult.error ?? bowlingResult.error;
      if (failed) throw new Error(failed);
      // A player put in a squad on this screen whose addition is still
      // queued is not on the server yet: they stay in the list (chosen,
      // perhaps bowling), whatever is read meanwhile.
      // (From the queue itself too: it outlives a reload of the page.)
      const added = addedHereRef.current;
      for (const [id, entry] of added) {
        // This read began after the server had them: it is its word.
        if (entry.confirmedAt !== null && startedAt > entry.confirmedAt) {
          added.delete(id);
        }
      }
      const queuedFor = (teamId: string): Player[] => [
        ...queuedAdditions(matchId, teamId),
        ...[...added.values()]
          .map((entry) => entry.player)
          .filter((p) => p.team_id === teamId),
      ];
      const fetchedBatting = [
        ...((battingResult.data as Player[]) || []).filter(
          (p) => p && p.team_id === battingTeamId,
        ),
        ...queuedFor(battingTeamId),
      ];

      const fetchedBowling = [
        ...((bowlingResult.data as Player[]) || []).filter(
          (p) => p && p.team_id === bowlingTeamId,
        ),
        ...queuedFor(bowlingTeamId),
      ];

      // The squads as the server has them now: a player removed in the
      // Squads dialog leaves the lists (nothing held here is merged back).
      // Someone in both squads stays in both: they belong to the side they
      // first bat or bowl for (`sideRuleOf`), not to whichever loaded first.
      const updatedBatting = Array.from(
        new Map(fetchedBatting.map((p) => [p.user_id, p])).values(),
      );
      playersRef.current.batting = updatedBatting;
      setBattingTeamPlayers(updatedBatting);

      const updatedBowling = Array.from(
        new Map(fetchedBowling.map((p) => [p.user_id, p])).values(),
      );
      playersRef.current.bowling = updatedBowling;
      setBowlingTeamPlayers(updatedBowling);

      loadedSquadTeamsRef.current = {
        batting: battingTeamId,
        bowling: bowlingTeamId,
      };
    } catch (err) {
      console.error("Error loading squad players:", err);
    }
  }, [resolveSquadTeamIds, matchId]);

  /**
   * Whoever was put in a squad here by an action given up is out of it again,
   * at once: picked, their balls would be nobody's.
   */
  const takeOut = useCallback((givenUp: QueuedAddSquadPlayer[]) => {
    if (givenUp.length === 0) return;
    const ids = new Set(givenUp.map((a) => a.payload.userId));
    for (const id of ids) addedHereRef.current.delete(id);
    // The rows made here go by the player's id, the server's by their own.
    const stays = (p: Player) => !ids.has(p.id);
    const { batting, bowling } = playersRef.current;
    playersRef.current = {
      batting: batting.filter(stays),
      bowling: bowling.filter(stays),
    };
    setBattingTeamPlayers(playersRef.current.batting);
    setBowlingTeamPlayers(playersRef.current.bowling);
  }, []);

  /**
   * The server's confirmed state (`getScoringState` or built from a reply's
   * delta) and the stored documents behind it (instant scoring's base).
   */
  const snapshotRef = useRef<Snapshot | null>(null);
  /** The squads as the server has them now, behind the screen. */
  const readSquads = useCallback(() => {
    const shown = snapshotRef.current?.match;
    if (shown) void loadPlayers(shown);
  }, [loadPlayers]);
  /**
   * Whether the session's user may score, as the server answered with the
   * state (`getScoringState`'s `access`); null until it has.
   */
  const [access, setAccess] = useState<ScoringAccess | null>(null);
  /** The screen shows this device's copy: the server has not answered yet. */
  const [fromDevice, setFromDevice] = useState(false);
  /** How often this page came back from under another one of the match (the phone app). */
  const [uncovered, setUncovered] = useState(0);
  /**
   * When the server last answered who may score; null: not yet, or it is
   * to be asked again with the next read (it refused what was sent).
   */
  const accessAnsweredAtRef = useRef<number | null>(null);
  /**
   * The confirmed state this device kept (`getConfirmedState`), read when
   * the screen opened from it without signal: what an undo on the device
   * rebuilds from when the screen has no confirmed state of its own.
   */
  const deviceConfirmedRef = useRef<Snapshot | null>(null);
  const baseRef = useRef<PredictionBase | null>(null);
  /**
   * What the server has saved and the confirmed state does not hold yet, in
   * order: the next save is already on its way, or the state is being read
   * again. Gone from the queue, yet still part of the score on screen. A ball
   * tapped in between was entered against a score without them, and the
   * server refused it as if another phone had scored.
   */
  const savedRef = useRef<QueuedAction[]>([]);
  /** Everything the confirmed state does not hold yet, in order. */
  const notConfirmed = useCallback(
    () => [...savedRef.current, ...getPendingActions(matchId)],
    [matchId],
  );
  /**
   * The corrections among it, shown on the balls that were read before them.
   * Taken back or refused, one is gone from here, and so from the screen.
   */
  const [corrections, setCorrections] = useState<QueuedAction[]>([]);
  /** An undo that only the server can work out waits for its answer. */
  const [takingBack, setTakingBack] = useState(false);
  const noteCorrections = useCallback(() => {
    const waiting = notConfirmed();
    const now = waiting.filter(isCorrection);
    setCorrections((was) => (was.length || now.length ? now : was));
    setTakingBack(awaitsUndo(waiting));
  }, [notConfirmed]);
  const shownDeliveries = useMemo(
    // An instant one is in the score already. One being taken back stays
    // until it is gone from the score too.
    () => withCorrections(rawDeliveries, corrections.filter((a) => changesBalls(a) && !a.instant)),
    [rawDeliveries, corrections],
  );
  /** The strip, with the balls as corrected. */
  const shownBalls = useMemo(
    () =>
      lastBalls.map((label, i) => {
        const ball = ballBehind(lastBalls, shownDeliveries, i);
        return ball && !rawDeliveries.includes(ball) ? deliveryLabel(ball) : label;
      }),
    [lastBalls, rawDeliveries, shownDeliveries],
  );
  /** Who bowled the last over, kept once the next one has begun and it is off the strip. */
  const [lastOver, setLastOver] = useState<{ at: string; by: (string | null | undefined)[] }>();
  const lastOverNumber = (match?.current_over ?? 0) - 1;
  const lastOverAt = `${match?.current_innings}.${lastOverNumber}`;
  useEffect(() => {
    const balls = shownDeliveries.filter((d) => d.over_number === lastOverNumber);
    if (balls.length > 0) setLastOver({ at: lastOverAt, by: balls.map((d) => d.bowler_id) });
  }, [shownDeliveries, lastOverNumber, lastOverAt]);
  /** Who may not bowl this over: two when one could not finish the last. */
  const lastOverBowlerIds = useMemo(() => {
    const by = lastOver?.at === lastOverAt ? lastOver.by : [];
    // Without the one who ended it, it has gone to another since.
    const bowled = by.includes(lastOverBowlerId) ? by : [];
    return [...new Set([lastOverBowlerId, ...bowled])].filter((id) => id != null);
  }, [lastOver, lastOverAt, lastOverBowlerId]);
  /** Kept on the device too, for a page opened again without signal. */
  const setSaved = useCallback(
    (actions: QueuedAction[]) => {
      savedRef.current = actions;
      setSavedUnread(matchId, actions);
      noteCorrections();
    },
    [matchId, noteCorrections],
  );
  /** What the server has of this screen's, by queue id. */
  const appliedRef = useRef(new Set<string>());
  const hearSaved = useCallback((action: QueuedAction) => {
    appliedRef.current.add(action.queueId);
    const added = isSquadAddition(action)
      ? addedHereRef.current.get(action.payload.userId)
      : null;
    if (added) added.confirmedAt = Date.now();
    optionsRef.current?.onSaved?.(action);
  }, []);
  /** The server has `action`; the confirmed state does not hold it yet. */
  const noteSaved = useCallback(
    (action: QueuedAction) => {
      setSaved([...savedRef.current, action]);
      hearSaved(action);
    },
    [setSaved, hearSaved],
  );
  /** Where in its over a ball stood before it was saved, by the id it had until then. */
  const placesRef = useRef(new Map<string, number>());
  useEffect(() => {
    for (const d of rawDeliveries) {
      if (!isPendingBallId(d.id)) continue;
      const over = rawDeliveries.filter((x) => x.over_number === d.over_number);
      placesRef.current.set(d.id, over.indexOf(d));
    }
  }, [rawDeliveries]);
  /** Re-read the queue's counts, dead letters, refused head and corrections. */
  const refreshQueueState = useCallback(() => {
    setPendingCount(getPendingCount(matchId));
    setDeadLetters(getDeadLetterActions(matchId));
    setRefusedHead(refusedHeadAction(matchId));
    noteCorrections();
  }, [matchId, noteCorrections]);
  /** Whether the server may have an action still queued: its reply is missing. */
  const unanswered = useCallback(
    () => getPendingActions(matchId).some((a) => a.sentAt && !a.refused),
    [matchId],
  );
  /** The answer to a ball sent on its own (`sendNow`): a flush waits for it, and does not send that ball too. */
  const ballOnItsWayRef = useRef<Promise<unknown> | null>(null);
  /** The flush in progress, and how many there have been. */
  const flushRef = useRef<Promise<FlushResult> | null>(null);
  const flushQueueRef = useRef<((how?: { read: boolean }) => Promise<FlushResult>) | null>(null);
  const flushesRef = useRef(0);
  /** Swaps of the batters on their way, by what was asked. */
  const swapsRef = useRef(new Map<string, Promise<{ error: string | null; queued: boolean }>>());
  /**
   * The screen is closed. What it still hears is not kept: the device's copy
   * with what was saved since is right, and the phone app may have read a
   * newer one meanwhile.
   */
  const closedRef = useRef(false);
  /** Closed, and the app or this match's page opened again sends the rest. */
  const isRelieved = useCallback(
    () => closedRef.current && (isSentWhenClosed() || ownerOf(matchId) !== undefined),
    [matchId],
  );
  useEffect(() => {
    closedRef.current = false;
    return () => void (closedRef.current = true);
  }, []);
  /** How `~/lib/queue-owner` has this page send all that waits, and knows it from another. */
  const sendHere = useCallback(
    (how?: { read: boolean }) => {
      endHold(matchId);
      return flushQueueRef.current?.(how);
    },
    [matchId],
  );
  /** Closed, or under another page of the match: that one keeps the score now. */
  const isAway = useCallback(
    () => closedRef.current || (ownerOf(matchId) ?? sendHere) !== sendHere,
    [matchId, sendHere],
  );
  // While open, this screen alone sends its queue (`~/lib/queue-owner`). What
  // the phone app was sending may have been refused just now.
  useEffect(() => {
    void sentElsewhere(matchId)?.then(refreshQueueState);
    // As the page before left it: what is saved from now on is added to it.
    savedRef.current = getSavedUnread(matchId);
    const close = ownQueue(
      matchId,
      sendHere,
      () => {
        // And as the page over this one left it.
        savedRef.current = getSavedUnread(matchId);
        setUncovered((times) => times + 1);
      },
      (action) => {
        // Once, though it may hear of it from its own flush as well.
        if (!appliedRef.current.has(action.queueId)) noteSaved(action);
      },
    );
    // Held back by the page under this one: nobody sees its question now.
    letGo(matchId);
    return () => {
      letGo(matchId);
      close();
    };
  }, [matchId, refreshQueueState, sendHere, noteSaved]);
  /**
   * The queued actions cannot be shown yet: the screen waits for the server
   * ("innings_end": a delivery that ended the innings, after which the next
   * innings or the result is the server's to decide).
   */
  const [awaiting, setAwaiting] = useState<"action" | "innings_end" | null>(
    null,
  );
  const awaitingServer = awaiting !== null;
  /**
   * Instant undo (`~/lib/scoring-undo`): for the recent balls the screen
   * saw happen, the state just before each (what the server's undo
   * restores); and for each queued undo, the state it shows
   * (`UndoTargets` in `~/lib/scoring-prediction`). Kept on the device so a
   * reload does not lose them.
   */
  const undoStackRef = useRef<UndoEntry<ShownState>[]>([]);
  const undoTargetsRef = useRef(new Map<string, ShownState>());
  /** Balls undone since the last scoring action, most recent last (redo). */
  const redoRef = useRef<UndoneBall[]>([]);
  const [undoNotice, setUndoNotice] = useState<UndoNotice | null>(null);
  /** A server undo is in progress (one the screen could not show at once). */
  const [undoing, setUndoing] = useState(false);
  const saveUndoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The state on screen, for saving "Restore ball" (set further down). */
  const shownForSaveRef = useRef<() => ShownState | null>(() => null);
  /** "Restore ball" read back from the device, checked once a state shows. */
  const savedRedoRef = useRef<unknown>(null);
  const restoreRedoRef = useRef<() => void>(() => {});
  /**
   * Puts what waits and is not on the screen there (set further down). `copied`:
   * the match of this device's copy, which has just been shown. `justSaved`:
   * the action that was, a moment ago.
   */
  const showOnItsWayRef = useRef<(copied?: Match, justSaved?: string) => void>(() => {});

  /** Save the undo history on the device (debounced; on page hide too). */
  const saveUndoHistory = useCallback(() => {
    if (typeof window === "undefined") return;
    // In the device store (`~/lib/device-store`); not saved (storage full
    // or blocked): after a reload undo then goes by the documents.
    saveUndoCopy(matchId, {
      v: 1,
      stack: undoStackRef.current.slice(-6),
      targets: [...undoTargetsRef.current.entries()],
      // Restore ball, so a reload (or the phone dropping the tab) keeps
      // offering it.
      redo: redoToSave(redoRef.current, shownForSaveRef.current()),
    });
  }, [matchId]);
  const scheduleUndoSave = useCallback(() => {
    if (saveUndoTimer.current) clearTimeout(saveUndoTimer.current);
    saveUndoTimer.current = setTimeout(saveUndoHistory, 400);
  }, [saveUndoHistory]);
  /** Clear the undo note and the redo list (a new scoring action). */
  const clearUndone = useCallback(() => {
    const offered = redoRef.current.length > 0;
    redoRef.current = [];
    setUndoNotice(null);
    // At once: the page under this one, or opened next, offers what is kept.
    if (offered) saveUndoHistory();
  }, [saveUndoHistory]);
  useEffect(() => {
    const flush = () => {
      if (isPageHidden()) saveUndoHistory();
    };
    window.addEventListener("pagehide", saveUndoHistory);
    const stopWatching = onPageVisibility(flush);
    return () => {
      window.removeEventListener("pagehide", saveUndoHistory);
      stopWatching();
      if (saveUndoTimer.current) clearTimeout(saveUndoTimer.current);
    };
  }, [saveUndoHistory]);
  /** The saved history, once, when the screen first has a state. */
  const restoreUndoHistory = useCallback(async () => {
    try {
      const saved = (await loadUndoHistory(matchId)) as {
        v?: number;
        stack?: unknown;
        targets?: unknown;
        redo?: unknown;
      } | null;
      if (saved?.v !== 1) return;
      if (!undoStackRef.current.length && Array.isArray(saved.stack)) {
        undoStackRef.current = saved.stack as UndoEntry<ShownState>[];
      }
      if (Array.isArray(saved.targets)) {
        for (const [id, state] of saved.targets as Array<[string, ShownState]>) {
          if (!undoTargetsRef.current.has(id)) undoTargetsRef.current.set(id, state);
        }
      }
      savedRedoRef.current = saved.redo ?? null;
    } catch {
      // Unreadable: start without it.
    }
  }, [matchId]);

  /** Players the squads were read again for, having shown up unknown. */
  const askedAboutRef = useRef(new Set<string>());

  /** Put a snapshot (confirmed or predicted) on screen. */
  const renderSnapshot = useCallback(async (data: Snapshot): Promise<void> => {
    const {
      match: m,
      strikerId: s,
      nonStrikerId: ns,
      bowlerId: b,
      lastOverBowlerId: lob,
      thisOverDeliveries,
    } = data;
    // Refetch squads only on first load or when the batting/bowling sides
    // change (innings swap). Squads are otherwise mutated locally via
    // handleAddPlayerInline, which explicitly reloads them.
    const teams = resolveSquadTeamIds(m);
    // The lists say themselves whose they are: an innings that ends on this
    // device swaps them, and may be shown again when only some of what was
    // scored is saved.
    const batFirst = playersRef.current.batting[0]?.team_id;
    const bowlFirst = playersRef.current.bowling[0]?.team_id;
    const inPlace = batFirst === teams.batting && bowlFirst === teams.bowling;
    const wrongWay = batFirst === teams.bowling && bowlFirst === teams.batting;
    const squadsFresh =
      inPlace &&
      loadedSquadTeamsRef.current?.batting === teams.batting &&
      loadedSquadTeamsRef.current?.bowling === teams.bowling;
    // The two sides swapping (an innings change, or undoing back into the
    // previous innings): the squads at hand, swapped, shown at once; then
    // refreshed in the background (a player added since, one in both).
    const swapped = !squadsFresh && (inPlace || wrongWay);
    // Someone at the crease or bowling whom this screen's squads do not
    // have (the other scorer added them from their phone): the squads are
    // read again, once for each, behind the screen.
    if (squadsFresh) {
      const known = new Set(
        [...playersRef.current.batting, ...playersRef.current.bowling].map(
          (p) => p.user_id,
        ),
      );
      const strangers = [s, ns, b].filter(
        (id): id is string =>
          Boolean(id) && !known.has(id!) && !askedAboutRef.current.has(id!),
      );
      if (strangers.length > 0) {
        for (const id of strangers) askedAboutRef.current.add(id);
        void loadPlayers(m);
      }
    }
    if (swapped) {
      const { batting, bowling } = playersRef.current;
      if (wrongWay) {
        playersRef.current = { batting: bowling, bowling: batting };
        setBattingTeamPlayers(bowling);
        setBowlingTeamPlayers(batting);
      }
      loadedSquadTeamsRef.current = {
        batting: teams.batting,
        bowling: teams.bowling,
      };
      void loadPlayers(m);
    } else if (!squadsFresh) {
      // Behind a score that is on the screen: it does not wait for them.
      const squads = loadPlayers(m);
      if (!localCtxRef.current) {
        await squads;
        // Another was shown meanwhile, and perhaps scored on: not back to this.
        if (localCtxRef.current) return;
      }
    }
    setMatch(m);
    setStrikerId(s);
    setNonStrikerId(ns);
    setCurrentBowlerId(b);
    setLastOverBowlerId(lob ?? null);
    // Ensure we do not display deliveries from a previous over if bowler has been set for a new over
    const currentOverDeliveries =
      b && (m.current_ball === 0 || !m.current_ball)
        ? thisOverDeliveries.filter((d) => d.over_number === m.current_over)
        : thisOverDeliveries;
    setRawDeliveries(currentOverDeliveries);
    setLastBalls(currentOverDeliveries.map(deliveryLabel));

    localCtxRef.current = buildContextFromMatch(
      m,
      s,
      ns,
      b,
      deliveriesThisOver(thisOverDeliveries, m.current_over),
    );
    setPendingCount(getPendingCount(matchId));
  }, [matchId, loadPlayers, resolveSquadTeamIds]);

  /** Names of the squads' players, for building snapshots from documents. */
  const squadNames = useCallback(() => {
    const names = new Map<string, { id: string; full_name: string | null }>();
    // Not taken into the squad, they may have played: what is queued names them.
    for (const { action: a } of getDeadLetterActions(matchId)) {
      if (!isSquadAddition(a)) continue;
      const { userId: id, name } = a.payload;
      names.set(id, { id, full_name: name });
    }
    for (const p of [
      ...playersRef.current.batting,
      ...playersRef.current.bowling,
    ]) {
      if (p.user_id && p.user) {
        names.set(p.user_id, { id: p.user.id, full_name: p.user.full_name });
      }
    }
    return names;
  }, [matchId]);

  /**
   * The last situation the scorer was asked to pick a batter / bowler for.
   * Asked once per situation: a confirmation or re-read of the same one
   * does not reopen a dialog the scorer closed.
   */
  const promptKeyRef = useRef<string | null>(null);
  const promptForNeeds = useCallback(
    (
      at: {
        status?: string | null;
        innings: number | null | undefined;
        balls: number | null | undefined;
        wickets: number | null | undefined;
        striker: string | null;
        nonStriker: string | null;
        /** Who bats on alone (`lone_batter_id`): nobody is asked for then. */
        lone: string | null | undefined;
        bowler: string | null;
      },
      fromAction: boolean,
    ) => {
      if (at.status !== "live") return;
      const settled = at.striker && (at.nonStriker || at.striker === at.lone);
      const need = !settled ? "batsman" : !at.bowler ? "bowler" : null;
      if (!need) {
        promptKeyRef.current = null;
        return;
      }
      const key = `${at.innings}:${at.balls}:${at.wickets}:${need}`;
      if (!fromAction && key === promptKeyRef.current) return;
      promptKeyRef.current = key;
      if (need === "batsman") {
        optionsRef.current?.onNeedsBatsman?.({
          inningsBreak:
            (at.innings ?? 1) >= 2 &&
            (at.balls ?? 0) === 0 &&
            !at.striker &&
            !at.nonStriker,
        });
      }
      else optionsRef.current?.onNeedsBowler?.();
    },
    [],
  );
  const needsOf = (snap: Snapshot) => {
    const inn = snap.match.innings?.find(
      (i) => i.innings_number === snap.match.current_innings,
    );
    return {
      status: snap.match.status,
      innings: snap.match.current_innings,
      balls: inn?.total_balls,
      wickets: inn?.total_wickets,
      striker: snap.strikerId,
      nonStriker: snap.nonStrikerId,
      lone: inn?.lone_batter_id,
      bowler: snap.bowlerId,
    };
  };

  /**
   * Show the confirmed state with what is still queued applied on top
   * (`foldPending`), up to a correction that cannot be predicted. Null when
   * something scored in offline mode waits: it is on the screen as the phone
   * worked it out, and stays until the server has it all. Without it the
   * score would go back, to an innings that is over perhaps, and what is
   * tapped there would be refused.
   */
  const renderShown = useCallback(async function show(): Promise<Snapshot | null> {
    const confirmed = snapshotRef.current;
    if (!confirmed) return null;
    const pending = notConfirmed();
    if (localCtxRef.current && pending.some(inOfflineMode)) return null;
    const first = !localCtxRef.current;
    const folded = foldPending(
      { snapshot: confirmed, base: baseRef.current },
      pending,
      squadNames(),
      undefined,
      undoTargetsRef.current,
    );
    const stop = folded.endsInnings ? undefined : pending[folded.applied];
    // On the screen since it was made: a read brings two overs, not its ball.
    if (localCtxRef.current && stop?.instant && changesBalls(stop)) return null;
    // The keys stay on while a correction waits.
    const keysOn = stop && !inOfflineMode(stop) && (!stop.instant || changesBalls(stop));
    setAwaiting(keysOn ? null : awaitingOf(folded));
    await renderSnapshot(folded.state.snapshot);
    // The first one waited for the squads: who has just come in has a name
    // only now, and more may have been read or scored meanwhile.
    return (first ? await show() : null) ?? folded.state.snapshot;
  }, [notConfirmed, renderSnapshot, squadNames]);

  /** A new confirmed state from the server, shown with what is still queued. */
  const applySnapshot = useCallback(
    async (data: Snapshot, base: PredictionBase | null): Promise<void> => {
      if (isAway()) return;
      const prev = snapshotRef.current
        ? { snapshot: snapshotRef.current, base: baseRef.current }
        : null;
      const offered = redoToSave(redoRef.current, shownForSaveRef.current());
      snapshotRef.current = data;
      baseRef.current = base;
      setFromDevice(false);
      // Saved with a correction, a pick or an Undo, `prev` is not the state before it.
      const since = savedRef.current.filter((a) => !isSquadAddition(a));
      const own = since.length === 1 && LOG_ENTRY_TYPES.has(since[0]!.type);
      // Every caller's `data` is from after these were saved.
      setSaved([]);
      // Another phone has scored since: put back now, the ball would count
      // after theirs.
      if (offered && !restoredRedo(offered, shownForSaveRef.current()).length) clearUndone();
      cacheConfirmedState<ShownState>(matchId, { snapshot: data, base });
      // One ball-log entry since the last confirmed state (a ball on the
      // waiting path, a co-scorer's, a retirement): the state before it is
      // that last state, when it holds the crease the ball was bowled with.
      // A ball this screen predicted already has its entry.
      const entry = prev ? entryForChange(prev, { snapshot: data, base }, own) : null;
      if (
        entry &&
        !undoStackRef.current.some((e) => e.ballSeq === entry.ballSeq) &&
        (!entry.ball ||
          entry.ball.isEvent ||
          (entry.ball.batsmanId === prev!.snapshot.strikerId &&
            entry.ball.nonStrikerId === prev!.snapshot.nonStrikerId &&
            entry.ball.bowlerId === prev!.snapshot.bowlerId))
      ) {
        undoStackRef.current = pushEntry(undoStackRef.current, entry);
        scheduleUndoSave();
      }
      const shown = await renderShown();
      // Nobody bowls the next over of an innings whose last ball waits.
      const over = localCtxRef.current && isInningsOver(localCtxRef.current);
      if (shown && !over) promptForNeeds(needsOf(shown), false);
      // An undone ball goes back only to those it was bowled to and by: they
      // may have changed elsewhere since (a wrong player replaced).
      const ball = redoRef.current.at(-1);
      if (
        shown &&
        ball &&
        notConfirmed().length === 0 &&
        (ball.batsmanId !== shown.strikerId ||
          ball.nonStrikerId !== shown.nonStrikerId ||
          ball.bowlerId !== shown.bowlerId)
      ) {
        clearUndone();
      }
    },
    [matchId, setSaved, clearUndone, renderShown, scheduleUndoSave, promptForNeeds, notConfirmed, isAway],
  );

  /**
   * Reads the scoring state from the server and shows it. Throws when the
   * server cannot be reached, including no answer within SYNC_TIMEOUT_MS
   * (a connection that stalled while the phone switched networks).
   */
  const readFromServer = useCallback(
    async function read(
      /** What the device is still reading, wanted before the state shows. */
      device?: Promise<unknown>,
      /** Asked once the answer is in: may it still be shown? */
      mayShow: () => boolean = () => true,
    ): Promise<boolean> {
    if (isAway()) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The screen's first read also asks who may score (`ScoringAccess`),
    // and so does a read once that answer is some minutes old: someone
    // taken off the match meanwhile must not keep a keypad whose every
    // ball is refused. Asked again too until it is answered (a read that
    // got no answer, a server that could not say who was asking).
    const answeredAt = accessAnsweredAtRef.current;
    const shownBefore = snapshotRef.current;
    const queued = getPendingActions(matchId);
    const saved = new Set(savedRef.current.map((a) => a.queueId));
    const ask =
      answeredAt === null || Date.now() - answeredAt > ACCESS_FRESH_MS;
    const result = await Promise.race([
      getScoringState(matchId, ask ? { access: true } : undefined),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("No answer from the server")),
          SYNC_TIMEOUT_MS,
        );
      }),
    ]).finally(() => clearTimeout(timer));
    // Read while the server was asked, not before: waited for a moment at
    // most (a phone's storage that does not answer never holds the screen).
    if (device) await atMost(device, DEVICE_WAIT_MS);
    const access = (result as { access?: ScoringAccess }).access;
    if (access) {
      accessAnsweredAtRef.current = Date.now();
      setAccess(access);
    }
    if (result.error || !result.data) return false;
    // A newer state came in while this one was read: never back to it.
    if (snapshotRef.current !== shownBefore || !mayShow() || isAway()) return false;
    const applied = (result as { applied?: string[] }).applied ?? [];
    // Saved while this was read, and not in it: it is older than that, and
    // shown now it would lose the ball. (The server keeps no squad addition.)
    const since = savedRef.current.filter((a) => !saved.has(a.queueId));
    if (
      [...queued, ...since].some(
        (a) => !applied.includes(a.queueId) && !isQueued(matchId, a.queueId) && !isSquadAddition(a),
      )
    ) {
      return read(undefined, mayShow);
    }
    // What it holds of the queue goes first (its reply was lost).
    const held = dropSaved(matchId, applied);
    held.forEach(hearSaved);
    if (held.length > 0) refreshQueueState();
    // What is on its way too: it is on the screen now, its answer may get lost.
    for (const id of applied) appliedRef.current.add(id);
    await applySnapshot(
      result.data as unknown as Snapshot,
      (result as { base?: PredictionBase | null }).base ?? null,
    );
    return true;
    },
    [matchId, applySnapshot, refreshQueueState, hearSaved, isAway],
  );

  /**
   * {@link readFromServer}, never throwing: when the server cannot be
   * reached the screen stays as it is and scoring carries on (actions are
   * queued on the device and sent once the connection is back); the next
   * reply, action or live_state change reads again. Without this, a read
   * hanging on a dead connection kept the keypad disabled until a reload.
   */
  const readBack = useCallback(async () => {
    // The reply to a save is missing: a read may or may not hold it, and
    // the ball would count twice. It is sent again shortly, which says.
    if (unanswered()) return false;
    return readFromServer().catch(() => false);
  }, [readFromServer, unanswered]);

  /**
   * {@link readBack} for everything but the flush itself (another phone's
   * change, a dialog's own save): with nothing of this screen's on its way
   * meanwhile, as such a read may or may not hold it, and a ball would count
   * twice or not at all. Read again when something was sent while it ran; not
   * read while a save's reply is missing (sent again shortly, which says).
   */
  const syncFromDb = useCallback(async (): Promise<boolean> => {
    for (let tries = 0; tries < 5; tries += 1) {
      await flushRef.current;
      if (unanswered()) await flushQueueRef.current?.();
      if (unanswered()) return false;
      const flushes = flushesRef.current;
      const alone = () =>
        !flushRef.current && flushesRef.current === flushes;
      const read = await readFromServer(undefined, alone).catch(() => null);
      if (read !== false || alone()) return read === true;
    }
    return false;
  }, [readFromServer, unanswered]);

  /**
   * After a mutation that answered with the documents it committed: the
   * same state `syncFromDb` would read, built from them (no request);
   * re-reads when they are not enough (see `~/lib/scoring-delta`).
   */
  const applyDelta = useCallback(
    async (delta: ScoringDelta | null | undefined): Promise<boolean> => {
      const prev = snapshotRef.current;
      const next = prev ? applyScoringDelta(prev, delta, squadNames()) : null;
      if (!next || !delta) return syncFromDb();
      await applySnapshot(next, baseWithDelta(baseRef.current, next, delta));
      return true;
    },
    [applySnapshot, syncFromDb, squadNames],
  );

  /**
   * Follow a change made elsewhere (a co-scorer) from the documents it
   * wrote, named by `live_state` (`useLiveResync`): reads those `innings`
   * and current-innings `overs` docs (public reads) instead of the whole
   * state. False when they are not enough; the caller then re-reads.
   */
  const syncFromLive = useCallback(
    async (changes: LiveChanges): Promise<boolean> => {
      const prev = snapshotRef.current;
      const reads = prev ? liveResyncReads(prev, changes) : null;
      if (!prev || !reads || flushRef.current) return false;
      const flushes = flushesRef.current;
      const db = getFirebaseDb();
      const [innings, overs] = await Promise.all([
        Promise.all(
          reads.innings.map((id) => readDoc<InningsRow>(db, "innings", id)),
        ),
        Promise.all(
          reads.overs.map((id) => readDoc<OversRow>(db, "overs", id)),
        ),
      ]);
      if (innings.some((d) => !d)) return false;
      const inningsDocs = innings.map((d, i) => ({ ...d!, id: reads.innings[i]! }));
      const next = applyLiveResync(
        prev,
        inningsDocs,
        reads.overs.map((id, i) => [id, overs[i] ?? null] as const),
        squadNames(),
      );
      // The screen moved on (an own action) while these were read.
      if (
        !next ||
        snapshotRef.current !== prev ||
        flushesRef.current !== flushes ||
        unanswered()
      ) {
        return false;
      }
      await applySnapshot(
        next,
        baseWithDocs(
          baseRef.current,
          next,
          inningsDocs,
          // A missing over was emptied (an undo): it has no ball now.
          reads.overs.map((id, i) => {
            const o = overs[i];
            if (o) return { ...o, id };
            const cut = id.lastIndexOf("_");
            return {
              id,
              match_id: prev.match.id,
              innings_id: id.slice(0, cut),
              over_number: Number(id.slice(cut + 1)),
              balls: [],
              updated_at: null,
            };
          }),
        ),
      );
      return true;
    },
    [applySnapshot, squadNames, unanswered],
  );

  const loadMatch = useCallback(async () => {
    const shown = snapshotRef.current;
    const result = await getMatch(matchId).catch(() => null);
    // Not over an Undo made meanwhile, nor without a ball that still waits.
    if (!result || snapshotRef.current !== shown || notConfirmed().length > 0) return;
    if (result.error) {
      setError(result.error);
    } else if (result.data) {
      setMatch(result.data as Match);
    }
  }, [matchId, notConfirmed]);

  useEffect(() => {
    let cancelled = false;
    /**
     * The last state seen on this device (server state plus every action
     * queued since), so the screen opens and scores without the network.
     */
    const restoreFromCache = async (asking = false): Promise<boolean> => {
      // Unreadable copies read as none (they never throw; this is a guard).
      const [cached, confirmed] = await Promise.all([
        getCachedMatchData(matchId),
        getConfirmedState<ShownState>(matchId),
      ]).catch(() => [null, null] as const);
      // Asked meanwhile, the server may have answered by now.
      if (!cached || cancelled || (asking && localCtxRef.current)) return false;
      deviceConfirmedRef.current = confirmed?.snapshot ?? null;
      // With the players whose addition is still queued: the copy was kept
      // when a state last showed, which can be before they were added.
      const cachedTeams = resolveSquadTeamIds(cached.match);
      const withQueued = (list: Player[], teamId: string | null | undefined) =>
        Array.from(
          new Map(
            [...list, ...(teamId ? queuedAdditions(matchId, teamId) : [])].map(
              (p) => [p.user_id, p],
            ),
          ).values(),
        );
      const cachedBatting = withQueued(
        cached.battingTeamPlayers,
        cachedTeams.batting,
      );
      const cachedBowling = withQueued(
        cached.bowlingTeamPlayers,
        cachedTeams.bowling,
      );
      playersRef.current = { batting: cachedBatting, bowling: cachedBowling };
      setMatch(cached.match);
      setBattingTeamPlayers(cachedBatting);
      setBowlingTeamPlayers(cachedBowling);
      // Given up while no page was open.
      takeOut(getDeadLetterActions(matchId).map((d) => d.action).filter(isSquadAddition));
      setStrikerId(cached.strikerId);
      setNonStrikerId(cached.nonStrikerId);
      setCurrentBowlerId(cached.bowlerId);
      setLastOverBowlerId(cached.lastOverBowlerId);
      setLastBalls(cached.lastBalls ?? []);
      const before = localCtxRef.current;
      const now = buildContextFromMatch(
        cached.match,
        cached.strikerId,
        cached.nonStrikerId,
        cached.bowlerId,
        cached.deliveriesInOver ?? 0,
      );
      localCtxRef.current = now;
      // Scored on the page that was over this one: put back now, the ball
      // would count after that.
      if (before && !isSameScore(before, now)) clearUndone();
      setPendingCount(getPendingCount(matchId));
      loadedSquadTeamsRef.current = resolveSquadTeamIds(cached.match);
      // The confirmed state and its documents: predicting from them shows
      // what is queued exactly as online, and keeps instant scoring and
      // undo working offline. Also behind what was scored in offline mode
      // (the copy shows that): without them the next ball goes with no
      // score to it, and what the other scorer entered too counts twice.
      if (!asking && confirmed?.base) {
        snapshotRef.current = confirmed.snapshot;
        baseRef.current = confirmed.base;
        void renderShown();
      }
      showOnItsWayRef.current(cached.match);
      setFromDevice(true);
      if (!asking && !uncovered) toast.info("Offline: showing the score saved on this device");
      return true;
    };
    const init = async () => {
      try {
        // Not read while its balls are still on their way, from the app or
        // from this page as it was open before. Back from under another one it
        // waits for nothing: it is on the screen, with its old score.
        if (!uncovered) {
          await Promise.all([
            sentElsewhere(matchId),
            atMost(flushInProgress(matchId) ?? Promise.resolve(), HAND_OVER_MS),
          ]);
        }
        // This match's copies, and those of matches with queued actions,
        // are kept; other matches' copies go when older than a day or past
        // the few saved last. Copies left in localStorage from before move
        // out of it: a full one stopped picks being queued, so sent (12 Dec).
        const keep = new Set([matchId, ...matchesWithPendingActions()]);
        // The device's housekeeping runs behind the screen, never before
        // it: the server is asked at once, and the undo history is read
        // meanwhile (a storage that is slow to answer, or does not, cost
        // the scorer ten seconds of a blank screen otherwise).
        void moveLegacyCopies(keep)
          .catch(() => 0)
          .then(() => pruneDeviceCopies(keep))
          .catch(() => 0);
        pruneOldDeadLetters(matchId);
        savedRef.current = getSavedUnread(matchId);
        noteCorrections();
        requestPersistentStorage();
        reportStorageFilling();
        const history = restoreUndoHistory();
        // "Restore ball" is checked against the state on screen, so only
        // once one shows (below); and again when the history comes in
        // after that, on a phone whose storage was slow to answer.
        let shown = false;
        void history.then(() => {
          if (!cancelled && shown) restoreRedoRef.current();
        });
        // Offline: don't wait for a server call that cannot succeed. What was
        // scored on the page over this one is on the device too: shown at
        // once, and read behind it (`fromDevice`).
        let fromDevice = false;
        if (isOfflineNow() || uncovered) {
          await atMost(history, DEVICE_WAIT_MS);
          fromDevice = await restoreFromCache();
        }
        if (!fromDevice) {
          try {
            // What was scored in offline mode only the phone's copy shows,
            // and a correction of a ball that is not read again.
            const device = notConfirmed().some((a) => inOfflineMode(a) || changesBalls(a))
              ? Promise.all([history, restoreFromCache(true)])
              : history;
            await readFromServer(device);
          } catch {
            // Server unreachable — fall back to the device copy.
            await atMost(history, DEVICE_WAIT_MS);
            await restoreFromCache();
          }
        }
        shown = true;
        restoreRedoRef.current();
        // Not again on what was read since: the other scorer's ball may be the
        // same one.
        if (!deviceConfirmedRef.current) showOnItsWayRef.current();
      } finally {
        // Whatever the device's storage does, the screen does not stay
        // loading.
        if (!cancelled) setLoading(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [readFromServer, matchId, uncovered, restoreUndoHistory, notConfirmed, noteCorrections, renderShown, resolveSquadTeamIds, takeOut, clearUndone]);

  // The one place the copy is kept: what a handler has is from before its tap.
  useEffect(() => {
    if (!match) return;
    cacheMatchData(matchId, {
      match,
      battingTeamPlayers,
      bowlingTeamPlayers,
      strikerId,
      nonStrikerId,
      bowlerId: currentBowlerId,
      lastOverBowlerId,
      lastBalls,
      // The local context follows every change this copy shows.
      deliveriesInOver: localCtxRef.current?.deliveriesInOver ?? 0,
    });
  }, [
    matchId,
    match,
    battingTeamPlayers,
    bowlingTeamPlayers,
    strikerId,
    nonStrikerId,
    currentBowlerId,
    lastOverBowlerId,
    lastBalls,
  ]);

  /** Queued actions are being sent. */
  const [isSaving, setIsSaving] = useState(false);
  /** The last attempt left actions queued (no connection, or refused). */
  const [syncStuck, setSyncStuck] = useState(false);
  const retryRef = useRef<{
    timer: ReturnType<typeof setTimeout> | null;
    attempt: number;
  }>({ timer: null, attempt: 0 });

  /**
   * The server applied `actions` and answered with `next`: tell when the
   * prediction the screen showed for them differs (it should not: it is
   * the engine's own computation), so a drift shows in the server log.
   */
  const checkPrediction = useCallback(
    (
      before: { snapshot: Snapshot; base: PredictionBase | null },
      actions: QueuedAction[],
      next: Snapshot,
    ) => {
      if (!actions.length || actions.some((a) => !a.instant)) return;
      const folded = foldPending(
        before,
        actions,
        squadNames(),
        undefined,
        undoTargetsRef.current,
      );
      if (folded.applied !== actions.length || folded.endsInnings) return;
      const predicted = shownFigures(folded.state.snapshot);
      const server = shownFigures(next);
      if (predicted === server) return;
      // A correction is taken whatever another phone has scored since.
      const lastSeq = (state: Snapshot) =>
        Math.max(...(state.match.innings ?? []).map((i) => i.last_ball_seq ?? 0));
      if (lastSeq(folded.state.snapshot) !== lastSeq(next)) return;
      console.warn("Instant scoring: the prediction differed from the server", {
        predicted,
        server,
      });
      reportClientError({
        kind: "error",
        message: `Instant scoring prediction differed from the server (${actions
          .map((a) => a.type)
          .join(", ")})`,
        stack: JSON.stringify({ predicted, server }).slice(0, 4000),
      });
    },
    [squadNames],
  );

  /**
   * Say what changed beyond the ball itself, once the server has it: the
   * match's result, or the innings break.
   */
  const announceChange = useCallback(
    (before: Snapshot | null, after: Snapshot | null) => {
      if (!before || !after) return;
      if (
        after.match.status === "completed" &&
        before.match.status !== "completed"
      ) {
        toast.info(after.match.result_description ?? "Match completed");
        void loadMatch();
      } else if (after.match.current_innings !== before.match.current_innings) {
        toast.info("Innings break: choose the openers and the bowler");
      }
    },
    [loadMatch],
  );

  /**
   * After a pass: says whether actions are left queued by one that did not
   * end cleanly (`stuck`), and has them sent again shortly (`retry`: unless
   * the server said why it will not take them), each time a little later.
   * So is the state read again when that failed after a save: nothing else
   * would, and the keypad waits for it when the ball ended the innings.
   */
  const retryIfStuck = useCallback(function again(stuck: boolean, retry: boolean) {
    setSyncStuck(stuck);
    const state = retryRef.current;
    if (state.timer) clearTimeout(state.timer);
    state.timer = null;
    // Closed: nothing is read any more, and the phone app sends the rest.
    if (closedRef.current && (!stuck || isSentWhenClosed())) return;
    const unread = savedRef.current.length > 0;
    if (!stuck && !unread) {
      state.attempt = 0;
    } else if ((retry || unread) && !isOfflineNow()) {
      // No reply while "online" (a weak signal): try again shortly.
      const delay =
        RETRY_DELAYS[Math.min(state.attempt, RETRY_DELAYS.length - 1)]!;
      state.attempt += 1;
      state.timer = setTimeout(() => {
        state.timer = null;
        // Open again, on a new page: that one sends, and this one goes on
        // if it closes before it could.
        if (isRelieved()) return again(getPendingCount(matchId) > 0, true);
        void flushQueueRef.current?.();
      }, delay);
    }
  }, [matchId, isRelieved]);

  /** Sends what is queued, once; see {@link flushQueue}. */
  const flushPass = useCallback(
    async (manual: boolean, read = false): Promise<FlushResult> => {
      let sent = getSendableActions(matchId);
      if (sent.length === 0 && (read || savedRef.current.length > 0) && !isOfflineNow()) {
        // All of it saved, but the read after it got no answer; or asked for.
        const last = snapshotRef.current;
        await readBack();
        announceChange(last, snapshotRef.current);
        retryIfStuck(false, true);
        // Tapped while that was read: this pass is the one to send it.
        sent = getSendableActions(matchId);
      }
      if (sent.length === 0 || isOfflineNow()) {
        return { synced: 0, failed: sent.length ? 1 : 0 };
      }
      // Offline-mode work is announced; instant saves are quiet, and so is
      // a player put in the squad (it changes nothing on the score).
      const loud =
        manual || sent.some((a) => !a.instant && !isSquadAddition(a));
      // The banner and the save status show it; no toast.
      if (loud) setIsProcessing(true);
      setIsSaving(true);
      const before = snapshotRef.current
        ? { snapshot: snapshotRef.current, base: baseRef.current }
        : null;
      // An earlier save is still to be read back (that read failed): this
      // one's documents alone do not bring the state up to date.
      const behind = savedRef.current.length > 0;
      // Under way since the page before this one: its answer can be from
      // before the score that was read here.
      const joined = flushInProgress(matchId) !== undefined;
      const notSaved = () => getDeadLetterActions(matchId);
      const already = new Set(notSaved().map((d) => d.action.queueId));
      let res: FlushResult = { synced: 0, failed: 1 };
      // Whatever happens below, the save status settles: a reply the
      // screen could not show left it on "Saving" for good.
      try {
        // Replayed through /api/scoring/replay, not server actions: their ids
        // change with each deploy, and this queue may predate the current build.
        // Each action carries its queue id as the idempotency key, so a replay
        // after a lost response is not applied twice.
        // How many left the queue by it, not by a read that held them.
        let left = 0;
        res = await flushPendingActions(matchId, postReplayBatch, {
          onApplied: (action) => {
            left += 1;
            // To the page that is open now, if this one has closed: it counts
            // it too, or its next ball is refused as if another phone had
            // scored. Or kept for the one that opens next.
            if (tellOwner(matchId, action)) return;
            const unread = getSavedUnread(matchId);
            if (unread.some((a) => a.queueId === action.queueId)) return;
            setSavedUnread(matchId, [...unread, action]);
          },
        });

        refreshQueueState();
        const appliedIds = new Set(res.applied ?? []);
        const applied = sent.filter((a) => appliedIds.has(a.queueId));
        // Every applied action is one this pass knew of (not one queued while
        // it ran): only then can its prediction be compared.
        const knownAll = !behind && applied.length === appliedIds.size && left === appliedIds.size;
        // Given up by this pass: refused, or made after what was (also while
        // the pass ran).
        const givenUp = notSaved().filter((d) => !already.has(d.action.queueId));
        const dropped = givenUp.map((d) => d.action).filter(isSquadAddition);
        takeOut(dropped);
        // Its ball is still in the score: not to be put back once more.
        if (givenUp.some((d) => d.action.type === "undoLastBall")) clearUndone();
        if (res.rejected) {
          const { dependents } = res.rejected;
          const error = res.rejected.error.replace(/\.?\s*$/, ".");
          toast.error(
            dependents > 0
              ? `Not saved: ${error} What you entered after it was not saved either.`
              : `Not saved: ${error}`,
          );
          // Refused: perhaps this scorer no longer may. Asked with the read.
          accessAnsweredAtRef.current = null;
          // What was refused goes from the screen, before the score is read: on
          // a weak line that takes seconds, and Undo would take the entry before.
          await renderShown();
          await readBack();
        } else if (res.synced > 0) {
          if (applied.some((a) => !a.instant && !isSquadAddition(a))) {
            toast.success(
              `Synced ${res.synced} change${res.synced === 1 ? "" : "s"} made offline`,
            );
          }
          const next =
            before &&
            res.delta &&
            !behind &&
            !joined &&
            snapshotRef.current === before.snapshot
              ? applyScoringDelta(before.snapshot, res.delta, squadNames())
              : null;
          if (applied.length > 0 && applied.every(isSquadAddition)) {
            // Only players put in a squad: the score is as it was, with
            // nothing to apply and nothing to read again.
            setSaved(savedRef.current.filter((a) => !isSquadAddition(a)));
          } else if (next && res.delta) {
            if (knownAll) checkPrediction(before!, applied, next);
            await applySnapshot(
              next,
              baseWithDelta(before!.base, next, res.delta),
            );
          } else {
            // The answer's documents do not tell all (an undo's mostly):
            // re-read, then compare with what the screen showed for it.
            const read = await readBack();
            if (
              read &&
              knownAll &&
              before &&
              snapshotRef.current &&
              applied.some(isCorrection)
            ) {
              checkPrediction(before, applied, snapshotRef.current);
            }
          }
          // A delivery that ended the innings or the match (instant actions
          // wait for the server there; offline mode announces its own).
          if (before && applied.some((a) => a.instant)) {
            announceChange(before.snapshot, snapshotRef.current);
          }
        }
        const refused = givenUp.find((d) => !isSquadAddition(d.action));
        // Refused, and taken back here already: gone, with nothing to say.
        // But the score is not the one it was entered on.
        const gone =
          res.failed > 0 && res.synced === 0 && !givenUp.length && !getSendableActions(matchId).length;
        if ((refused || gone) && !res.rejected) {
          // On its own (offline mode): what was queued after it went on.
          if (refused) toast.error(`Not saved: ${refused.error.replace(/\.?\s*$/, ".")}`);
          accessAnsweredAtRef.current = null;
          await renderShown();
          await readBack();
        }
        if (dropped.length > 0 && !res.rejected) {
          // Given up without the pass being rejected as a whole (work
          // queued in offline mode): said here.
          const why = givenUp
            .find((d) => d.action === dropped[0])!
            .error.replace(/\.?\s*$/, ".");
          const names = dropped.map((a) => a.payload.name).join(", ");
          const card = snapshotRef.current?.match;
          const plays = ({ payload: p }: QueuedAddSquadPlayer) =>
            card && onCardFor(card, p.teamId).has(p.userId);
          toast.error(
            dropped.every(plays)
              ? `${names} ${dropped.length === 1 ? "plays" : "play"} on in this match, but could not be added to the squad: ${why}`
              : `${names} could not be added to the squad: ${why} Choose someone else, or add them again.`,
          );
        }
        // Refused for somebody who is in no squad, perhaps, or in one after
        // all ("Send them again").
        const isIn = (id: string) =>
          Object.values(playersRef.current).flat().some((p) => p.user_id === id);
        if (
          givenUp.length > 0 ||
          applied.some((a) => isSquadAddition(a) && !isIn(a.payload.userId))
        ) {
          readSquads();
        }
        if (res.errorCode) {
          toast.error(
            res.errorCode === "not_authenticated"
              ? "Sign in again to sync the queued actions. They are kept on this device."
              : res.errorCode === "unsupported_version"
                ? "The server cannot accept this app version's queued actions yet. They are kept on this device."
                : `Could not sync queued actions (${res.errorMessage ?? res.errorCode}). They are kept on this device.`,
          );
        } else if (res.failed > 0 && !res.rejected && loud && getSendableActions(matchId).length > 0) {
          toast.error(
            "Not saved yet. What you scored is kept on this device and will be sent again by itself.",
          );
        }

        // Undo states of actions no longer queued are not needed.
        const queued = new Set(notConfirmed().map((a) => a.queueId));
        for (const id of undoTargetsRef.current.keys()) {
          if (!queued.has(id)) undoTargetsRef.current.delete(id);
        }

        // Actions left queued by a pass that did not end cleanly (nothing
        // saved, or one of them unanswered or refused) are retried: nothing
        // else may come to send them (the keypad waits on a ball that ends
        // the innings).
        retryIfStuck(
          getSendableActions(matchId).length > 0 && (res.synced === 0 || res.failed > 0),
          !res.errorCode,
        );
        return res;
      } catch (err) {
        // The server has what it answered for; what the screen made of it
        // is put aside and its state read again.
        reportClientError({
          kind: "error",
          message: `Scoring: a reply could not be shown (${err instanceof Error ? err.message : String(err)})`,
        });
        await readBack();
        refreshQueueState();
        // What is still queued is sent again, as after any pass that did
        // not end cleanly.
        retryIfStuck(getSendableActions(matchId).length > 0, true);
        return res;
      } finally {
        setIsSaving(false);
        if (loud) setIsProcessing(false);
      }
    },
    [
      matchId,
      readBack,
      applySnapshot,
      squadNames,
      checkPrediction,
      announceChange,
      refreshQueueState,
      retryIfStuck,
      takeOut,
      readSquads,
      notConfirmed,
      setSaved,
      clearUndone,
      renderShown,
    ],
  );

  /**
   * Sends the queue in the background, one flush at a time, until it is
   * empty or stuck, but for a ball held back (`~/lib/held-ball`). A call while
   * one runs shares it (the running one picks up actions queued meanwhile).
   */
  const flushQueue = useCallback(
    (options?: { manual?: boolean; read?: boolean }): Promise<FlushResult> => {
      if (options?.manual) endHold(matchId);
      if (flushRef.current) return flushRef.current;
      if (isRelieved() || optionsRef.current?.maySend?.() === false) {
        return Promise.resolve({ synced: 0, failed: getPendingCount(matchId) });
      }
      // Another page of the match lies over this one: that one sends, or it
      // would not hear what is saved, and have the next ball refused. This one
      // goes on if it closes before it could.
      const onTop = ownerOf(matchId);
      if (onTop && onTop !== sendHere) {
        return Promise.resolve(onTop()).then(() => {
          refreshQueueState();
          const failed = getSendableActions(matchId).length;
          retryIfStuck(failed > 0, true);
          return { synced: 0, failed };
        });
      }
      flushesRef.current += 1;
      const run = (async () => {
        await ballOnItsWayRef.current;
        let res = await flushPass(options?.manual ?? false, options?.read);
        // Actions queued while the reply was being applied (a pass that
        // failed is retried later, not straight away).
        while (
          getSendableActions(matchId).length > 0 &&
          !isOfflineNow() &&
          !isRelieved() &&
          res.synced > 0 &&
          res.failed === 0 &&
          !res.errorCode &&
          !res.rejected
        ) {
          const more = await flushPass(false);
          res = {
            ...more,
            synced: res.synced + more.synced,
            applied: [...(res.applied ?? []), ...(more.applied ?? [])],
          };
        }
        if (isRelieved() && !res.errorCode) retryIfStuck(getPendingCount(matchId) > 0, true);
        return res;
      })().finally(() => {
        flushRef.current = null;
      });
      flushRef.current = run;
      return run;
    },
    [matchId, flushPass, isRelieved, retryIfStuck, refreshQueueState, sendHere],
  );
  useEffect(() => {
    flushQueueRef.current = flushQueue;
  }, [flushQueue]);

  // Opened online with actions still queued (a reload, the app reopened
  // later): sent once the first state shows, not only on the next tap. Or
  // saved and still not read, which the keys may wait for.
  const sentOnOpenRef = useRef(false);
  useEffect(() => {
    if (loading || sentOnOpenRef.current) return;
    sentOnOpenRef.current = true;
    if (notConfirmed().length > 0 && !isOfflineNow()) {
      void flushQueueRef.current?.();
    }
  }, [loading, notConfirmed]);

  // Queued by an action that was sent straight to the server and got no
  // reply: nothing else would send it before the next tap. (Nor a ball that is
  // held back no longer, should whoever let it go have missed it.)
  const heldBack = useHeldBall(matchId);
  useEffect(() => {
    if (loading || isOffline || pendingCount === 0 || getSendableActions(matchId).length === 0) return;
    if (!flushRef.current && !retryRef.current.timer) retryIfStuck(true, true);
  }, [loading, isOffline, pendingCount, heldBack, matchId, retryIfStuck]);

  /** Sends what waits, now that `maySend` says yes. */
  const sendQueued = useCallback(async (): Promise<void> => {
    // Before the first state shows, that is when it is sent (above).
    if (sentOnOpenRef.current && notConfirmed().length > 0 && !isOfflineNow()) await flushQueue();
  }, [notConfirmed, flushQueue]);

  /** The "Sync now" button. */
  const flushOfflineQueue = useCallback(
    () => flushQueue({ manual: true }),
    [flushQueue],
  );

  useEffect(() => {
    const retry = retryRef.current;
    const onVisible = () => {
      // Out of sight, nobody says where a ball went.
      if (isPageHidden()) letGo(matchId);
      else if (notConfirmed().length > 0) void flushQueueRef.current?.();
    };
    const stopWatching = onPageVisibility(onVisible);
    return () => {
      stopWatching();
      if (retry.timer) clearTimeout(retry.timer);
      retry.timer = null;
    };
  }, [matchId, notConfirmed]);

  /**
   * An action waited here for its turn or its answer, and another page is open
   * by now: that one sends or reads it. After the caller, who may queue it.
   */
  const passOn = useCallback(() => {
    if (isAway()) setTimeout(() => void ownerOf(matchId)?.());
  }, [matchId, isAway]);

  /**
   * Before sending an action straight to the server: replay anything still
   * queued first, so the server sees actions in the order they were made.
   * Returns false when the queue could not be emptied; the caller then
   * queues its action behind the others instead.
   */
  const drainQueue = useCallback(async (): Promise<boolean> => {
    endHold(matchId);
    // With what is saved but not read back yet: the flush reads it.
    if (notConfirmed().length === 0 && !flushRef.current) return true;
    await flushQueue();
    // The flush opened the keys: the caller's own action is still to go.
    setIsProcessing(true);
    passOn();
    return notConfirmed().length === 0;
  }, [matchId, notConfirmed, flushQueue, passOn]);

  /**
   * Sends one action now, through the replay route (stable across deploys,
   * unlike server action ids, so a deploy mid-match never breaks scoring).
   * `offline`: no answer (the caller queues it under the same id, so a
   * replay after a lost reply is not applied twice).
   */
  const sendNow = useCallback(
    async (
      type: QueuedAction["type"],
      payload: QueuedAction["payload"],
      queueId: string = newActionId(),
      /**
       * The score it was entered against (`basisNow`, before what waited
       * was sent): the other phone may have scored since.
       */
      entered: ScoreBasis | null = null,
    ): Promise<{
      error: string | null;
      delta: ScoringDelta | null;
      offline: boolean;
      queueId: string;
      /** The score it was sent against: kept with it when it has to wait. */
      basis?: ScoreBasis;
    }> => {
      const waits = LOG_ENTRY_TYPES.has(type);
      const now = { queueId, matchId, type, payload, enqueuedAt: Date.now(), unseen: waits } as QueuedAction;
      const action = entered
        ? { ...now, basis: entered }
        : // Sent once the queue is empty: the screen shows the confirmed
          // state, and what was saved since should a read of it have failed.
          withBasis(now, shownForSaveRef.current()?.snapshot);
      if (waits) enqueueAction(matchId, type, payload, queueId, { sent: true, unseen: true, basis: action.basis });
      // A ball is in the queue while it is on its way, unless the phone is
      // full. Closed or covered meanwhile, it stays there: who sends the rest
      // sends it again under its id, and hears. Gone from there by the time it
      // is answered, it was sent by another page, and that one counts it.
      const kept = isQueued(matchId, queueId);
      const isLeft = () => kept && isAway() && (isSentWhenClosed() || ownerOf(matchId) !== undefined);
      let gone = false;
      const settled = { error: null, delta: null, offline: false, queueId };
      try {
        const answer = postReplayBatch(toReplayBatch(matchId, [action])).finally(() => {
          gone = kept && !isQueued(matchId, queueId);
          if (kept && !isLeft()) removeAction(matchId, queueId);
        });
        if (waits) ballOnItsWayRef.current = answer.catch(() => undefined);
        const out = await answer;
        if (gone || isLeft()) return settled;
        if (!out.ok) {
          return {
            error:
              out.code === "not_authenticated"
                ? "Sign in again to keep scoring."
                : out.message,
            delta: null,
            offline: false,
            queueId,
          };
        }
        const result = out.response.results[0];
        if (result?.status === "applied" || result?.status === "duplicate") {
          // To the page that is open now, as in a flush.
          if (!tellOwner(matchId, action) && !appliedRef.current.has(queueId)) noteSaved(action);
          return { ...settled, delta: out.response.delta ?? null };
        }
        // Refused by the engine's rules (the batters or the score changed,
        // mostly on another phone): show what the server has, so the next
        // try starts from it rather than failing the same way.
        if (isRefused(result)) await syncFromDb();
        return {
          error: result?.error ?? "The server could not save that.",
          delta: null,
          offline: false,
          queueId,
        };
      } catch {
        // Or read since: queued as well, it would be in the score twice.
        if (gone || isLeft() || appliedRef.current.has(queueId)) return settled;
        return { ...settled, offline: true, basis: action.basis };
      } finally {
        passOn();
      }
    },
    [matchId, syncFromDb, noteSaved, isAway, passOn],
  );

  /**
   * Show what the server now has after an action of this screen's: from
   * the documents it committed, or one re-read; nothing patched in between.
   * `queueId`: that action, shown all the same when nothing can be read.
   */
  const confirmChange = useCallback(
    async (delta: ScoringDelta | null, queueId?: string) => {
      const before = snapshotRef.current;
      if (delta) await applyDelta(delta);
      else await syncFromDb();
      announceChange(before, snapshotRef.current);
      if (savedRef.current.length === 0) return;
      // Not read back (no answer): a ball is shown all the same, or it would
      // be entered once more, and it is read again shortly.
      showOnItsWayRef.current(undefined, queueId);
      retryIfStuck(false, true);
    },
    [applyDelta, syncFromDb, announceChange, retryIfStuck],
  );

  useEffect(() => {
    const handleOnline = async () => {
      setIsOffline(false);
      await flushQueue();
    };
    // No toast: the sync line under the header says it for as long as it
    // lasts, without covering the batters.
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [flushQueue]);

  /**
   * `refresh`: how to catch up with the server afterwards: the reply's
   * committed documents (`delta`), a re-read (default), or nothing when the
   * caller re-reads itself (`false`). `asks`: whether who comes in, or who
   * bowls, is asked for; not when more follows at once.
   */
  const applyState = (
    state: ScoringState,
    refresh: { delta: ScoringDelta | null | undefined } | boolean = true,
    asks = true,
  ) => {
    const catchUp = () =>
      refresh === false
        ? Promise.resolve(true)
        : refresh === true
          ? syncFromDb()
          : applyDelta(refresh.delta);
    setStrikerId(state.striker_id);
    setNonStrikerId(state.non_striker_id);

    // None yet too: the choice was taken back in an innings just opened.
    setCurrentBowlerId(state.needs_bowler ? null : (state.bowler_id ?? null));

    if (state.last_over_bowler_id) {
      setLastOverBowlerId(state.last_over_bowler_id);
    } else if (state.needs_bowler && state.last_bowler_id) {
      setLastOverBowlerId(state.last_bowler_id);
    }

    // The state has the bowler's overs only; what is bowled next is counted in balls.
    const bowlerBalls = localCtxRef.current?.bowlerBallsBowled;

    // Optimistically update match state so UI components reflect scores immediately
    setMatch((prev) => {
      if (!prev) return prev;
      const innings = prev.innings?.map((inn) => {
        if (inn.innings_number !== state.current_innings) return inn;

        let updatedBatting = (inn.batting_performances ?? []).map((bp) => {
          if (state.striker_id && bp.user_id === state.striker_id) {
            return {
              ...bp,
              runs_scored: state.striker_runs ?? bp.runs_scored,
              balls_faced: state.striker_balls ?? bp.balls_faced,
              is_current_batsman: true,
              is_striker: true,
            };
          }
          if (state.non_striker_id && bp.user_id === state.non_striker_id) {
            return {
              ...bp,
              runs_scored: state.non_striker_runs ?? bp.runs_scored,
              balls_faced: state.non_striker_balls ?? bp.balls_faced,
              is_current_batsman: true,
              is_striker: false,
            };
          }
          if (bp.user_id !== state.striker_id && bp.user_id !== state.non_striker_id) {
            const wasCurrent = bp.is_current_batsman || (strikerId && bp.user_id === strikerId) || (nonStrikerId && bp.user_id === nonStrikerId);
            const isDismissed = Boolean(state.is_wicket && wasCurrent);
            return {
              ...bp,
              is_current_batsman: false,
              is_striker: false,
              ...(isDismissed && state.dismissal_type !== "retired_hurt"
                ? { is_out: true, dismissal_type: state.dismissal_type ?? bp.dismissal_type }
                : {}),
            };
          }
          return bp;
        });

        if (state.striker_id && !updatedBatting.some((bp) => bp.user_id === state.striker_id)) {
          const strikerPlayer = battingTeamPlayers.find((p) => p.user_id === state.striker_id);
          updatedBatting.push({
            id: state.striker_id,
            match_id: prev.id,
            innings_id: inn.id,
            user_id: state.striker_id,
            runs_scored: state.striker_runs ?? 0,
            balls_faced: state.striker_balls ?? 0,
            fours: 0,
            sixes: 0,
            is_out: false,
            is_current_batsman: true,
            is_striker: true,
            user: {
              id: state.striker_id,
              full_name: state.striker_name ?? strikerPlayer?.user?.full_name ?? "Striker",
            },
          });
        }
        if (state.non_striker_id && !updatedBatting.some((bp) => bp.user_id === state.non_striker_id)) {
          const nonStrikerPlayer = battingTeamPlayers.find((p) => p.user_id === state.non_striker_id);
          updatedBatting.push({
            id: state.non_striker_id,
            match_id: prev.id,
            innings_id: inn.id,
            user_id: state.non_striker_id,
            runs_scored: state.non_striker_runs ?? 0,
            balls_faced: state.non_striker_balls ?? 0,
            fours: 0,
            sixes: 0,
            is_out: false,
            is_current_batsman: true,
            is_striker: false,
            user: {
              id: state.non_striker_id,
              full_name: state.non_striker_name ?? nonStrikerPlayer?.user?.full_name ?? "Non-Striker",
            },
          });
        }
        if (state.is_wicket && strikerId && !state.striker_id && !updatedBatting.some((bp) => bp.user_id === strikerId)) {
          const dismissedPlayer = battingTeamPlayers.find((p) => p.user_id === strikerId);
          updatedBatting.push({
            id: strikerId,
            match_id: prev.id,
            innings_id: inn.id,
            user_id: strikerId,
            runs_scored: 0,
            balls_faced: 1,
            fours: 0,
            sixes: 0,
            is_out: state.dismissal_type !== "retired_hurt",
            dismissal_type: state.dismissal_type ?? undefined,
            is_current_batsman: false,
            is_striker: false,
            user: {
              id: strikerId,
              full_name: dismissedPlayer?.user?.full_name ?? "Striker",
            },
          });
        }
        // Counted on this device, all who are out are known: one taken back is
        // in again, and a page opened again offers nobody who is out.
        if (state.out) {
          const { out } = state;
          updatedBatting = updatedBatting.map((bp) => {
            const gone = out.find((o) => o.user_id === bp.user_id);
            if (gone) return { ...bp, ...gone, is_out: true };
            return bp.is_out ? { ...bp, is_out: false, dismissal_type: null } : bp;
          });
          for (const gone of out) {
            if (updatedBatting.some((bp) => bp.user_id === gone.user_id)) continue;
            updatedBatting.push({
              ...gone,
              id: gone.user_id,
              match_id: prev.id,
              innings_id: inn.id,
              fours: 0,
              sixes: 0,
              is_out: true,
              is_current_batsman: false,
              is_striker: false,
              user: battingTeamPlayers.find((p) => p.user_id === gone.user_id)?.user,
            });
          }
        }

        const effectiveBowlerId =
          state.bowler_id ?? state.last_bowler_id ?? currentBowlerId;
        const effectiveOvers = state.bowler_overs ?? state.last_bowler_overs;
        const effectiveMaidens =
          state.bowler_maidens ?? state.last_bowler_maidens;
        const effectiveRuns = state.bowler_runs ?? state.last_bowler_runs;
        const effectiveWickets =
          state.bowler_wickets ?? state.last_bowler_wickets;

        let updatedBowling = inn.bowling_performances ?? [];
        if (effectiveBowlerId) {
          const exists = updatedBowling.some(
            (bp) => bp.user_id === effectiveBowlerId,
          );
          if (exists) {
            updatedBowling = updatedBowling.map((bp) => {
              if (bp.user_id === effectiveBowlerId) {
                return {
                  ...bp,
                  is_current_bowler:
                    !state.needs_bowler && bp.user_id === state.bowler_id,
                  overs_bowled: effectiveOvers ?? bp.overs_bowled,
                  balls_bowled: bowlerBalls ?? bp.balls_bowled,
                  maidens: effectiveMaidens ?? bp.maidens,
                  runs_conceded: effectiveRuns ?? bp.runs_conceded,
                  wickets_taken: effectiveWickets ?? bp.wickets_taken,
                };
              }
              return {
                ...bp,
                is_current_bowler:
                  !state.needs_bowler && bp.user_id === state.bowler_id,
              };
            });
          } else {
            const bowlerPlayer = bowlingTeamPlayers.find(
              (p) => p.user_id === effectiveBowlerId,
            );
            updatedBowling = [
              ...updatedBowling,
              {
                id: effectiveBowlerId,
                match_id: prev.id,
                innings_id: inn.id,
                user_id: effectiveBowlerId,
                overs_bowled: effectiveOvers ?? 0,
                balls_bowled: bowlerBalls ?? 0,
                maidens: effectiveMaidens ?? 0,
                runs_conceded: effectiveRuns ?? 0,
                wickets_taken: effectiveWickets ?? 0,
                wides: 0,
                no_balls: 0,
                is_current_bowler:
                  !state.needs_bowler && effectiveBowlerId === state.bowler_id,
                user: {
                  id: effectiveBowlerId,
                  full_name:
                    state.bowler_name ??
                    state.last_bowler_name ??
                    bowlerPlayer?.user?.full_name ??
                    "Bowler",
                },
              },
            ];
          }
        }

        return {
          ...inn,
          total_runs: state.total_runs,
          total_wickets: state.total_wickets,
          total_balls: state.total_balls,
          lone_batter_id: state.lone_batter_id,
          is_completed: state.innings_completed,
          batting_performances: updatedBatting,
          bowling_performances: updatedBowling,
        };
      });

      return {
        ...prev,
        status: (state.status as Match["status"]) ?? prev.status,
        current_innings: state.current_innings,
        current_over: state.current_over,
        current_ball: state.current_ball,
        innings,
      };
    });

    const delivery = state as unknown as {
      runs_scored?: number;
      extras?: number;
      extra_type?: string;
      is_wicket?: boolean;
    };
    const hasBallEvent =
      (delivery.runs_scored !== undefined && delivery.runs_scored !== null) ||
      (delivery.extras !== undefined && delivery.extras !== null) ||
      Boolean(delivery.is_wicket);
    if (hasBallEvent) {
      setLastBalls((prev) =>
        [...prev, deliveryLabel(delivery)].slice(-6),
      );
    }

    if (state.match_completed) {
      toast.info(state.result_description ?? "Match completed");
      return;
    }
    if (state.innings_break) {
      toast.info("Innings break: choose the openers and the bowler");
      void catchUp();
      return;
    }

    if (asks && !state.innings_completed && !state.match_completed) {
      promptForNeeds(
        {
          status: state.status,
          innings: state.current_innings,
          balls: state.total_balls,
          wickets: state.total_wickets,
          striker: state.needs_batsman ? null : state.striker_id,
          nonStriker: state.needs_batsman ? null : state.non_striker_id,
          lone: state.lone_batter_id,
          bowler:
            state.needs_bowler || state.over_completed
              ? null
              : (state.bowler_id ?? null),
        },
        true,
      );
    }

    if (typeof navigator === "undefined" || navigator.onLine) {
      void catchUp();
    }
  };

  /**
   * The score on the screen, when it is known for sure (all that waits is
   * predicted, or leaves the score alone); else the innings and the balls
   * counted here. Without it the server could not tell that another phone
   * scored meanwhile, and the same delivery would be on the card twice.
   * `undo`: what it takes back may have ended the innings; it is compared
   * with that one too.
   */
  const basisNow = (undo = false): ScoreBasis | null => {
    const confirmed = snapshotRef.current;
    if (!confirmed) return null;
    const pending = notConfirmed();
    const shown = foldPending(
      { snapshot: confirmed, base: baseRef.current },
      pending,
      squadNames(),
      undefined,
      undoTargetsRef.current,
    );
    const rest = pending.slice(shown.applied);
    // After the ball that ends an innings the next one counts, and that is
    // the server's to open.
    const counts = undo || !shown.endsInnings;
    if (counts && rest.every((a) => LEAVES_THE_SCORE.has(a.type))) {
      return basisOf(shown.state.snapshot);
    }
    // From what the server holds: a correction that is saved by now can have
    // added a ball. One that waits still can: not known.
    const counted = localCtxRef.current && scoreOnDevice(pending, confirmed);
    const unknown =
      !counted ||
      (!undo && isInningsOver(counted)) ||
      rest.some((a) => a.type === "updateBall");
    return unknown ? null : { innings: counted.currentInnings, balls: counted.totalBalls };
  };

  /**
   * Instant scoring: queue the action and show it at once, when the screen
   * can predict it exactly (the engine's own functions over the confirmed
   * state and everything queued before it, `foldPending`). Null when it
   * cannot (offline-mode actions queued, documents not at hand, waiting
   * for the server already): the caller takes the waiting path.
   */
  const scoreInstantly = (
    type:
      | "recordBall"
      | "setBatsmen"
      | "setBowler"
      | "retireBatter"
      | "awardPenalty"
      | "updateBall"
      | "swapBatters"
      | "correctOverBowler",
    payload: QueuedAction["payload"],
    /** One in the queue whose place it takes. */
    replaced?: QueuedAction,
    /** The ball is held back from being sent: its scorer is asked where it went. */
    hold = false,
  ): { error: string | null } | null => {
    if (!INSTANT_SCORING) return null;
    const confirmed = snapshotRef.current;
    const base = baseRef.current;
    if (!confirmed || !base) return null;
    const pending = notConfirmed().filter((a) => a.queueId !== replaced?.queueId);
    if (pending.some((a) => !a.instant)) return null;
    const queueId = newActionId();
    const action = {
      queueId,
      matchId,
      type,
      payload,
      enqueuedAt: Date.now(),
      instant: true,
    } as QueuedAction;
    const corrects = isCorrection(action);
    // An innings that is over can still be corrected.
    if (awaitingServer && !(corrects && awaiting === "innings_end")) return null;
    const names = squadNames();
    const before = foldPending(
      { snapshot: confirmed, base },
      pending,
      names,
      undefined,
      undoTargetsRef.current,
    );
    const folded = foldPending(
      { snapshot: confirmed, base },
      [...pending, action],
      names,
      undefined,
      undoTargetsRef.current,
      before,
    );
    if (folded.applied === pending.length && folded.reason === "same_bowler_next_over") {
      const error = "This bowler bowled the last over. Choose someone else.";
      toast.error(error);
      return { error };
    }
    if (folded.applied !== pending.length + 1) return null;
    const queued = enqueueAction(matchId, type, payload, queueId, {
      instant: true,
      // A correction names its balls: right whatever was scored since.
      basis: corrects ? null : basisOf(before.state.snapshot),
    });
    // Not written to the device (its storage full even after making room):
    // shown, it would never be sent. The caller sends it straight away
    // instead, and the screen shows it once the server has it.
    if (!isQueued(matchId, queueId)) return null;
    // Before the screen hears of the ball, and asks who bowls next. Never one
    // the server is waited for: it ended the innings.
    if (hold && queued.type === "recordBall" && !awaitingOf(folded)) holdBack(queued);
    if (replaced) removeAction(matchId, replaced.queueId);
    // For an instant undo of this ball (or logged event): the state just
    // before it.
    if (
      type === "recordBall" ||
      type === "retireBatter" ||
      type === "awardPenalty"
    ) {
      const entry = entryForChange(before.state, folded.state);
      if (entry) {
        undoStackRef.current = pushEntry(undoStackRef.current, entry);
        scheduleUndoSave();
      }
    }
    if (corrects) noteCorrections();

    setPendingCount(getPendingCount(matchId));
    // A delivery that ends the innings shows, then waits for the server:
    // the next innings or the result is its to decide.
    setAwaiting(awaitingOf(folded));
    const shown = folded.state.snapshot;
    void renderSnapshot(shown);
    if ((type === "recordBall" || type === "retireBatter" || corrects) && !folded.endsInnings) {
      promptForNeeds(needsOf(shown), !corrects);
    }
    if (!isOfflineNow()) void flushQueue();
    return { error: null };
  };

  const handleStartMatch = async (
    tossWinner: string,
    tossDecision: "bat" | "bowl",
  ) => {
    clearUndone();
    setIsProcessing(true);
    try {
      const result = await startMatch(matchId, tossWinner, tossDecision);
      if (result.error) {
        toast.error(result.error);
      } else {
        await syncFromDb();
      }
      return result;
    } catch {
      // No answer (no signal at the ground): nothing was saved.
      const error = NO_CONNECTION_TOSS;
      toast.error(error);
      return { data: null, error };
    } finally {
      setIsProcessing(false);
    }
  };

  const batsAlone = isAlone(
    match?.innings?.find((i) => i.innings_number === match.current_innings),
    strikerId,
  );

  const scoreOffline = (
    bowlerId: string,
    batsmanId: string,
    nonStriker: string | null,
    event: BallEvent,
    actionId?: string,
    /** Sent already, with no reply: the server may have it. */
    sent = false,
    /** The score it was entered against (`basisNow`). */
    basis: ScoreBasis | null = null,
    /** As in `scoreInstantly`. */
    hold = false,
  ) => {
    if (!bowlerId) {
      toast.error("Choose the bowler before scoring");
      setIsProcessing(false);
      return { data: null, error: "Choose the bowler before scoring" };
    }
    if (!batsmanId || !(nonStriker || batsAlone)) {
      toast.error("Choose the batters before scoring");
      setIsProcessing(false);
      return { data: null, error: "Choose the batters before scoring" };
    }

    const currentCtx =
      localCtxRef.current ??
      (match
        ? buildContextFromMatch(
            match,
            batsmanId,
            nonStriker,
            bowlerId,
            deliveriesThisOver(rawDeliveries, match.current_over),
          )
        : null);

    if (currentCtx) {
      const played = match?.innings?.find((i) => i.innings_number === currentCtx.currentInnings);
      // A correction can leave a ball to come in an innings that is closed.
      if (played?.is_completed || isInningsOver(currentCtx)) {
        // Offline nothing finishes the match: the server decides the
        // result once the queue reaches it.
        toast.error(
          isChaseInnings(match, currentCtx.currentInnings)
            ? OFFLINE_MATCH_OVER
            : "The innings is over. End the innings to start the next one.",
        );
        setIsProcessing(false);
        return { data: null, error: "Innings is complete" };
      }

      const ctxToProcess = withPlayersIn(currentCtx, {
        strikerId: batsmanId,
        nonStrikerId: nonStriker,
        bowlerId,
      });

      const queuedBall = enqueuePendingBall(
        {
          matchId,
          bowlerId,
          batsmanId,
          nonStrikerId: nonStriker,
          event,
        },
        actionId,
        { sent, basis },
      );
      // The phone could not keep it (storage full): shown, it would never
      // be sent.
      if (!isQueued(matchId, queuedBall.queueId)) {
        toast.error(NOT_KEPT_ON_PHONE);
        setIsProcessing(false);
        return { data: null, error: NOT_KEPT_ON_PHONE };
      }

      const result = processDeliveryLocally(ctxToProcess, event);
      localCtxRef.current = result;
      const queued = getPendingActions(matchId).at(-1);
      if (hold && queued?.type === "recordBall" && !isInningsOver(result)) holdBack(queued);
      const computedState = deliveryResultToScoringState(
        result,
        bowlerId,
        battingTeamPlayers,
        bowlingTeamPlayers,
        event,
      );

      const newDeliveryToEdit: DeliveryToEdit = {
        id: `offline-ball-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        over_number: currentCtx.currentOver,
        ball_number: currentCtx.currentBall + 1,
        bowler_id: bowlerId,
        batsman_id: batsmanId,
        runs_scored: event.runsScored ?? 0,
        extras: event.extras ?? 0,
        extra_type: (event.extraType as ExtraType) ?? null,
        is_wicket: event.isWicket ?? false,
        dismissal_type: event.dismissalType ?? null,
        dismissed_player_id: event.dismissedPlayerId ?? null,
      };
      setRawDeliveries((prev) => [...prev, newDeliveryToEdit]);

      applyState(computedState);

      setPendingCount(getPendingCount(matchId));
      setIsProcessing(false);
      return { data: computedState, error: null };
    }

    setIsProcessing(false);
    return { data: null, error: "Unable to process ball locally" };
  };

  const handleScore = async (
    bowlerId: string,
    batsmanId: string,
    /** Null: the last batter bats on alone (`batsAlone`). */
    nonStriker: string | null,
    event: BallEvent,
    /** `hold`: the scorer is asked where it went, once it counts (`~/lib/held-ball`). */
    { fromRedo = false, hold = false }: { fromRedo?: boolean; hold?: boolean } = {},
  ) => {
    if (!fromRedo) clearUndone();
    const payload = { matchId, bowlerId, batsmanId, nonStrikerId: nonStriker, event };
    const instant = scoreInstantly("recordBall", payload, undefined, hold);
    if (instant) return { data: null, ...instant };

    setIsProcessing(true);
    const basis = basisNow();

    if (isOfflineNow()) {
      return scoreOffline(bowlerId, batsmanId, nonStriker, event, undefined, false, basis, hold);
    }

    // Sent with the request so that, should the reply be lost, the queued
    // retry is recognised by the server instead of recording a second ball.
    const actionId = newActionId();
    // Queued deliveries go first; if some could not be sent, this one
    // waits behind them.
    if (!(await drainQueue())) {
      return scoreOffline(bowlerId, batsmanId, nonStriker, event, actionId, false, basis, hold);
    }
    const before: ShownState | null = snapshotRef.current
      ? { snapshot: snapshotRef.current, base: baseRef.current }
      : null;
    const res = await sendNow("recordBall", payload, actionId, basis);
    if (res.offline) {
      // Same id, marked sent: if the server did record it, the replay is a
      // no-op, and an undo is queued behind it rather than dropping it.
      return scoreOffline(bowlerId, batsmanId, nonStriker, event, actionId, true, res.basis);
    }
    if (res.error) {
      toast.error(res.error);
      setIsProcessing(false);
      return { data: null, error: res.error };
    }
    await confirmChange(res.delta, actionId);
    // Asked for the next batter / bowler as after any ball of the scorer's.
    const after = snapshotRef.current;
    if (after && before && after.match.current_innings === before.snapshot.match.current_innings) {
      promptForNeeds(needsOf(after), true);
    }
    setIsProcessing(false);
    return { data: null, error: null };
  };

  /** The over strip's note for an undone ball (and redo, when possible). */
  const noticeFor = (
    ball: UndoneBall | null,
    pending = false,
    note: string | null = null,
  ): UndoNotice => {
    const names = squadNames();
    const name = (id: string | null) =>
      (id ? names.get(id)?.full_name : null) ?? null;
    const bowler = name(ball?.bowlerId ?? null);
    const batter = name(ball?.batsmanId ?? null);
    const event = ball?.isEvent ? eventNotice(ball, name) : null;
    if (event) {
      return {
        ...event,
        position: `${ball!.over}.${ball!.ball}`,
        players: null,
        note,
        pending,
        canRedo: redoRef.current.length > 0,
      };
    }
    return {
      label: ball
        ? deliveryLabel({
            runs_scored: ball.event.runsScored ?? 0,
            extras: ball.event.extras ?? 0,
            extra_type: ball.event.extraType ?? null,
            is_wicket: ball.event.isWicket ?? false,
            dismissal_type: ball.event.dismissalType ?? null,
            no_ball_runs: ball.event.noBallRuns ?? null,
          })
        : "",
      position: ball ? `${ball.over}.${ball.ball}` : null,
      players: bowler && batter ? `${bowler} to ${batter}` : null,
      note,
      pending,
      canRedo: redoRef.current.length > 0,
    };
  };

  /**
   * What an undo from `from` to `to` took back besides the ball: a bowler
   * or batter chosen after it (they are chosen again).
   */
  const sideEffectsOf = (from: ShownState | null, to: ShownState | null) => {
    if (!from || !to) return null;
    const a = from.snapshot;
    const b = to.snapshot;
    if (a.match.current_innings !== b.match.current_innings) {
      return "The innings is open again";
    }
    if (a.bowlerId && a.bowlerId !== b.bowlerId) {
      return "The bowler chosen after it was taken back too";
    }
    const crease = (s: Snapshot) => [s.strikerId, s.nonStrikerId].sort().join();
    if (a.strikerId && a.nonStrikerId && crease(a) !== crease(b)) {
      return "The batter chosen after it was taken back too";
    }
    return null;
  };

  /** The screen state with everything saved since and queued applied, when all of it is shown. */
  const shownNow = (): ShownState | null => {
    const confirmed = snapshotRef.current;
    if (!confirmed) return null;
    const pending = notConfirmed();
    const folded = foldPending(
      { snapshot: confirmed, base: baseRef.current },
      pending,
      squadNames(),
      undefined,
      undoTargetsRef.current,
    );
    return folded.applied === pending.length ? folded.state : null;
  };

  /** Note the undo of `ball` in the keypad, with restore when it is a delivery. */
  const noteUndone = (ball: UndoneBall | null, note: string | null = null) => {
    if (ball && !ball.isEvent) redoRef.current.push(ball);
    setUndoNotice(noticeFor(ball, false, note));
    scheduleUndoSave();
  };

  // The screen's state now, for saving Restore ball; and Restore ball read
  // back after a reload, offered again when the scorecard is as it was.
  // Set after each render (refs are not written during one): the load and
  // the save timer read them later.
  useEffect(() => {
    shownForSaveRef.current = () =>
      shownNow() ??
      (snapshotRef.current
        ? { snapshot: snapshotRef.current, base: baseRef.current }
        : null);
    restoreRedoRef.current = () => {
      const saved = savedRedoRef.current;
      // Checked against the state on screen: kept until there is one.
      const shown = shownForSaveRef.current();
      if (!shown) return;
      savedRedoRef.current = null;
      if (!saved || redoRef.current.length > 0) return;
      const balls = restoredRedo(saved, shown);
      const last = balls.at(-1);
      if (!last) return;
      redoRef.current = balls;
      setUndoNotice(noticeFor(last));
    };
  });

  /**
   * Undo the last ball at once: show the state just before it (the one the
   * screen had, or worked out from the documents) and queue the undo (the
   * server's undo restores that same state). False when the screen cannot
   * vouch for that state (see `takeUndo` and `entryFromDocs`).
   */
  const undoInstantly = async (): Promise<boolean> => {
    if (!INSTANT_SCORING) return false;
    const shown = shownNow();
    if (!shown) return false;
    const { entry: seen, stack } = takeUndo(undoStackRef.current, shown);
    undoStackRef.current = stack;
    // The one seen may be from before a ball was corrected.
    const entry = entryFromDocs(shown, squadNames()) ?? seen;
    if (!entry) return false;
    const queueId = newActionId();
    enqueueAction(
      matchId,
      "undoLastBall",
      { ballId: shown.base?.innings.last_ball?.id },
      queueId,
      { instant: true, basis: basisNow(true) },
    );
    // Not kept on the phone (its storage full): shown, it would never be
    // sent. The undo waits for the server instead.
    if (!isQueued(matchId, queueId)) {
      undoStackRef.current = [...stack, entry];
      return false;
    }
    undoTargetsRef.current.set(queueId, entry.before);
    refreshQueueState();
    noteUndone(entry.ball, sideEffectsOf(shown, entry.before));
    // At once: opened again without it, the screen shows the ball once more.
    saveUndoHistory();
    const drawn = renderShown();
    // Before the wait: what is queued with no pass under way counts as stuck.
    if (!isOfflineNow()) void flushQueue();
    await drawn;
    return true;
  };

  /** An End innings undone on this device: its next innings goes again. */
  const reopenOnDevice = (inningsNumber: number) => {
    // The sides swapped when the next innings opened (not after a chase or
    // a win by an innings): back again.
    const opened = (match?.innings ?? []).some(
      (i) => i.innings_number === inningsNumber + 1,
    );
    setMatch((prev) =>
      prev ? matchWithInningsReopened(prev, inningsNumber) : prev,
    );
    if (!opened) return;
    setBattingTeamPlayers(bowlingTeamPlayers);
    setBowlingTeamPlayers(battingTeamPlayers);
    playersRef.current = {
      batting: bowlingTeamPlayers,
      bowling: battingTeamPlayers,
    };
  };

  /**
   * `actions` on the state the server last confirmed, as far as that can be
   * predicted: the `start` for the offline engine, which counts the `rest`. It
   * knows no corrections, so one among them is counted first, when its balls
   * are at hand (`counts` says which are).
   */
  const countOnDevice = (actions: QueuedAction[], confirmed: Snapshot) => {
    const waiting = withoutUndone(actions);
    const fold = (some: readonly QueuedAction[]) =>
      foldPending(
        { snapshot: confirmed, base: baseRef.current },
        some,
        squadNames(),
        undefined,
        undoTargetsRef.current,
      );
    const { applied } = fold(waiting);
    const counts = waiting.slice(0, applied);
    for (const a of waiting.slice(applied).filter(changesBalls)) {
      if (fold([...counts, a]).applied > counts.length) counts.push(a);
    }
    const {
      endsInnings,
      state: { snapshot },
    } = fold(counts);
    const start: ReplayedContext = {
      ...buildContextFromMatch(
        snapshot.match,
        snapshot.strikerId,
        snapshot.nonStrikerId,
        snapshot.bowlerId,
        deliveriesThisOver(
          snapshot.thisOverDeliveries,
          snapshot.match.current_over,
        ),
      ),
      inningsCompleted: endsInnings,
      lastOverBowlerId: snapshot.lastOverBowlerId,
    };
    return { counts, start, rest: waiting.slice(applied) };
  };

  /** The score with `actions` on the state the server last confirmed. */
  const scoreOnDevice = (actions: QueuedAction[], confirmed: Snapshot): ReplayedContext => {
    const { start, rest } = countOnDevice(actions, confirmed);
    return replayOnDevice(start, rest, match);
  };

  /** The score `ctx`, worked out on this device, on the screen. `ball`: its last one, when that is new there. `asks`: as in `applyState`. */
  const showOnDevice = (ctx: ReplayedContext, ball?: BallEvent, asks?: boolean) => {
    localCtxRef.current = ctx;
    const { batting, bowling } = playersRef.current;
    const state = deliveryResultToScoringState(ctx, ctx.bowlerId, batting, bowling, ball);
    if (ctx.ended) setMatch((prev) => prev && matchWithEnded(prev, ctx));
    // Ended, an innings has nobody in: a ball there would be refused.
    const ended = isEnded(ctx)
      ? { innings_completed: true, striker_id: null, non_striker_id: null, bowler_id: null }
      : {};
    // Nothing is decided on the device: no result, no innings break.
    applyState({ ...state, ...ended, match_completed: false, innings_break: false }, false, asks);
    setLastOverBowlerId(ctx.lastOverBowlerId ?? null);
  };

  /**
   * The score with all that waits, worked out on this device, on the screen.
   * Without the server's to count on (the app sent on while this page was
   * closed): what was queued just now, on what shows.
   */
  const showWaiting = () => {
    const confirmed = snapshotRef.current ?? deviceConfirmedRef.current;
    const shown = localCtxRef.current;
    if (confirmed) showOnDevice(scoreOnDevice(notConfirmed(), confirmed));
    else if (shown) showOnDevice(replayOnDevice(shown, getPendingActions(matchId).slice(-1), match));
  };

  /** `at` with another innings in play, on the screen too: its sides, and nothing bowled in it yet. */
  const turnTo = (at: Match, turn: (m: Match) => Match): Match => {
    const now = turn(at);
    setMatch((prev) => prev && turn(prev));
    if (now.current_innings === at.current_innings) return now;
    setLastBalls([]);
    setRawDeliveries([]);
    const { batting, bowling } = playersRef.current;
    const isIn = (squad: Player[], teamId: string | null) =>
      !squad[0] || squad[0].team_id === teamId;
    const teams = resolveSquadTeamIds(now);
    if (isIn(batting, teams.bowling) && isIn(bowling, teams.batting)) {
      playersRef.current = { batting: bowling, bowling: batting };
      setBattingTeamPlayers(bowling);
      setBowlingTeamPlayers(batting);
    }
    return now;
  };

  // A ball that was on its way when scoring was closed, that is saved and not
  // read back, or that was tapped just before the app was killed: missing on
  // the screen, it would be entered once more.
  useEffect(() => {
    showOnItsWayRef.current = (copied, justSaved) => {
      const confirmed = snapshotRef.current ?? deviceConfirmedRef.current;
      const shown = localCtxRef.current;
      const waiting = notConfirmed();
      const last = waiting.filter(inOfflineMode).at(-1);
      // Without the server's to count on (see `showWaiting`): on what shows.
      if (!confirmed && shown && last && last.queueId === justSaved) {
        const ball = last.type === "recordBall" ? last.payload.event : undefined;
        showOnDevice(replayOnDevice(shown, [last], match), ball);
        return;
      }
      if (!confirmed || !shown || !last || !(copied || last.unseen)) return;
      const at = copied ?? match ?? confirmed.match;
      const { counts, start, rest } = countOnDevice(waiting, confirmed);
      const all = replayOnDevice(start, rest, at);
      const counted = !rest.some((a) => isCorrection(a) && !counts.includes(a));
      let missing = missingFrom(shown, start, rest, at);
      let ctx: ReplayedContext = shown;
      // The copy is from before the last balls that count on the confirmed
      // state, and the innings has ended since: those come first.
      if (!missing && counted && start.currentInnings === shown.currentInnings && all.currentInnings > start.currentInnings) {
        showOnDevice(start, undefined, false);
        ctx = start;
        missing = rest;
      }
      if (missing?.length) {
        let now = at;
        for (const action of missing) {
          const ball = action.type === "recordBall" ? action.payload.event : undefined;
          if (ball && !ctx.deliveriesInOver) setLastBalls([]);
          const { totalRuns } = ctx;
          ctx = replayOnDevice(ctx, [action], now);
          if (action.type === "endInnings") {
            now = turnTo(now, (m) => matchWithInningsEnded(m, totalRuns));
          } else if (action.type === "startSuperOver") now = turnTo(now, matchWithSuperOver);
          showOnDevice(ctx, ball, action === missing.at(-1));
        }
        setLastOverBowlerId(all.lastOverBowlerId ?? null);
        return;
      }
      if (all.currentInnings > shown.currentInnings) return;
      // The copy has something else (a ball taken back just before the app was
      // killed): what waits is what will be sent, when all of it counts here.
      if (missing ? last.unseen && last.type !== "recordBall" : last.unseen || (copied && counted)) {
        if (all.currentInnings < shown.currentInnings) {
          turnTo(at, (m) => matchWithInningsReopened(m, all.currentInnings));
        }
        showOnDevice(all);
        if (!all.overCompleted) setLastBalls((was) => was.slice(0, all.deliveriesInOver));
      }
    };
  });

  /** The screen after `undone` was taken back on this device: the score `ctx`. */
  const showUndoneOnDevice = (undone: QueuedAction, ctx: ReplayedContext) => {
    refreshQueueState();
    if (undone.type === "recordBall") {
      setRawDeliveries((prev) => prev.slice(0, -1));
      setLastBalls((prev) => prev.slice(0, -1));
    }
    if (undone.type === "endInnings") reopenOnDevice(ctx.currentInnings);
    // The pick had brought the rule: the server never hears of either.
    if (undone.type === "setBatsmen" && undone.payload.nonStrikerId === null) {
      setMatch((prev) => prev && { ...prev, last_man_stands: ctx.lastBatsOn });
    }
    showOnDevice(ctx);
    const ball = undoneOnDevice(undone, ctx);
    if (ball) noteUndone(ball);
    else setUndoNotice(null);
  };

  /**
   * Undo while actions are queued (offline, or the queue could not be
   * sent): the last queued action is taken back on this device. One sent
   * with no reply may be on the server: a ball or logged event stays queued
   * with an undo behind it, and a change of what was there stays as it is.
   */
  const undoOnDevice = () => {
    // A player put in the squad is not what Undo takes back: the last
    // scoring action is (the addition stays queued, the player in the squad).
    const queuedLast = getPendingActions(matchId)
      .filter((a) => !isSquadAddition(a))
      .at(-1);
    const confirmed =
      snapshotRef.current ?? deviceConfirmedRef.current;
    const rest = notConfirmed().filter((a) => a.queueId !== queuedLast?.queueId);
    const before = queuedLast && confirmed ? scoreOnDevice(rest, confirmed) : null;
    // An undo waiting to be sent: taking that back would bring its ball
    // back. Or sent, and the server may have changed what was there. Or all
    // is saved and the score still to be read: what comes before it, this
    // device cannot show.
    const saving = queuedLast
      ? queuedLast.type === "undoLastBall" ||
        Boolean(queuedLast.sentAt && before && changesWhatWas(queuedLast, before))
      : savedRef.current.length > 0;
    if (saving || !queuedLast || !before) {
      // Or the ball is on the server, and what was before it not known here.
      toast.error(
        saving && queuedLast?.type === "endInnings"
          ? END_MAY_BE_SAVED
          : saving && !isOfflineNow()
            ? "Still saving the last change. Try again in a moment."
            : "Undo needs a connection for this one. Try again when you have signal.",
      );
      setUndoNotice(null);
      return;
    }
    const entrySent = queuedLast.sentAt && LOG_ENTRY_TYPES.has(queuedLast.type);
    if (entrySent) {
      if (!queueAction(matchId, "undoLastBall", {}, undefined, { basis: basisNow(true) })) {
        toast.error(NOT_KEPT_ON_PHONE);
        setUndoNotice(null);
        return;
      }
    } else {
      removeAction(matchId, queuedLast.queueId);
      forgetSent(queuedLast.queueId);
    }
    showUndoneOnDevice(queuedLast, before);
    // The server has it after all, perhaps: then that is the score.
    if (queuedLast.sentAt && !entrySent) void syncFromDb();
  };

  const handleUndo = async () => {
    const pending = getPendingActions(matchId);
    // The last scoring action: a player put in the squad since is not what
    // Undo takes back, and stays queued.
    const last = pending.filter((a) => !isSquadAddition(a)).at(-1);
    if (INSTANT_SCORING && pending.every((a) => a.instant)) {
      // A delivery the server has not seen yet: just take it back. One
      // that was sent (on its way, or with no reply) may be on the server:
      // it stays queued, with the undo behind it. And where the screen
      // could not follow (`shownNow` is null), the ball would go unseen.
      const shown = shownNow();
      if (shown && last?.type === "recordBall" && !last.sentAt) {
        const { entry, stack } = takeUndo(undoStackRef.current, shown);
        undoStackRef.current = stack;
        removeAction(matchId, last.queueId);
        setPendingCount(getPendingCount(matchId));
        // As it is now: where it went may have been said since.
        const ball = shown.base?.innings.last_ball;
        noteUndone(ball ? undoneBallOf(ball) : (entry?.ball ?? null));
        scheduleUndoSave();
        await renderShown();
        return { data: null, error: null };
      }
      if (await undoInstantly()) return { data: null, error: null };
      // Otherwise the server gets everything first, then undoes its last
      // ball as usual.
    }

    // Say at once what is being undone, while the server does it.
    const shownBefore = shownNow();
    const lastBall =
      shownBefore && undoableSeq(shownBefore)?.sameInnings
        ? (shownBefore.base?.innings.last_ball ?? null)
        : null;
    const undoneBall = lastBall ? undoneBallOf(lastBall) : null;
    const entered = basisNow(true);
    setUndoNotice(noticeFor(undoneBall, true));
    setUndoing(true);
    setIsProcessing(true);

    try {
      // While actions are still queued, the last action is a queued one:
      // undo it on this device rather than undoing the server's last ball
      // out of order.
      if (isOfflineNow() || !(await drainQueue())) {
        undoOnDevice();
        return { data: null, error: null };
      }

      const undo = { ballId: lastBall?.id };
      const res = await sendNow("undoLastBall", undo, undefined, entered);
      // The state after an undo is the server's to say (the crease and
      // bowler the undone ball was bowled with): from the documents it
      // committed, or a fresh read; not run through the after-a-ball
      // handling (which would add a ball to the over strip and prompt for a
      // bowler or batter).
      if (res.offline) {
        // Same id: if the server did undo it, the replay is a no-op.
        const kept = queueAction(matchId, "undoLastBall", undo, res.queueId, {
          sent: true,
          basis: res.basis,
        });
        refreshQueueState();
        if (!kept) toast.error(NOT_KEPT_ON_PHONE);
      } else if (res.error) {
        toast.error(res.error);
        await syncFromDb();
      } else {
        await confirmChange(res.delta);
      }
      // Not taken back, or not in the score here yet: nothing to put back.
      if (res.offline || res.error || awaitsUndo(notConfirmed())) clearUndone();
      else noteUndone(undoneBall);
      return { data: null, error: res.error };
    } finally {
      setUndoing(false);
      setIsProcessing(false);
    }
  };

  /** Record again the ball undone last (offered until the next action). */
  const handleRedo = async () => {
    const ball = redoRef.current.at(-1);
    if (!ball?.bowlerId || !ball.batsmanId || !(ball.nonStrikerId || ball.alone)) {
      clearUndone();
      return { data: null, error: null };
    }
    const rest = redoRef.current.slice(0, -1);
    // Who came in, or was picked to bowl, before it was undone with it.
    if (
      strikerId !== ball.batsmanId ||
      nonStrikerId !== ball.nonStrikerId ||
      batsAlone !== Boolean(ball.alone)
    ) {
      const { error } = await putIn(ball.batsmanId, ball.nonStrikerId);
      if (error) return { data: null, error };
    }
    if (currentBowlerId !== ball.bowlerId) {
      const { error } = await handleConfirmBowler(ball.bowlerId);
      if (error) return { data: null, error };
    }
    redoRef.current = rest;
    const next = rest.at(-1);
    setUndoNotice(next ? noticeFor(next) : null);
    scheduleUndoSave();
    return handleScore(ball.bowlerId, ball.batsmanId, ball.nonStrikerId, ball.event, {
      fromRedo: true,
    });
  };

  /**
   * Keeps a correction to send later, and shows the score with it when its
   * balls are at hand. Says why not: the phone is full, or cannot tell who
   * faces once this is saved, and the server would refuse what is scored next.
   */
  const keepCorrection = (
    type: "updateBall" | "swapBatters",
    payload: UpdateBallPayload | SwapBattersPayload,
    queueId: string | undefined,
    options: { sent: boolean; basis?: ScoreBasis | null },
  ): string | null => {
    const correction = { type, payload } as QueuedUpdateBall | QueuedSwapBatters;
    const replaced =
      correction.type === "updateBall"
        ? replacedCorrection(getPendingActions(matchId), correction.payload.ballId)
        : undefined;
    const waiting = notConfirmed().filter((a) => a.queueId !== replaced?.queueId);
    const confirmed = snapshotRef.current;
    let counted: ReplayedContext | null = null;
    if (confirmed && baseRef.current && hasCorrected(baseRef.current, correction)) {
      const was = countOnDevice(waiting, confirmed);
      const { counts, start, rest } = countOnDevice([...waiting, correction], confirmed);
      if (counts.includes(correction) && !leavesOpen(correction, was.start, start, rest, match)) {
        counted = replayOnDevice(start, rest, match);
      } else if (!options.sent) {
        return "This correction needs a connection. Try again when you have signal.";
      }
    }
    if (!queueAction(matchId, type, payload, queueId, options)) return NOT_KEPT_ON_PHONE;
    if (replaced) removeAction(matchId, replaced.queueId);
    refreshQueueState();
    if (counted) showOnDevice(counted);
    return null;
  };

  const handleUpdateBall = async (params: {
    ballId: string;
    runsScored: number;
    extras: number;
    extraType: ExtraType | null;
    isWicket: boolean;
    dismissalType: string | null;
    fielderId?: string | null;
    dismissedPlayerId?: string | null;
    noBallRuns?: NoBallRuns | null;
    batsmanId?: string | null;
    bowlerId?: string | null;
  }): Promise<{ data: null; error: string | null; queued?: boolean }> => {
    clearUndone();
    setIsProcessing(true);
    // Opened before it was saved (instant scoring): wait for it, then edit
    // the saved ball at the same place in the over.
    const queueId = params.ballId.split(PENDING_BALL_MARK)[1];
    if (queueId) {
      endHold(matchId);
      if (!isOfflineNow()) await flushQueue();
      const over = baseRef.current?.overs.find(
        (o) => o.id === overDocIdOfBall(params.ballId),
      );
      // Refused, that place is the other scorer's ball's.
      const saved = appliedRef.current.has(queueId)
        ? [...(over?.balls ?? [])].sort(bySeq)[placesRef.current.get(params.ballId) ?? -1]
        : undefined;
      if (saved) params = { ...params, ballId: saved.id };
    }
    const undone = notConfirmed().some(
      (a) => a.type === "undoLastBall" && a.payload.ballId === params.ballId,
    );
    // A delivery recorded offline has no server id yet: it cannot be edited
    // until it has synced (undo it and score it again instead).
    if (
      undone ||
      params.ballId.startsWith("offline-ball-") ||
      isPendingBallId(params.ballId)
    ) {
      const gone =
        undone || (queueId && !notConfirmed().some((a) => a.queueId === queueId));
      const err = gone
        ? "This ball is no longer there. Open the one to correct."
        : queueId && !isOfflineNow()
          ? "This delivery is still being saved. Try again in a moment."
          : "This delivery has not synced yet. Undo it and score it again instead.";
      toast.error(err);
      setIsProcessing(false);
      return { data: null, error: err };
    }
    const replaced = replacedCorrection(getPendingActions(matchId), params.ballId);
    if (scoreInstantly("updateBall", params, replaced)) {
      setIsProcessing(false);
      return { data: null, error: null, queued: isOfflineNow() };
    }
    const queueIt = (sent?: { queueId: string }) => {
      const error = keepCorrection("updateBall", params, sent?.queueId, { sent: Boolean(sent) });
      if (error) toast.error(error);
      setIsProcessing(false);
      return { data: null, error, queued: !error };
    };
    if (isOfflineNow() || !(await drainQueue())) return queueIt();
    const res = await sendNow("updateBall", params);
    // update_ball sets the delivery's values, so a replay is harmless.
    if (res.offline) return queueIt(res);
    if (res.error) toast.error(res.error);
    else await confirmChange(res.delta);
    setIsProcessing(false);
    return { data: null, error: res.error };
  };

  /**
   * Runs a match action that edits the ball log outside `record_ball`
   * (retirement, penalty runs, re-assigning the over): straight to the
   * server when nothing is queued (and then shows what it committed),
   * otherwise (or offline, or when the call gets no answer) queued behind
   * the other actions under the id it was sent with, so a replay is never
   * applied twice.
   */
  const runOrQueue = async (
    type: QueuedAction["type"],
    payload: QueuedAction["payload"],
    /** Queues it and shows it on the device; false when the phone could not keep it, or why not. */
    queue: (
      actionId: string,
      options: { sent: boolean; basis?: ScoreBasis | null },
    ) => boolean | string,
  ): Promise<{ error: string | null; queued: boolean }> => {
    clearUndone();
    setIsProcessing(true);
    const actionId = newActionId();
    const entered = basisNow();
    const queueIt = (sent = false, basis: ScoreBasis | null | undefined = entered) => {
      const kept = queue(actionId, { sent, basis });
      refreshQueueState();
      setIsProcessing(false);
      // The screen shows the error (a toast, or the dialog).
      return kept === true
        ? { error: null, queued: true }
        : { error: kept || NOT_KEPT_ON_PHONE, queued: false };
    };
    if (isOfflineNow() || !(await drainQueue())) return queueIt();
    const res = await sendNow(type, payload, actionId, entered);
    // No reply: queued as sent (the server may have it).
    if (res.offline) return queueIt(true, res.basis);
    if (!res.error) await confirmChange(res.delta, actionId);
    setIsProcessing(false);
    return { error: res.error, queued: false };
  };

  const handleRetireBatter = async (
    payload: RetireBatterPayload,
  ): Promise<{ error: string | null; queued: boolean }> => {
    // A second tap on the button: what was asked for has happened.
    const row = shownNow()?.base?.innings.batting?.find(
      (b) => b.user_id === payload.playerId,
    );
    if (
      row &&
      (row.is_out ||
        (row.dismissal_type === payload.type && !row.is_current_batsman))
    ) {
      return { error: null, queued: false };
    }
    clearUndone();
    // Shown at once and sent in the background when it can be predicted.
    if (scoreInstantly("retireBatter", payload)) {
      return { error: null, queued: false };
    }
    return runOrQueue(
      "retireBatter",
      payload,
      (id, options) => {
        if (!queueAction(matchId, "retireBatter", payload, id, options)) {
          return false;
        }
        showWaiting();
        return true;
      },
    );
  };

  const handleAwardPenalty = async (
    payload: AwardPenaltyPayload,
  ): Promise<{ error: string | null; queued: boolean }> => {
    clearUndone();
    // To the batting side: shown at once (the fielding side waits).
    if (scoreInstantly("awardPenalty", payload)) {
      return { error: null, queued: false };
    }
    return runOrQueue(
      "awardPenalty",
      payload,
      (id, options) => {
        if (!queueAction(matchId, "awardPenalty", payload, id, options)) {
          return false;
        }
        // Not on the score, they would be entered once more.
        showWaiting();
        return true;
      },
    );
  };

  /** On the device, for what comes next: this one bowls on. */
  const bowlsOnHere = (bowlerId: string) => {
    if (localCtxRef.current) localCtxRef.current.bowlerId = bowlerId;
    setCurrentBowlerId(bowlerId);
  };

  /** The innings in play, as the server knows it: not one opened on this device. */
  const inningsInPlay = () => {
    const id = match?.innings?.find((i) => i.innings_number === match.current_innings)?.id;
    return id?.startsWith("local-") ? undefined : id;
  };

  /**
   * "Bowled the whole over": what its latest bowler has in the over in play
   * goes to another. With nobody else in it the over is named: that shows at
   * once, and is still that over when the other scorer is in the next one.
   */
  const handleReassignOverBowler = (bowlerId: string) => {
    const inningsId = inningsInPlay();
    const overNumber = match?.current_over ?? 0;
    const bowled = shownDeliveries.filter((d) => d.over_number === overNumber && d.bowler_id);
    if (inningsId && bowled.length > 0 && bowled.every((d) => d.bowler_id === currentBowlerId)) {
      return handleCorrectOverBowler({ inningsId, overNumber, bowlerId });
    }
    return runOrQueue("reassignOverBowler", { bowlerId }, (id, options) => {
      if (!queueAction(matchId, "reassignOverBowler", { bowlerId }, id, options)) {
        return false;
      }
      bowlsOnHere(bowlerId);
      return true;
    });
  };

  /** The wrong player was recorded as batting: their innings goes to another. */
  const handleReplaceBatter = (payload: ReplaceBatterPayload) =>
    runOrQueue("replaceBatter", payload, (id, options) => {
      if (!queueAction(matchId, "replaceBatter", payload, id, options)) {
        return false;
      }
      showWaiting();
      return true;
    });

  /**
   * The batters were at the wrong ends from one ball to another (any
   * innings, during or after the match): the server swaps them on every
   * ball between and the screen shows what it committed. Twice would put
   * them back: asked for again while the first is on its way, or kept
   * here, it is that one. Swapped back since, it is another.
   */
  const handleSwapBatters = (payload: SwapBattersPayload) => {
    const key = JSON.stringify(payload);
    const sent = swapsRef.current.get(key);
    if (sent) return sent;
    const kept = notConfirmed().filter((a) => a.type === "swapBatters").at(-1);
    if (kept && JSON.stringify(kept.payload) === key) {
      return Promise.resolve({ error: null, queued: true });
    }
    clearUndone();
    if (scoreInstantly("swapBatters", payload)) {
      return Promise.resolve({ error: null, queued: isOfflineNow() });
    }
    const run = runOrQueue(
      "swapBatters",
      payload,
      (id, options) => keepCorrection("swapBatters", payload, id, options) ?? true,
    ).finally(() => swapsRef.current.delete(key));
    swapsRef.current.set(key, run);
    return run;
  };

  /** Someone else bowled a whole over (any innings, during or after). */
  const handleCorrectOverBowler = async (payload: CorrectOverBowlerPayload) => {
    clearUndone();
    if (scoreInstantly("correctOverBowler", payload)) {
      return { error: null, queued: isOfflineNow() };
    }
    return runOrQueue("correctOverBowler", payload, (id, options) => {
      if (!queueAction(matchId, "correctOverBowler", payload, id, options)) {
        return false;
      }
      // The over in play, and nobody brought on since its last ball.
      const last = shownDeliveries.filter((d) => d.bowler_id).at(-1);
      if (
        payload.inningsId === inningsInPlay() &&
        payload.overNumber === last?.over_number &&
        last.bowler_id === currentBowlerId
      ) {
        bowlsOnHere(payload.bowlerId);
      }
      return true;
    });
  };

  const handleStartSuperOver = async () => {
    clearUndone();
    setIsProcessing(true);

    const res =
      isOfflineNow() || !(await drainQueue()) ? null : await sendNow("startSuperOver", {});
    // No reply: kept under the same id (if the server did start it, the
    // replay is a no-op), and opened here as without a signal.
    if (!res || res.offline) {
      if (!queueAction(matchId, "startSuperOver", {}, res?.queueId, { sent: Boolean(res) })) {
        toast.error(NOT_KEPT_ON_PHONE);
        setIsProcessing(false);
        return { data: null, error: NOT_KEPT_ON_PHONE };
      }
      setPendingCount(getPendingCount(matchId));

      const lastInningsNum =
        match?.innings?.reduce(
          (max, inn) => Math.max(max, inn.innings_number),
          match?.current_innings ?? 2,
        ) ?? 2;
      const newInningsNum = lastInningsNum + 1;

      // In Super Over, team that batted second in match bats first in Super Over
      const inn2 = match?.innings?.find((i) => i.innings_number === 2);
      const superOverBattingTeamId = inn2?.team_id ?? match?.team2_id;

      setMatch((prev) => prev && matchWithSuperOver(prev));

      setStrikerId(null);
      setNonStrikerId(null);
      setCurrentBowlerId(null);
      setLastOverBowlerId(null);
      setLastBalls([]);
      setRawDeliveries([]);

      if (
        superOverBattingTeamId &&
        bowlingTeamPlayers.length > 0 &&
        bowlingTeamPlayers[0]?.team_id === superOverBattingTeamId
      ) {
        setBattingTeamPlayers(bowlingTeamPlayers);
        setBowlingTeamPlayers(battingTeamPlayers);
        playersRef.current = {
          batting: bowlingTeamPlayers,
          bowling: battingTeamPlayers,
        };
      }

      if (localCtxRef.current) {
        localCtxRef.current = {
          ...localCtxRef.current,
          currentInnings: newInningsNum,
          currentOver: 0,
          currentBall: 0,
          totalRuns: 0,
          totalWickets: 0,
          totalBalls: 0,
          strikerId: null,
          nonStrikerId: null,
          bowlerId: null,
          strikerRuns: 0,
          strikerBalls: 0,
          nonStrikerRuns: 0,
          nonStrikerBalls: 0,
          bowlerRunsConceded: 0,
          bowlerBallsBowled: 0,
          bowlerWickets: 0,
          targetRuns: null,
          oversPerInnings: 1,
          wicketsPerInnings: 2,
          deliveriesInOver: 0,
          figures: undefined,
          out: undefined,
          lastBatsOn: false,
          loneBatterId: null,
        };
      }

      optionsRef.current?.onNeedsBatsman?.({ inningsBreak: true });
      setIsProcessing(false);
      return { data: null, error: null };
    }

    if (res.error) toast.error(res.error);
    else await confirmChange(res.delta);
    setIsProcessing(false);
    return { data: null, error: res.error };
  };

  /**
   * Why one of them may not bat, or bowl, for the side in this innings
   * (null: they may). As the server answers it (`isOfSide` in
   * `rpc/scoring.ts`), so nothing is shown that it then refuses: somebody of
   * that side's squad, or on the scorecard for it already.
   */
  const whyNotOfSide = (side: "batting" | "bowling", ids: string[]): string | null => {
    const teamId = match ? resolveSquadTeamIds(match)[side] : null;
    if (!match || !teamId) return null;
    const [verb, other] = side === "batting" ? (["bat", "bowling"] as const) : (["bowl", "batting"] as const);
    // As they are now: the tap that adds somebody goes on to pick them.
    const squads = playersRef.current;
    const isIn = (squad: Player[], id: string) => squad.some((p) => p.user_id === id);
    const onCard = onCardFor(match, teamId);
    const ruleOf = sideRuleOf(match, teamId);
    for (const id of ids) {
      if (onCard.has(id)) continue;
      const against = ruleOf(id);
      if (against) return `${against} in this match, so cannot ${verb} for this side`;
      if (isIn(squads[side], id)) continue;
      if (isIn(squads[other], id)) return `A player of the ${other} side cannot ${verb}`;
      // (With no squad at hand the server says.)
      if (squads[side].length > 0) return "Not in the squad any more. Choose somebody else";
    }
    return null;
  };

  /** Who bats now, `nsId` null: alone. */
  const putIn = async (
    sId: string,
    nsId: string | null,
  ): Promise<{ error: string | null; bowlerId?: string | null }> => {
    // A super over is over at its two wickets: nobody bats on alone there.
    if (!nsId && isSuperOverInnings(match, match?.current_innings ?? 1)) {
      return { error: "Choose both batters" };
    }
    if (sId === nsId) {
      const err = "Striker and non-striker must be different players";
      toast.error(err);
      return { error: err };
    }
    if (currentBowlerId && (sId === currentBowlerId || nsId === currentBowlerId)) {
      const err = "A batter cannot be the current bowler";
      toast.error(err);
      return { error: err };
    }
    const notOfSide = whyNotOfSide("batting", nsId ? [sId, nsId] : [sId]);
    if (notOfSide) {
      toast.error(notOfSide);
      return { error: notOfSide };
    }
    const squads = playersRef.current;

    clearUndone();
    const instant = scoreInstantly("setBatsmen", {
      strikerId: sId,
      nonStrikerId: nsId,
    });
    if (instant) return instant;

    setIsProcessing(true);
    const basis = basisNow();

    if (isOfflineNow() || !(await drainQueue())) {
      // Shown only once the phone keeps it to send (`queueAction` says so
      // when it cannot).
      if (
        !queueAction(
          matchId,
          "setBatsmen",
          { strikerId: sId, nonStrikerId: nsId },
          undefined,
          { basis },
        )
      ) {
        toast.error(NOT_KEPT_ON_PHONE);
        setIsProcessing(false);
        return { error: NOT_KEPT_ON_PHONE };
      }
      setStrikerId(sId);
      setNonStrikerId(nsId);
      if (localCtxRef.current) {
        localCtxRef.current = withBatters(localCtxRef.current, sId, nsId);
      }
      setMatch((prev) => {
        if (!prev) return prev;
        const innings = prev.innings?.map((inn) => {
          if (inn.innings_number !== prev.current_innings) return inn;
          let bps = [...(inn.batting_performances ?? [])];
          bps = bps.map((b) => ({
            ...b,
            is_current_batsman: b.user_id === sId || b.user_id === nsId,
            is_striker: b.user_id === sId,
          }));
          if (sId && !bps.some((b) => b.user_id === sId)) {
            const p = squads.batting.find((tp) => tp.user_id === sId);
            bps.push({
              id: sId,
              match_id: prev.id,
              innings_id: inn.id,
              user_id: sId,
              runs_scored: 0,
              balls_faced: 0,
              fours: 0,
              sixes: 0,
              is_out: false,
              is_current_batsman: true,
              is_striker: true,
              user: { id: sId, full_name: p?.user?.full_name ?? "Striker" },
            });
          }
          if (nsId && !bps.some((b) => b.user_id === nsId)) {
            const p = squads.batting.find((tp) => tp.user_id === nsId);
            bps.push({
              id: nsId,
              match_id: prev.id,
              innings_id: inn.id,
              user_id: nsId,
              runs_scored: 0,
              balls_faced: 0,
              fours: 0,
              sixes: 0,
              is_out: false,
              is_current_batsman: true,
              is_striker: false,
              user: { id: nsId, full_name: p?.user?.full_name ?? "Non-Striker" },
            });
          }
          return { ...inn, batting_performances: bps };
        });
        return matchWithLoneBatter({ ...prev, innings }, nsId ? null : sId);
      });
      setPendingCount(getPendingCount(matchId));
      setIsProcessing(false);
      return { error: null };
    }

    const res = await sendNow(
      "setBatsmen",
      { strikerId: sId, nonStrikerId: nsId },
      undefined,
      basis,
    );
    if (res.offline) {
      // Same id: if the server did take it, the replay is a no-op.
      const kept = queueAction(
        matchId,
        "setBatsmen",
        { strikerId: sId, nonStrikerId: nsId },
        res.queueId,
        { sent: true, basis: res.basis },
      );
      if (!kept) toast.error(NOT_KEPT_ON_PHONE);
      if (kept) {
        setStrikerId(sId);
        setNonStrikerId(nsId);
        setMatch((prev) => prev && matchWithLoneBatter(prev, nsId ? null : sId));
        if (localCtxRef.current) {
          localCtxRef.current = withBatters(localCtxRef.current, sId, nsId);
        }
      }
      setPendingCount(getPendingCount(matchId));
    } else if (res.error) {
      toast.error(res.error);
    } else {
      await confirmChange(res.delta);
    }
    setIsProcessing(false);
    // Who bowls by now: another phone may have chosen while this was saved.
    return { error: res.error, bowlerId: snapshotRef.current?.bowlerId };
  };

  const handleConfirmBatsmen = async (
    sId: string | null,
    nsId: string | null,
  ): ReturnType<typeof putIn> =>
    sId && nsId ? putIn(sId, nsId) : { error: "Choose both batters" };

  /** The last batter bats on alone, and the match is played so from now on. */
  const handleBatsAlone = (id: string) => putIn(id, null);

  const handleConfirmBowler = async (bowlerId: string | null) => {
    if (!bowlerId) return { error: "Select a bowler" };
    if (bowlerId === strikerId || bowlerId === nonStrikerId) {
      const err = "A batter at the crease cannot bowl";
      toast.error(err);
      return { error: err };
    }
    const notOfSide = whyNotOfSide("bowling", [bowlerId]);
    if (notOfSide) {
      toast.error(notOfSide);
      return { error: notOfSide };
    }
    const squads = playersRef.current;

    clearUndone();
    const instant = scoreInstantly("setBowler", { bowlerId });
    if (instant) return instant;

    setIsProcessing(true);
    const basis = basisNow();

    // Shown on this device before the server has it: only when it is
    // queued (offline). Online, the screen shows what the server confirms.
    const showLocally = () => {
      // If starting a new over, clear lastBalls and rawDeliveries so the previous over is not shown
      if (!currentBowlerId || !match || match.current_ball === 0) {
        setLastBalls([]);
        setRawDeliveries([]);
      }

      if (localCtxRef.current) {
        localCtxRef.current = withPlayersIn(localCtxRef.current, { bowlerId });
      }

      setCurrentBowlerId(bowlerId);

      // Update match state so bowling_performances marks new bowler as current
      setMatch((prev) => {
        if (!prev) return prev;
        const innings = prev.innings?.map((inn) => {
          if (inn.innings_number !== prev.current_innings) return inn;

          const bowlerPlayer = squads.bowling.find((p) => p.user_id === bowlerId);
          let updatedBowling = inn.bowling_performances ?? [];
          const exists = updatedBowling.some((bp) => bp.user_id === bowlerId);

          if (exists) {
            updatedBowling = updatedBowling.map((bp) => ({
              ...bp,
              is_current_bowler: bp.user_id === bowlerId,
            }));
          } else {
            updatedBowling = [
              ...updatedBowling.map((bp) => ({ ...bp, is_current_bowler: false })),
              {
                id: bowlerId,
                match_id: prev.id,
                innings_id: inn.id,
                user_id: bowlerId,
                overs_bowled: 0,
                balls_bowled: 0,
                maidens: 0,
                runs_conceded: 0,
                wickets_taken: 0,
                wides: 0,
                no_balls: 0,
                is_current_bowler: true,
                user: {
                  id: bowlerId,
                  full_name: bowlerPlayer?.user?.full_name ?? "Bowler",
                },
              },
            ];
          }

          return {
            ...inn,
            bowling_performances: updatedBowling,
          };
        });

        return {
          ...prev,
          innings,
        };
      });
    };

    if (isOfflineNow() || !(await drainQueue())) {
      // Shown only once the phone keeps it to send (`queueAction` says so
      // when it cannot).
      if (!queueAction(matchId, "setBowler", { bowlerId }, undefined, { basis })) {
        toast.error(NOT_KEPT_ON_PHONE);
        setIsProcessing(false);
        return { error: NOT_KEPT_ON_PHONE };
      }
      showLocally();
      setPendingCount(getPendingCount(matchId));
      setIsProcessing(false);
      return { error: null };
    }

    const res = await sendNow("setBowler", { bowlerId }, undefined, basis);
    if (res.offline) {
      // Same id: if the server did take it, the replay is a no-op.
      if (
        queueAction(matchId, "setBowler", { bowlerId }, res.queueId, {
          sent: true,
          basis: res.basis,
        })
      ) {
        showLocally();
      } else {
        toast.error(NOT_KEPT_ON_PHONE);
      }
      setPendingCount(getPendingCount(matchId));
    } else if (res.error) {
      toast.error(res.error);
    } else {
      await confirmChange(res.delta);
    }
    setIsProcessing(false);
    return { error: res.error };
  };

  // Adds `name` as a new player, or with `existingUserId` the registered
  // player of that id, to the batting or bowling side's squad.
  const handleAddPlayerInline = async (
    target: "batting" | "bowling" | null,
    name: string,
    currentMatch: Match | null,
    existingUserId?: string,
  ) => {
    if (!target || !name.trim() || !currentMatch) return null;
    const currentInnings = currentMatch.innings?.find(
      (i) => i.innings_number === currentMatch.current_innings,
    );
    const battingTeamId = currentInnings
      ? currentInnings.team_id
      : currentMatch.team1_id;
    const bowlingTeamId = currentInnings
      ? (battingTeamId === currentMatch.team1_id
          ? currentMatch.team2_id
          : currentMatch.team1_id)
      : currentMatch.team2_id;
    const targetTeamId = target === "batting" ? battingTeamId : bowlingTeamId;
    if (!targetTeamId) {
      toast.error("Could not find team to add player to");
      return null;
    }
    // A new player's name as the server will keep it (`createPlaceholderProfile`):
    // it shows here, and is queued, before the server has heard of them.
    const fullName = existingUserId
      ? name.trim().replace(/\s+/g, " ")
      : withoutContact(name);
    if (!fullName) {
      toast.error("Enter the player's name");
      return null;
    }
    /** The player in the squad on this screen, on the side they were added to. */
    const showInSquad = (userId: string, shownName: string) => {
      const newPlayer: Player = {
        id: userId,
        team_id: targetTeamId,
        user_id: userId,
        user: { id: userId, full_name: shownName },
      };
      const [own, other] =
        target === "batting"
          ? (["batting", "bowling"] as const)
          : (["bowling", "batting"] as const);
      const withThem = playersRef.current[own].some(
        (p) => p.user_id === userId,
      )
        ? playersRef.current[own]
        : [...playersRef.current[own], newPlayer];
      const withoutThem = playersRef.current[other].filter(
        (p) => p.user_id !== userId,
      );
      // The names the predictions read (`squadNames`) follow at once.
      playersRef.current = {
        ...playersRef.current,
        [own]: withThem,
        [other]: withoutThem,
      };
      (own === "batting" ? setBattingTeamPlayers : setBowlingTeamPlayers)(
        withThem,
      );
      (other === "batting" ? setBattingTeamPlayers : setBowlingTeamPlayers)(
        withoutThem,
      );
      // Not put at the crease here: that is the batsmen dialog's to
      // confirm (a crease the server does not have breaks the next ball).
    };

    // Shown and chosen at once, and sent in its turn: the addition goes
    // through the queue ahead of the balls that name the player, as a
    // delivery does, so play does not wait for the server (and goes on
    // without signal). The request's id is what a new player's profile id
    // is worked out from, the same here and on the server.
    const requestId = newActionId();
    const userId = existingUserId ?? squadPlayerIdOf(targetTeamId, requestId);
    const pending = getPendingActions(matchId);
    const queued = queueAction(
      matchId,
      "addSquadPlayer",
      {
        teamId: targetTeamId,
        userId,
        name: fullName,
        isNew: !existingUserId,
      },
      requestId,
      {
        // Among actions shown at once it is one of them (it changes
        // nothing on the score); otherwise it waits its turn like the rest.
        instant:
          INSTANT_SCORING &&
          Boolean(snapshotRef.current && baseRef.current) &&
          pending.every((a) => a.instant),
      },
    );
    if (queued) {
      showInSquad(userId, fullName);
      addedHereRef.current.set(userId, {
        player: {
          id: userId,
          team_id: targetTeamId,
          user_id: userId,
          user: { id: userId, full_name: fullName },
        },
        confirmedAt: null,
      });
      setPendingCount(getPendingCount(matchId));
      if (!isOfflineNow()) void flushQueue();
      return { data: { user_id: userId, full_name: fullName }, error: null };
    }
    // Not kept on this phone (its storage is full): asked of the server.
    if (isOfflineNow()) {
      toast.error(
        "Adding players needs a connection on this phone. Use the squad you have or reconnect.",
      );
      return null;
    }
    setIsProcessing(true);
    try {
      const result = existingUserId
        ? await addExistingPlayerQuick(targetTeamId, existingUserId, matchId)
        : await createPlayerQuick(targetTeamId, fullName, matchId, requestId);
      if (result.error || !result.data) {
        toast.error(result.error ?? "Could not add player");
      } else {
        showInSquad(result.data.user_id, result.data.full_name);
      }
      return result;
    } catch {
      // No answer: nothing is known to have been added. Asked again, the
      // same request is the same player.
      toast.error(NETWORK_ERROR_MESSAGE);
      return null;
    } finally {
      // Whatever the answer, the screen is not left locked.
      setIsProcessing(false);
    }
  };

  /**
   * An End innings shown on this device: the next innings opens here, as the
   * server opens it. It `waits` in the queue (offline), was `sent` and got no
   * reply, or is `saved` and the score after it could not be read.
   */
  const endInningsOnDevice = (how: "waits" | "sent" | "saved") => {
    setPendingCount(getPendingCount(matchId));
    // A delivery that ended the innings no longer waits for the server:
    // what follows it is queued in offline mode.
    setAwaiting(null);
    const said = (text: string) =>
      how === "sent" ? `${END_NOT_CONFIRMED} ${text}` : text;

    const endedNumber = match?.current_innings ?? 1;
    const runs =
      localCtxRef.current?.totalRuns ??
      match?.innings?.find((i) => i.innings_number === endedNumber)
        ?.total_runs ??
      0;
    const next = match
      ? nextInningsOnDevice(match, endedNumber, runs)
      : null;
    setMatch((prev) => (prev ? matchWithInningsEnded(prev, runs) : prev));
    setStrikerId(null);
    setNonStrikerId(null);
    setCurrentBowlerId(null);
    // The end of a chase (or a win by an innings) decides the match: no
    // next innings to open here, the server settles the result once it gets
    // the queue.
    if (!next) {
      toast.info(said(OFFLINE_MATCH_OVER));
      setIsProcessing(false);
      return { data: null, error: null };
    }

    setLastBalls([]);
    setRawDeliveries([]);

    setBattingTeamPlayers(bowlingTeamPlayers);
    setBowlingTeamPlayers(battingTeamPlayers);
    playersRef.current = {
      batting: bowlingTeamPlayers,
      bowling: battingTeamPlayers,
    };

    if (localCtxRef.current) {
      localCtxRef.current = endInningsLocally(localCtxRef.current, next);
    }

    toast.info(
      how === "sent"
        ? said("Choose the openers and the bowler for the next innings.")
        : `Innings break${how === "saved" ? "" : " (offline)"}: choose the openers and the bowler for the next innings.`,
    );
    optionsRef.current?.onNeedsBatsman?.({ inningsBreak: true });
    setIsProcessing(false);
    return { data: null, error: null };
  };

  /** `declared`: a two-innings match's batting side declared (Law 15). */
  /**
   * Queues End innings (`sentId`: sent with no reply, the server may have
   * it) and ends the innings on the device; when the phone could not keep
   * it, says so and changes nothing.
   */
  const queueEndInnings = (
    payload: Parameters<typeof enqueueAction>[2],
    sentId?: string,
  ) => {
    const options = sentId ? { sent: true } : undefined;
    if (!queueAction(matchId, "endInnings", payload, sentId, options)) {
      toast.error(NOT_KEPT_ON_PHONE);
      setIsProcessing(false);
      return { data: null, error: NOT_KEPT_ON_PHONE };
    }
    return endInningsOnDevice(sentId ? "sent" : "waits");
  };

  const handleEndInnings = async (declared = false) => {
    clearUndone();
    setIsProcessing(true);
    // The innings meant: once the server has ended it (the last ball did,
    // before a queued End innings arrived), this End innings does nothing.
    const inningsNumber = match?.current_innings;
    const payload = {
      ...(inningsNumber ? { inningsNumber } : {}),
      ...(declared ? { declared: true } : {}),
    };

    if (isOfflineNow() || !(await drainQueue())) {
      return queueEndInnings(payload);
    }

    const res = await sendNow("endInnings", payload);
    if (res.offline) {
      // Same id, marked sent: if the server did end the innings, the
      // retry is a duplicate (and names the innings, so it never ends the
      // next one).
      return queueEndInnings(payload, res.queueId);
    }
    if (res.error) toast.error(res.error);
    else await confirmChange(res.delta);
    if (savedRef.current.some((a) => a.type === "endInnings")) return endInningsOnDevice("saved");
    setIsProcessing(false);
    return { data: null, error: res.error };
  };

  /**
   * A two-innings match's follow-on or draw: sent at once, online only (the
   * device cannot work out what either leads to), then the screen shows
   * what the server committed. Refused offline with a note to try again.
   */
  const sendTwoInningsAction = async (
    type: "setFollowOn" | "drawMatch",
    payload: { enforce: boolean } | Record<string, never>,
  ): Promise<{ error: string | null }> => {
    clearUndone();
    const offlineNote =
      "This needs a connection: try again once you're back online.";
    if (isOfflineNow()) {
      toast.error(offlineNote);
      return { error: offlineNote };
    }
    setIsProcessing(true);
    try {
      if (!(await drainQueue())) {
        const note = "Earlier actions are still being saved: try again in a moment.";
        toast.error(note);
        return { error: note };
      }
      const res = await sendNow(type, payload as QueuedAction["payload"]);
      if (res.offline) {
        toast.error(offlineNote);
        return { error: offlineNote };
      }
      if (res.error) {
        toast.error(res.error);
        return { error: res.error };
      }
      await confirmChange(null);
      return { error: null };
    } finally {
      setIsProcessing(false);
    }
  };

  /** The follow-on: `enforce` makes the side that batted second bat again. */
  const handleSetFollowOn = (enforce: boolean) =>
    sendTwoInningsAction("setFollowOn", { enforce });

  /** A two-innings match ended as a draw (time ran out). */
  const handleDrawMatch = () => sendTwoInningsAction("drawMatch", {});

  /**
   * Discard the action at the head of the queue, which the server refused
   * (never one that only went unanswered: the page offers it only then).
   * It goes to the actions kept for review; the rest of the queue is sent
   * and the screen shows what the server has.
   */
  const handleSkipHeadAction = async () => {
    if (!refusedHeadAction(matchId)) {
      refreshQueueState();
      return null;
    }
    const skipped = skipHeadAction(matchId);
    if (skipped && isSquadAddition(skipped)) {
      takeOut([skipped]);
      readSquads();
    }
    refreshQueueState();
    if (getPendingCount(matchId) > 0 && !isOfflineNow()) {
      await flushQueue({ manual: true });
    }
    if (!isOfflineNow()) await syncFromDb();
    return skipped;
  };

  /** Send the actions kept for review again, in the order they were made. */
  const handleResendDeadLetters = async () => {
    const count = requeueDeadLetters(matchId);
    refreshQueueState();
    if (count > 0 && !isOfflineNow()) await flushQueue({ manual: true });
    return count;
  };

  /** Drop one action kept for review (null: all of them). */
  const handleDiscardDeadLetter = (queueId: string | null) => {
    if (queueId) discardDeadLetter(matchId, queueId);
    else clearDeadLetterActions(matchId);
    refreshQueueState();
  };

  // Offline, a delivery that ended the innings cannot reach the server that
  // would open the next one: the scorer ends the innings on this device
  // (`handleEndInnings`, as in offline mode), so nothing waits for it.
  const waitsForServer =
    takingBack || (awaitingServer && !(awaiting === "innings_end" && isOffline));

  return {
    match,
    loading,
    error,
    access,
    battingTeamPlayers,
    bowlingTeamPlayers,
    strikerId,
    nonStrikerId,
    batsAlone,
    currentBowlerId,
    lastOverBowlerIds,
    lastBalls: shownBalls,
    rawDeliveries: shownDeliveries,
    corrections,
    // Waiting for the server (an action it must decide) blocks scoring too.
    isProcessing: isProcessing || waitsForServer,
    /** Undo is unavailable (a blocking action or a server undo runs). */
    undoBusy: isProcessing || undoing || takingBack,
    /** What the last undo took back, for the over strip (null: nothing). */
    undoNotice,
    handleRedo,
    /** Queued actions are being saved in the background. */
    isSaving,
    /** Queued actions could not be saved on the last attempt. */
    syncStuck,
    isOffline,
    pendingCount,
    deadLetterCount: deadLetters.length,
    /** Actions the server refused (and those queued after them). */
    deadLetters,
    /** The queue's head when the server refused it (it may be skipped). */
    refusedHead,
    /** A ball or action is waiting for the server's answer to show. */
    awaitingServer: waitsForServer,
    /** That is an undo only it can work out: the ball is still in the score. */
    takingBack: undoing || takingBack,
    /** This device's copy, from before the page was opened, is on the screen. */
    fromDevice,
    flushOfflineQueue,
    sendQueued,
    handleSkipHeadAction,
    handleResendDeadLetters,
    handleDiscardDeadLetter,
    setStrikerId,
    setNonStrikerId,
    setCurrentBowlerId,
    setMatch,
    loadPlayers,
    readSquads,
    syncFromDb,
    syncFromLive,
    handleStartMatch,
    handleScore,
    handleUndo,
    handleUpdateBall,
    handleRetireBatter,
    handleAwardPenalty,
    handleReassignOverBowler,
    handleReplaceBatter,
    handleSwapBatters,
    handleCorrectOverBowler,
    handleStartSuperOver,
    handleConfirmBatsmen,
    handleBatsAlone,
    handleConfirmBowler,
    handleAddPlayerInline,
    handleEndInnings,
    handleSetFollowOn,
    handleDrawMatch,
    setLastBalls,
  };
}

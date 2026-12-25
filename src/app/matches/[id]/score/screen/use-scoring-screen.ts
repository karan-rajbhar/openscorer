"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  isRetirementType,
  fielderIdOf,
  wicketMissing,
  type RunsKind,
} from "../wicket-rules";
import type {
  BallCorrection,
  DeliveryToEdit,
  LoggedBall,
} from "../components/EditBallDialog";
import type { FixStart } from "../fix-mistake";
import { useQueryClient } from "@tanstack/react-query";
import { useLiveState } from "~/lib/hooks/useLiveState";
import { isAtInningsBreak } from "../innings-break";
import { readUrlParam, setUrlParam } from "~/lib/url-state";
import {
  DEFAULT_SCORING_VIEW,
  ballLogStampOf,
  scoringViewFrom,
  type ScoringView,
} from "../scoring-views";
import { freeHitsOn, nextIsFreeHit } from "~/lib/free-hit";
import { describeQueuedAction, namesWith } from "../describe-action";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { useLiveResync } from "../useLiveResync";
import type { LiveChanges } from "~/lib/scoring-delta";
import { scoreBasisOf } from "~/lib/score-basis";
import { useScoring } from "../useScoring";
import { withCorrections } from "../saving/corrections";
import { useAnsweredElsewhere } from "./use-answered-elsewhere";
import { ballLogsOf, useBallLogs } from "./use-ball-logs";
import { useSpokenBalls } from "./use-spoken-balls";
import { isChaseInnings, limitsOfInnings } from "../innings-notice";
import {
  isKnownSpectator,
  resolveScorerAccess,
  serverScorerAnswer,
} from "../scorer-access";
import {
  forgetScorer,
  rememberScorer,
  wasScorer,
} from "~/lib/offline-match-cache";
import { cacheCurrentPage } from "~/lib/pwa/service-worker";
import { useAuth } from "~/lib/auth";
import {
  useCanDeleteMatchQuery,
  useMatchAdminQuery,
} from "~/lib/hooks/useMatchQueries";
import { heldBall } from "~/lib/held-ball";
import { useScoringUIStore } from "~/lib/stores/useScoringUIStore";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";
import { useWakeLock } from "~/lib/hooks/useWakeLock";
import { useKeepConnectionWarm } from "~/lib/hooks/useKeepConnectionWarm";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import {
  abandonMatch,
  setPlayBreak,
  updateTargetRuns,
  type PlayAction,
} from "../../../mutations";
import type { ExtraType, NoBallRuns } from "../../../types";
import { toast } from "sonner";
import { economyRate } from "~/lib/cricket";
import { useMatchShare } from "~/components/matches/use-match-share";
import { invitedEmail, invitedTo } from "~/lib/invited";
import { matchParts, playedForTeams, sideRuleOf, withPlayed } from "~/lib/match-players";
import type { SideRules } from "../components/player-rows";
import { lookUpPlayers } from "~/lib/player-lookup";
import type { FoundPlayer, PlayerSearchResult } from "~/lib/player-search";
import { preloadScoringDialogs } from "./dialogs";
import { callServer } from "./call-server";

/**
 * The scoring screen's state, handlers and derived values (everything the
 * page renders reads them from here).
 */
export function useScoringScreen() {
  const params = useParams();
  const matchId = params.id as string;
  const { user, loading: authLoading } = useAuth();
  // The browser's own check (the match's public documents, through the
  // Firebase client); the server's answer, which comes with the scoring
  // state, stands over it once it is there (`isAdminData` below).
  const { data: adminQuery, isLoading: adminQueryLoading } = useMatchAdminQuery(
    matchId,
    user?.id,
  );

  const sunlightMode = usePreferencesStore((s) => s.sunlightMode);
  const toggleSunlightMode = usePreferencesStore((s) => s.toggleSunlightMode);
  const wagonWheelPrompt = usePreferencesStore((s) => s.wagonWheelPrompt);
  const toggleWagonWheelPrompt = usePreferencesStore(
    (s) => s.toggleWagonWheelPrompt,
  );
  const voiceAnnouncements = usePreferencesStore((s) => s.voiceAnnouncements);
  const toggleVoiceAnnouncements = usePreferencesStore(
    (s) => s.toggleVoiceAnnouncements,
  );
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showInviteDialog, setShowInviteDialog] = useState(false);

  // UI state managed via Zustand store — granular selectors keep the page
  // from re-rendering on high-frequency form fields (player-name typing).
  const tossDialogDismissed = useScoringUIStore((s) => s.tossDialogDismissed);
  const setTossDialogDismissed = useScoringUIStore(
    (s) => s.setTossDialogDismissed,
  );
  // The store outlives the page: a toss dismissed on another match must not
  // keep this match's toss closed.
  useEffect(() => {
    setTossDialogDismissed(false);
  }, [matchId, setTossDialogDismissed]);
  const showSelectBatsmen = useScoringUIStore((s) => s.showBatsmenDialog);
  const setShowSelectBatsmen = useScoringUIStore((s) => s.setShowSelectBatsmen);
  const showSelectBowler = useScoringUIStore((s) => s.showBowlerDialog);
  const setShowSelectBowler = useScoringUIStore((s) => s.setShowSelectBowler);
  const showWicketDialog = useScoringUIStore((s) => s.showWicketDialog);
  const setShowWicketDialog = useScoringUIStore((s) => s.setShowWicketDialog);
  const showAddPlayerDialog = useScoringUIStore((s) => s.showAddPlayerDialog);
  const setShowAddPlayerDialog = useScoringUIStore(
    (s) => s.setShowAddPlayerDialog,
  );
  const showPotmDialog = useScoringUIStore((s) => s.showPotmDialog);
  const setShowPotmDialog = useScoringUIStore((s) => s.setShowPotmDialog);
  const dismissalType = useScoringUIStore((s) => s.dismissalType);
  const setDismissalType = useScoringUIStore((s) => s.setDismissalType);
  const fielderId = useScoringUIStore((s) => s.fielderId);
  const setFielderId = useScoringUIStore((s) => s.setFielderId);
  const wicketExtraType = useScoringUIStore((s) => s.wicketExtraType);
  const setWicketExtraType = useScoringUIStore((s) => s.setWicketExtraType);
  const dismissedPlayerId = useScoringUIStore((s) => s.dismissedPlayerId);
  const setDismissedPlayerId = useScoringUIStore((s) => s.setDismissedPlayerId);
  const runsCompletedBeforeRunOut = useScoringUIStore(
    (s) => s.runsCompletedBeforeRunOut,
  );
  const setRunsCompletedBeforeRunOut = useScoringUIStore(
    (s) => s.setRunsCompletedBeforeRunOut,
  );

  // A resync after a change made elsewhere prompts scorers only.
  const isScorerRef = useRef(false);
  const remoteSyncRef = useRef(false);
  const handleNeedsBowler = useCallback(() => {
    // The phone app asks where the over's last ball went, and for the bowler after it.
    if (heldBall(matchId)) return;
    if (!remoteSyncRef.current || isScorerRef.current)
      setShowSelectBowler(true);
  }, [matchId, setShowSelectBowler]);

  // At an innings break the openers wait for "Start the chase" on the break
  // card: the scorer checks the total (and undoes a wrong last ball) first.
  const handleNeedsBatsman = useCallback((at?: { inningsBreak: boolean }) => {
    if (at?.inningsBreak) return;
    if (!remoteSyncRef.current || isScorerRef.current) {
      setShowSelectBatsmen(true);
    }
  }, [setShowSelectBatsmen]);

  const { fetchBallLog, onSaved } = useBallLogs(matchId);
  const scoringOptions = useMemo(
    () => ({
      onNeedsBowler: handleNeedsBowler,
      onNeedsBatsman: handleNeedsBatsman,
      maySend: () => isScorerRef.current,
      onSaved,
    }),
    [handleNeedsBowler, handleNeedsBatsman, onSaved],
  );

  const {
    match,
    loading,
    error,
    battingTeamPlayers: battingSquad,
    bowlingTeamPlayers: bowlingSquad,
    strikerId,
    nonStrikerId,
    currentBowlerId,
    lastOverBowlerIds,
    lastBalls,
    rawDeliveries,
    corrections,
    isProcessing,
    undoBusy,
    undoNotice,
    takingBack,
    handleRedo,
    isSaving,
    syncStuck,
    isOffline,
    pendingCount,
    deadLetterCount,
    deadLetters,
    refusedHead,
    awaitingServer,
    fromDevice,
    flushOfflineQueue,
    sendQueued,
    handleSkipHeadAction,
    handleResendDeadLetters,
    handleDiscardDeadLetter,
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
    handleConfirmBowler,
    handleAddPlayerInline,
    handleEndInnings,
    handleSetFollowOn,
    handleDrawMatch,
    loadPlayers,
    readSquads,
    syncFromDb,
    syncFromLive,
    access,
  } = useScoring(matchId, scoringOptions);

  // May this user score? The server says so with the scoring state, by the
  // session cookie, and its answer is the one that is enforced; until it is
  // there the browser's own check stands. So a phone on which the Firebase
  // client cannot start (it waits on the phone's storage) still scores.
  const serverAnswer = serverScorerAnswer(access, user?.id);
  const isAdminData = serverAnswer ?? adminQuery;
  const authCheckLoading = serverAnswer === undefined && adminQueryLoading;
  // Kept where every other reader of this check finds it.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (serverAnswer === undefined || !user?.id) return;
    queryClient.setQueryData(["isMatchAdmin", matchId, user.id], serverAnswer);
  }, [serverAnswer, queryClient, matchId, user?.id]);
  // Deleting is stricter than scoring (no co-scorers); asked only of admins.
  const { data: canDeleteMatch } = useCanDeleteMatchQuery(
    matchId,
    user?.id,
    isAdminData === true,
  );

  const currentInnings = match?.innings?.find(
    (i) => i.innings_number === match?.current_innings,
  );
  const team1Bats = !currentInnings || currentInnings.team_id === match?.team1_id;
  const battingTeam = team1Bats ? match?.team1 : match?.team2;
  const bowlingTeam = team1Bats ? match?.team2 : match?.team1;
  const battingTeamPlayers = useMemo(
    () => withPlayed(battingSquad, match, battingTeam?.id),
    [battingSquad, match, battingTeam?.id],
  );
  const bowlingTeamPlayers = useMemo(
    () => withPlayed(bowlingSquad, match, bowlingTeam?.id),
    [bowlingSquad, match, bowlingTeam?.id],
  );
  // Spectators who opened this link and co-scorers follow live changes.
  const remoteSync = useCallback(async () => {
    remoteSyncRef.current = true;
    try {
      const read = await syncFromDb();
      // A change that names no part of the score may be a squad's.
      if (read) readSquads();
      return read;
    } finally {
      remoteSyncRef.current = false;
    }
  }, [syncFromDb, readSquads]);
  const remoteSyncLive = useCallback(
    async (changes: LiveChanges) => {
      remoteSyncRef.current = true;
      try {
        return await syncFromLive(changes);
      } finally {
        remoteSyncRef.current = false;
      }
    },
    [syncFromLive],
  );
  useLiveResync({
    matchId,
    busy: isProcessing || pendingCount > 0,
    shown: loading ? null : scoreBasisOf(currentInnings),
    behind: fromDevice,
    sync: remoteSync,
    syncLive: remoteSyncLive,
  });

  const rememberedScorer = useMemo(
    () => wasScorer(matchId, user?.id),
    [matchId, user?.id],
  );
  useEffect(() => {
    if (!user?.id) return;
    if (isAdminData === true) rememberScorer(matchId, user.id);
    // Only their own: another person's balls may wait for that one.
    else if (isAdminData === false && !isOffline && wasScorer(matchId, user.id)) forgetScorer(matchId);
  }, [isAdminData, isOffline, matchId, user?.id]);
  const isAuthorized = resolveScorerAccess({
    hasUser: Boolean(user),
    authLoading,
    isAdmin: isAdminData,
    adminCheckLoading: authCheckLoading,
    rememberedScorer,
    offline: isOffline,
  });
  const isScorer = Boolean(isAuthorized);
  // Visitors who cannot score follow the match from the match centre,
  // which costs a fraction of this screen's reads per ball.
  const router = useRouter();
  const spectator = isKnownSpectator({
    hasUser: Boolean(user),
    authLoading,
    isAdmin: isAdminData,
    offline: isOffline,
  });
  // In the phone app the link's own `?invite=` is among the params: the match
  // page then says whom it is for.
  const invited = invitedEmail(params.invite);
  useEffect(() => {
    const page = `/matches/${matchId}`;
    if (spectator) router.replace(invited ? invitedTo(page, invited) : page);
  }, [spectator, router, matchId, invited]);
  useEffect(() => {
    isScorerRef.current = isScorer;
    if (isScorer) void sendQueued();
  }, [isScorer, sendQueued]);

  // Load every scoring dialog while online so none of them is missing
  // offline, then ask the service worker to keep what the page loaded.
  useEffect(() => {
    if (!isScorer || isOffline) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.serviceWorker?.controller
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void preloadScoringDialogs().then(() => cacheCurrentPage());
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [isScorer, isOffline]);

  const { isLocked: isScreenAwake } = useWakeLock(match?.status === "live");
  // A scorer's connection is kept in use from the toss to the last ball, so
  // a save after a quiet spell (the innings break, a drinks pause) does not
  // go out on a connection the phone's network dropped meanwhile.
  useKeepConnectionWarm(
    isScorer &&
      (match?.status === "scheduled" || match?.status === "live"),
  );

  const [selectedTossWinner, setSelectedTossWinner] = useState<string>("");
  // Nothing chosen until the scorer says (S7): a default Bat went on the
  // record whenever nobody looked.
  const [tossDecision, setTossDecision] = useState<"bat" | "bowl" | null>(
    null,
  );
  const [showEditBallDialog, setShowEditBallDialog] = useState(false);
  const [showMatchSettingsDialog, setShowMatchSettingsDialog] = useState(false);
  /** The End innings confirm, from Match tools or the scoreboard (S13). */
  const [showEndInnings, setShowEndInnings] = useState(false);
  const [showPenaltyBonusDialog, setShowPenaltyBonusDialog] = useState(false);
  /** The end the batsmen dialog changes (null: the first empty one). */
  const [batsmenFocus, setBatsmenFocus] = useState<
    "striker" | "nonStriker" | null
  >(null);
  useAnsweredElsewhere({
    open: showSelectBowler,
    there: Boolean(currentBowlerId),
    busy: isProcessing,
    close: () => setShowSelectBowler(false),
  });
  useAnsweredElsewhere({
    open: showSelectBatsmen,
    there: Boolean(strikerId && nonStrikerId),
    busy: isProcessing,
    close: () => {
      setShowSelectBatsmen(false);
      setBatsmenFocus(null);
    },
  });
  const [showAbandonMatchDialog, setShowAbandonMatchDialog] = useState(false);
  const [showDeleteMatchDialog, setShowDeleteMatchDialog] = useState(false);
  const [showReviseTargetDialog, setShowReviseTargetDialog] = useState(false);
  const [retireTarget, setRetireTarget] = useState<{
    playerId: string;
    playerName: string;
  } | null>(null);
  const [editingDelivery, setEditingDelivery] = useState<DeliveryToEdit | null>(
    null,
  );
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  /** Fix a mistake: every ball of each innings, during or after the match. */
  const [showFixMistake, setShowFixMistake] = useState(false);
  /** Where Fix a mistake opens (a wicket given to the wrong batter). */
  const [fixStart, setFixStart] = useState<FixStart | null>(null);
  /**
   * The side that batted in the innings of the ball being edited (null: the
   * innings in play), so Edit ball lists the right players for an earlier
   * innings.
   */
  const [editingBattingTeamId, setEditingBattingTeamId] = useState<
    string | null
  >(null);
  /** The match's ball log Fix a mistake read, for Edit ball's preview. */
  const [editingLog, setEditingLog] = useState<LoggedBall[] | null>(null);
  /** "Add to club": puts the match into a club, or changes it. */
  const [showClubDialog, setShowClubDialog] = useState(false);
  /** The actions kept after the server refused them, under review. */
  const [showUnsaved, setShowUnsaved] = useState(false);
  /** Asking before the refused action at the head of the queue is dropped. */
  const [confirmSkip, setConfirmSkip] = useState(false);
  /** Asking before a super over starts (it reopens a finished match). */
  const [confirmSuperOver, setConfirmSuperOver] = useState(false);
  /** Asking before a two-innings match is drawn (it ends the match). */
  const [confirmDraw, setConfirmDraw] = useState(false);
  /** Lunch, tea or stumps, or play again (a two-innings match). */
  const [showPlayBreak, setShowPlayBreak] = useState(false);
  /** What a run out's completed runs were (the wicket dialog's toggle). */
  const [wicketRunsKind, setWicketRunsKind] = useState<RunsKind>("bat");

  // This over's balls, without retirements (logged between balls): the
  // last of them decides a free hit and is the one "Edit last ball" edits.
  const overBalls = rawDeliveries.filter(
    (d) => !(d.is_wicket && isRetirementType(d.dismissal_type)),
  );
  // The ball after a no-ball, while the match plays free hits; it carries
  // on through a wide or another no-ball.
  const isFreeHit = nextIsFreeHit(rawDeliveries, freeHitsOn(match));
  useSpokenBalls({
    innings: currentInnings?.innings_number,
    balls: rawDeliveries,
    undo: undoNotice,
    freeHits: freeHitsOn(match),
    batters: battingTeamPlayers,
  });
  const isChase = isChaseInnings(match, match?.current_innings);
  /** The innings the scorer started from the break card (its openers). */
  const [startedInningsId, setStartedInningsId] = useState<string | null>(null);
  // Between innings: the next one is open with no ball and no batters, and
  // its openers have not been asked for yet.
  const atInningsBreak = isAtInningsBreak({
    status: match?.status,
    innings: currentInnings,
    strikerId,
    nonStrikerId,
    startedInningsId,
  });
  const startNextInnings = () => {
    setStartedInningsId(currentInnings?.id ?? null);
    setShowSelectBatsmen(true);
  };
  // Sharing the score (header icon and Match Tools): the summary image of
  // the match so far with a message; the scorer pastes the message where
  // the image is downloaded instead (desktop).
  const matchShare = useMatchShare(match, { copyMessage: true });

  const showTossDialog =
    isScorer && match?.status === "scheduled" && !tossDialogDismissed;
  // No preselected winner: the scorer taps the team that won.
  const tossWinner = selectedTossWinner;

  // Keyboard scoring hotkeys must stay inert while any dialog/menu is open or when user is not scorer,
  // otherwise typing in a dialog silently records balls behind it.
  const scoringKeyboardSuppressed =
    !isScorer ||
    showTossDialog ||
    showSelectBatsmen ||
    showSelectBowler ||
    showWicketDialog ||
    showAddPlayerDialog ||
    showPotmDialog ||
    showEditBallDialog ||
    showMatchSettingsDialog ||
    showPenaltyBonusDialog ||
    showAbandonMatchDialog ||
    showDeleteMatchDialog ||
    showReviseTargetDialog ||
    Boolean(retireTarget) ||
    showShortcuts ||
    showInviteDialog ||
    showFixMistake ||
    showUnsaved ||
    confirmSkip ||
    confirmSuperOver ||
    actionsMenuOpen;

  const dismissedPlayerIds = useMemo(
    () =>
      new Set(
        currentInnings?.batting_performances
          ?.filter((bp) => bp.is_out)
          .map((bp) => bp.user_id) ?? [],
      ),
    [currentInnings],
  );

  const battingTeamPlayerIds = useMemo(
    () => new Set(battingTeamPlayers.map((p) => p.user_id)),
    [battingTeamPlayers],
  );

  const bowlingTeamPlayerIds = useMemo(
    () => new Set(bowlingTeamPlayers.map((p) => p.user_id)),
    [bowlingTeamPlayers],
  );

  const partTeams = useMemo(
    () => new Map(match ? matchParts(match).map((p) => [p.id, p.teamName]) : []),
    [match],
  );

  // Players in both squads stay in both lists: each side's pickers rule out
  // only who played for the other side in this match, and say why (S1).
  // The dialogs' own "other side" sets hold those in the other squad alone.
  const battingOnlyIds = useMemo(
    () =>
      new Set(
        [...battingTeamPlayerIds].filter((id) => !bowlingTeamPlayerIds.has(id)),
      ),
    [battingTeamPlayerIds, bowlingTeamPlayerIds],
  );
  const bowlingOnlyIds = useMemo(
    () =>
      new Set(
        [...bowlingTeamPlayerIds].filter((id) => !battingTeamPlayerIds.has(id)),
      ),
    [battingTeamPlayerIds, bowlingTeamPlayerIds],
  );
  const battingSide = useMemo<SideRules>(() => {
    const inBoth = [...battingTeamPlayerIds].filter((id) =>
      bowlingTeamPlayerIds.has(id),
    );
    return {
      unavailable:
        match && battingTeam ? sideRuleOf(match, battingTeam.id) : undefined,
      alsoIn: new Map(inBoth.map((id) => [id, bowlingTeam?.name ?? "the other"])),
    };
  }, [match, battingTeam, bowlingTeam, battingTeamPlayerIds, bowlingTeamPlayerIds]);
  const fieldingSide = useMemo<SideRules>(() => {
    const inBoth = [...bowlingTeamPlayerIds].filter((id) =>
      battingTeamPlayerIds.has(id),
    );
    return {
      unavailable:
        match && bowlingTeam ? sideRuleOf(match, bowlingTeam.id) : undefined,
      alsoIn: new Map(inBoth.map((id) => [id, battingTeam?.name ?? "the other"])),
    };
  }, [match, battingTeam, bowlingTeam, battingTeamPlayerIds, bowlingTeamPlayerIds]);

  /** Players in both squads, said once at the toss (S1). */
  const sharedSquadCount = useMemo(
    () =>
      [...battingTeamPlayerIds].filter((id) => bowlingTeamPlayerIds.has(id))
        .length,
    [battingTeamPlayerIds, bowlingTeamPlayerIds],
  );

  // Registered players for the pickers' "Add", so the scorer adds the
  // profile that exists instead of a second one. Each says which of this
  // match's squads they are in and who they played for: someone in the other
  // side's squad may well play for this one today, and left out they would
  // look as if they were not on OpenScorer.
  const describePlayer = useCallback(
    (p: FoundPlayer): FoundPlayer => ({
      ...p,
      teams: [
        battingTeamPlayerIds.has(p.id) ? battingTeam?.name : null,
        bowlingTeamPlayerIds.has(p.id) ? bowlingTeam?.name : null,
      ].filter((name): name is string => Boolean(name)),
      playedFor: partTeams.get(p.id) ?? null,
    }),
    [
      battingTeam?.name,
      bowlingTeam?.name,
      battingTeamPlayerIds,
      bowlingTeamPlayerIds,
      partTeams,
    ],
  );
  // A club's friendly may have no club of its own: its teams' still counts.
  const matchClubId =
    match?.club_id ?? match?.team1?.club_id ?? match?.team2?.club_id;
  const findPlayers = useCallback(
    async (query: string): Promise<PlayerSearchResult> => {
      const found = await lookUpPlayers(query, { clubId: matchClubId });
      return { ...found, players: found.players.map(describePlayer) };
    },
    [describePlayer, matchClubId],
  );
  // The people the scorer's own teams are made of, kept on the phone: the
  // one missing from today's squad is nearly always one of them, and is
  // then a tap away with no search (and no signal needed). Read while the
  // screen opens, so it is there by the time someone is missing.
  const myPlayers = useMyPlayers(isScorer ? user?.id : null);

  const strikerDisplay = useMemo(() => {
    if (!strikerId) return null;
    const player = battingTeamPlayers.find((p) => p.user_id === strikerId);
    const perf = currentInnings?.batting_performances?.find(
      (bp) => bp.user_id === strikerId,
    );
    return {
      id: strikerId,
      name: player?.user?.full_name ?? perf?.user?.full_name ?? "Striker",
      runs: perf?.runs_scored ?? 0,
      balls: perf?.balls_faced ?? 0,
      fours: perf?.fours ?? 0,
      sixes: perf?.sixes ?? 0,
      isStriker: true,
      position: perf?.batting_position ?? null,
    };
  }, [strikerId, battingTeamPlayers, currentInnings]);

  const nonStrikerDisplay = useMemo(() => {
    if (!nonStrikerId) return null;
    const player = battingTeamPlayers.find((p) => p.user_id === nonStrikerId);
    const perf = currentInnings?.batting_performances?.find(
      (bp) => bp.user_id === nonStrikerId,
    );
    return {
      id: nonStrikerId,
      name: player?.user?.full_name ?? perf?.user?.full_name ?? "Non-Striker",
      runs: perf?.runs_scored ?? 0,
      balls: perf?.balls_faced ?? 0,
      fours: perf?.fours ?? 0,
      sixes: perf?.sixes ?? 0,
      isStriker: false,
      position: perf?.batting_position ?? null,
    };
  }, [nonStrikerId, battingTeamPlayers, currentInnings]);

  const bowlerDisplay = useMemo(() => {
    if (!currentBowlerId) return null;
    const player = bowlingTeamPlayers.find(
      (p) => p.user_id === currentBowlerId,
    );
    const perf = currentInnings?.bowling_performances?.find(
      (bp) => bp.user_id === currentBowlerId,
    );
    return {
      id: currentBowlerId,
      name: player?.user?.full_name ?? perf?.user?.full_name ?? "Bowler",
      overs: perf?.overs_bowled ?? 0,
      maidens: perf?.maidens ?? 0,
      runs: perf?.runs_conceded ?? 0,
      wickets: perf?.wickets_taken ?? 0,
    };
  }, [currentBowlerId, bowlingTeamPlayers, currentInnings]);

  // Interactive Batting Bench & Order Breakdown
  const battingBench = useMemo(() => {
    const performances = currentInnings?.batting_performances ?? [];
    const perfMap = new Map(performances.map((p) => [p.user_id, p]));

    const active: Array<{
      playerId: string;
      name: string;
      isStriker: boolean;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
    }> = [];

    const dismissed: Array<{
      playerId: string;
      name: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      dismissalType?: string | null;
    }> = [];

    const yetToBat: Array<{
      playerId: string;
      name: string;
    }> = [];

    // 1. Dismissed players
    for (const p of performances) {
      if (p.is_out) {
        const teamPlayer = battingTeamPlayers.find(
          (tp) => tp.user_id === p.user_id,
        );
        dismissed.push({
          playerId: p.user_id,
          name: teamPlayer?.user?.full_name ?? p.user?.full_name ?? "Batter",
          runs: p.runs_scored ?? 0,
          balls: p.balls_faced ?? 0,
          fours: p.fours ?? 0,
          sixes: p.sixes ?? 0,
          dismissalType: p.dismissal_type,
        });
      }
    }

    // 2. Currently batting
    if (strikerId) {
      const p = perfMap.get(strikerId);
      const teamPlayer = battingTeamPlayers.find(
        (tp) => tp.user_id === strikerId,
      );
      active.push({
        playerId: strikerId,
        name: teamPlayer?.user?.full_name ?? strikerDisplay?.name ?? "Striker",
        isStriker: true,
        runs: p?.runs_scored ?? strikerDisplay?.runs ?? 0,
        balls: p?.balls_faced ?? strikerDisplay?.balls ?? 0,
        fours: p?.fours ?? strikerDisplay?.fours ?? 0,
        sixes: p?.sixes ?? strikerDisplay?.sixes ?? 0,
      });
    }
    if (nonStrikerId && nonStrikerId !== strikerId) {
      const p = perfMap.get(nonStrikerId);
      const teamPlayer = battingTeamPlayers.find(
        (tp) => tp.user_id === nonStrikerId,
      );
      active.push({
        playerId: nonStrikerId,
        name:
          teamPlayer?.user?.full_name ??
          nonStrikerDisplay?.name ??
          "Non-Striker",
        isStriker: false,
        runs: p?.runs_scored ?? nonStrikerDisplay?.runs ?? 0,
        balls: p?.balls_faced ?? nonStrikerDisplay?.balls ?? 0,
        fours: p?.fours ?? nonStrikerDisplay?.fours ?? 0,
        sixes: p?.sixes ?? nonStrikerDisplay?.sixes ?? 0,
      });
    }

    // 3. Yet to bat
    for (const tp of battingTeamPlayers) {
      if (tp.user_id === strikerId || tp.user_id === nonStrikerId) continue;
      const perf = perfMap.get(tp.user_id);
      if (!perf || !perf.is_out) {
        yetToBat.push({
          playerId: tp.user_id,
          name: tp.user?.full_name ?? "Player",
        });
      }
    }

    return { active, dismissed, yetToBat };
  }, [
    currentInnings,
    battingTeamPlayers,
    strikerId,
    nonStrikerId,
    strikerDisplay,
    nonStrikerDisplay,
  ]);

  // Bowler Spell Breakdown
  const bowlingSpells = useMemo(() => {
    const bowlingPerfs = currentInnings?.bowling_performances ?? [];
    return bowlingPerfs.map((bp) => {
      const teamPlayer = bowlingTeamPlayers.find(
        (tp) => tp.user_id === bp.user_id,
      );
      const bpo = match?.balls_per_over ?? 6;
      return {
        playerId: bp.user_id,
        name: teamPlayer?.user?.full_name ?? bp.user?.full_name ?? "Bowler",
        overs: bp.overs_bowled ?? 0,
        maidens: bp.maidens ?? 0,
        runs: bp.runs_conceded ?? 0,
        wickets: bp.wickets_taken ?? 0,
        econ: economyRate(bp.runs_conceded ?? 0, bp.balls_bowled ?? 0, bpo),
        isCurrent: bp.user_id === currentBowlerId,
      };
    });
  }, [
    currentInnings,
    bowlingTeamPlayers,
    currentBowlerId,
    match?.balls_per_over,
  ]);

  const isInningsComplete = useMemo(() => {
    if (!match || match.status !== "live") return false;
    const inn = currentInnings;
    if (!inn) return false;

    // The engine's limits (a super over: one over, two wickets).
    const innings = match.current_innings ?? 1;
    const limits = limitsOfInnings(match, innings);
    // Check all out
    if ((inn.total_wickets ?? 0) >= limits.wicketsCap) return true;

    // Check overs limit
    const oversLimit = limits.maxBalls / limits.ballsPerOver;
    if (
      limits.maxBalls > 0 &&
      ((inn.total_balls ?? 0) >= limits.maxBalls ||
        (!isSuperOverInnings(match, innings) &&
          (match.current_over ?? 0) >= oversLimit &&
          (match.current_ball ?? 0) === 0))
    ) {
      return true;
    }

    // Check target chased (2nd innings)
    if (inn.target_runs !== null && inn.target_runs !== undefined) {
      if ((inn.total_runs ?? 0) >= inn.target_runs) return true;
    }

    return inn.is_completed ?? false;
  }, [match, currentInnings]);

  const isOverComplete = useMemo(() => {
    if (!match || match.status !== "live" || isInningsComplete) return false;
    return !currentBowlerId && Boolean(strikerId) && Boolean(nonStrikerId);
  }, [match, isInningsComplete, currentBowlerId, strikerId, nonStrikerId]);

  const isScoringDisabled = useMemo(() => {
    return (
      !isScorer ||
      isProcessing ||
      match?.status !== "live" ||
      // A two-innings match at lunch, tea or stumps: play resumes first.
      Boolean(match?.play_break) ||
      !currentBowlerId ||
      !strikerId ||
      !nonStrikerId ||
      isInningsComplete
    );
  }, [
    isScorer,
    isProcessing,
    match?.status,
    match?.play_break,
    currentBowlerId,
    strikerId,
    nonStrikerId,
    isInningsComplete,
  ]);

  const onScore = async (
    runs: number,
    extra?: { type: string; runs: number; noBallRuns?: NoBallRuns },
    shotZone?: string,
    /** Where it went is asked once it counts (the phone app). */
    hold = false,
  ) => {
    if (match?.status === "scheduled") {
      setTossDialogDismissed(false);
      toast.info("Record the toss to start the match");
      return;
    }
    if (!currentBowlerId || !strikerId || !nonStrikerId) {
      if (!currentBowlerId) setShowSelectBowler(true);
      else setShowSelectBatsmen(true);
      return;
    }
    const res = await handleScore(currentBowlerId, strikerId, nonStrikerId, {
      runsScored: runs,
      extras: extra?.runs ?? 0,
      extraType: extra?.type as never,
      shotZone: shotZone ?? null,
      // Byes / leg byes off a no-ball (absent: off the bat).
      ...(extra?.type === "no_ball" &&
      extra.noBallRuns &&
      extra.noBallRuns !== "bat"
        ? { noBallRuns: extra.noBallRuns }
        : {}),
    }, { hold });
    if (res?.data) {
      // The innings just ended: the break card comes first (its button
      // opens the next innings' openers).
      if ((res.data as { innings_completed?: boolean }).innings_completed) return;
      if (res.data.over_completed || res.data.needs_bowler) {
        handleNeedsBowler();
      } else if (res.data.needs_batsman) {
        setShowSelectBatsmen(true);
      }
    }
  };

  const openWicketDialog = (extraType?: string | null) => {
    // A bye or leg bye armed first is what a run out's runs were.
    const byes = extraType === "bye" || extraType === "leg_bye";
    setWicketExtraType(byes ? null : (extraType ?? null));
    setWicketRunsKind(byes ? (extraType as RunsKind) : "bat");
    setDismissedPlayerId(strikerId);
    setRunsCompletedBeforeRunOut(0);
    setFielderId("");
    // Nothing preselected: a wrong default would be a wrong scorecard.
    setDismissalType("");
    setShowWicketDialog(true);
  };

  const onWicketConfirm = async () => {
    if (!strikerId || !nonStrikerId) return;
    // A retirement is not a ball: recorded as the retire action does.
    if (isRetirementType(dismissalType)) {
      setShowWicketDialog(false);
      setFielderId("");
      setWicketExtraType(null);
      await handleRetirePlayerConfirm({
        playerId: dismissedPlayerId || strikerId,
        type: dismissalType,
      });
      return;
    }
    if (!currentBowlerId) return;
    // The dialog's Confirm says what is missing; nothing to record yet.
    if (wicketMissing(dismissalType, fielderId)) return;

    let runsScored = 0;
    let extras = 0;
    let extraType: ExtraType | undefined = undefined;
    let noBallRuns: NoBallRuns | undefined = undefined;
    const runs = dismissalType === "run_out" ? runsCompletedBeforeRunOut : 0;
    const byes = wicketRunsKind !== "bat" && runs > 0;

    if (wicketExtraType === "wide") {
      // Runs completed on a wide are wides.
      runsScored = 0;
      extras = 1 + runs;
      extraType = "wide";
    } else if (wicketExtraType === "no_ball") {
      extraType = "no_ball";
      if (byes) {
        // Not hit: the runs completed are byes / leg byes off the no-ball.
        extras = 1 + runs;
        noBallRuns = wicketRunsKind;
      } else {
        runsScored = runs;
        extras = 1;
      }
    } else if (byes) {
      // Completed runs are byes, not the batter's; the bowler concedes 0.
      extras = runs;
      extraType = wicketRunsKind as ExtraType;
    } else {
      runsScored = runs;
    }

    const res = await handleScore(currentBowlerId, strikerId, nonStrikerId, {
      runsScored,
      extras,
      extraType,
      isWicket: true,
      dismissalType,
      fielderId: fielderIdOf(fielderId),
      dismissedPlayerId: dismissedPlayerId || strikerId,
      ...(noBallRuns ? { noBallRuns } : {}),
    });
    // Refused: the dialog stays open with the scorer's picks.
    if (res?.error) return;
    setShowWicketDialog(false);
    setFielderId("");
    setWicketExtraType(null);
    setWicketRunsKind("bat");
    setRunsCompletedBeforeRunOut(0);

    if (res?.data) {
      if (res.data.needs_batsman) {
        setShowSelectBatsmen(true);
      } else if (res.data.over_completed || res.data.needs_bowler) {
        setShowSelectBowler(true);
      }
    }
  };

  const createSquadPlayer = async (
    side: "batting" | "bowling",
    name: string,
    existingId?: string,
  ) => handleAddPlayerInline(side, name, match, existingId);

  // Pickers add a player (a new one, or a registered one by id) and select
  // them in the slot being filled. Without signal too: they are shown at once
  // and sent with the queue.
  const createPickedPlayer =
    (side: "batting" | "bowling") =>
    async (name: string, existingId?: string) => {
      const res = await handleAddPlayerInline(side, name, match, existingId);
      return res?.data?.user_id ?? null;
    };

  const refreshSquads = async () => {
    if (match) await loadPlayers(match);
  };

  const squadActiveIds = useMemo(
    () =>
      new Set(
        [strikerId, nonStrikerId, currentBowlerId].filter((id): id is string =>
          Boolean(id),
        ),
      ),
    [strikerId, nonStrikerId, currentBowlerId],
  );

  // Who has played for each side: someone in both squads who played for
  // the other side only (added to this one by mistake) can come off it.
  const squadUsedIds = useMemo(() => {
    const byTeam = new Map<string, Set<string>>();
    if (!match) return byTeam;
    for (const [playerId, teamId] of playedForTeams(match)) {
      const ids = byTeam.get(teamId) ?? new Set<string>();
      ids.add(playerId);
      byTeam.set(teamId, ids);
    }
    return byTeam;
  }, [match]);

  const handleRetirePlayerConfirm = async ({
    playerId,
    type,
    reason,
  }: {
    playerId: string;
    type: "retired_hurt" | "retired_out";
    reason?: string | null;
  }) => {
    if (!match) return;
    // Queued (and applied locally) when offline or behind queued actions.
    const res = await handleRetireBatter({ playerId, type, reason });
    if (res.error) {
      toast.error(res.error);
    } else {
      // The crease now shows the retired batter's end empty; the dialog
      // asking who comes in is the confirmation (no toast).
      setBatsmenFocus(null);
      setShowSelectBatsmen(true);
    }
  };

  const teamNameOf = (id: string | null | undefined) =>
    id === match?.team1?.id
      ? match?.team1?.name
      : id === match?.team2?.id
        ? match?.team2?.name
        : null;

  /** False when nothing was recorded (the dialog stays open). */
  const handleAwardPenaltyConfirm = async (params: {
    teamId: string;
    runs: number;
    reason: string;
    type: "penalty" | "bonus";
  }) => {
    if (!match) return false;
    const res = await handleAwardPenalty(params);
    if (res.error) {
      toast.error(res.error);
      return false;
    }
    if (!res.queued) {
      toast.success(
        `${params.runs} ${params.type === "penalty" ? "penalty" : "bonus"} run${params.runs === 1 ? "" : "s"} to ${teamNameOf(params.teamId) ?? "the team"}`,
      );
    }
    return true;
  };

  /** False when nothing was saved (the dialog stays open). */
  const handleAbandonMatchConfirm = async (params: {
    reason: string;
    resultType: "abandoned" | "no_result" | "win";
    winningTeamId?: string | null;
    notes?: string | null;
  }) => {
    if (!match) return false;
    const res = await callServer(() => abandonMatch(match.id, params));
    if (res.error) {
      toast.error(res.error);
      return false;
    }
    toast.success(
      params.resultType === "win"
        ? `Match awarded to ${teamNameOf(params.winningTeamId) ?? "the winners"}`
        : params.resultType === "no_result"
          ? "Match ended: no result"
          : "Match abandoned",
    );
    await syncFromDb();
    return true;
  };

  /** Lunch, tea, stumps or play again (a two-innings match). */
  const handlePlayBreak = async (action: PlayAction) => {
    if (!match) return;
    const res = await callServer(() => setPlayBreak(match.id, action));
    if (res.error) {
      toast.error(res.error);
      return;
    }
    await syncFromDb();
  };

  /** Revise the chase's target; a refusal is shown in the dialog. */
  const handleReviseTargetConfirm = async (params: {
    targetRuns: number | null;
    overs?: number | null;
  }) => {
    if (!match) return { error: null };
    const res = await callServer(() => updateTargetRuns(match.id, params));
    if (res.error) return { error: res.error };
    toast.success("Target updated");
    await syncFromDb();
    return { error: null };
  };

  /** Correct a ball (any over); the error is shown in the dialog. */
  const handleCorrectBall = async (params: BallCorrection) => {
    const { error, queued = false } = await handleUpdateBall(params);
    return { error, queued };
  };

  // The match's ball log: one read per change of it (`ballLogStampOf`),
  // shared by the Balls view, Fix a mistake and Edit ball's preview.
  // The same live_state entry useLiveResync follows: no extra listener.
  const liveVersion = useLiveState(matchId).version;
  const ballLogStamp = match ? ballLogStampOf(match, liveVersion) : "";
  const ballLogKey = useMemo(
    () => [...ballLogsOf(matchId), ballLogStamp] as const,
    [matchId, ballLogStamp],
  );
  const loadBallLog = useCallback(async () => {
    const log = await queryClient.fetchQuery({
      queryKey: ballLogKey,
      queryFn: fetchBallLog,
      staleTime: Infinity,
    });
    return withCorrections(log, corrections);
  }, [queryClient, ballLogKey, fetchBallLog, corrections]);

  // Score / Scorecard / Balls, in `?tab=` (a reload keeps it; no history
  // entry, no server read).
  const [view, setViewState] = useState<ScoringView>(() =>
    scoringViewFrom(readUrlParam("tab")),
  );
  const setView = useCallback((next: ScoringView) => {
    setViewState(next);
    setUrlParam("tab", next, DEFAULT_SCORING_VIEW);
  }, []);

  /** The queue's actions in the scorer's words (names from both squads). */
  const nameOfPlayer = (id: string | null | undefined) =>
    (id
      ? [...battingTeamPlayers, ...bowlingTeamPlayers].find(
          (p) => p.user_id === id,
        )?.user?.full_name
      : null) ??
    teamNameOf(id) ??
    null;
  const nameOfUnsaved = namesWith(
    nameOfPlayer,
    deadLetters.map((d) => d.action),
  );
  const unsavedItems = deadLetters.map((d) => ({
    id: d.action.queueId,
    description: describeQueuedAction(d.action, nameOfUnsaved),
    error: d.error.startsWith("Not sent")
      ? "Not sent: an earlier action was refused"
      : `Refused: ${d.error}`,
  }));
  const refusedHeadText = refusedHead
    ? describeQueuedAction(refusedHead, nameOfPlayer)
    : null;

  return {
    actionsMenuOpen,
    awaitingServer,
    confirmSkip,
    confirmSuperOver,
    confirmDraw,
    setConfirmDraw,
    showPlayBreak,
    setShowPlayBreak,
    handlePlayBreak,
    handleSetFollowOn,
    handleDrawMatch,
    handleCorrectBall,
    handleDiscardDeadLetter,
    handleResendDeadLetters,
    isChase,
    atInningsBreak,
    startNextInnings,
    loadBallLog,
    fetchBallLog,
    ballLogKey,
    corrections,
    view,
    setView,
    refusedHead,
    refusedHeadText,
    setConfirmSkip,
    setConfirmSuperOver,
    setShowClubDialog,
    setShowFixMistake,
    fixStart,
    setFixStart,
    editingBattingTeamId,
    setEditingBattingTeamId,
    editingLog,
    setEditingLog,
    setShowUnsaved,
    setWicketRunsKind,
    showClubDialog,
    showFixMistake,
    showUnsaved,
    unsavedItems,
    wicketRunsKind,
    findPlayers,
    describePlayer,
    myPlayers,
    authLoading,
    batsmenFocus,
    battingBench,
    battingTeam,
    battingTeamPlayerIds,
    battingTeamPlayers,
    battingSquad,
    bowlingSquad,
    bowlerDisplay,
    bowlingSpells,
    bowlingTeam,
    bowlingTeamPlayerIds,
    battingOnlyIds,
    bowlingOnlyIds,
    battingSide,
    fieldingSide,
    sharedSquadCount,
    bowlingTeamPlayers,
    canDeleteMatch,
    createPickedPlayer,
    createSquadPlayer,
    currentBowlerId,
    currentInnings,
    deadLetterCount,
    dismissalType,
    dismissedPlayerId,
    dismissedPlayerIds,
    editingDelivery,
    error,
    fielderId,
    flushOfflineQueue,
    handleAbandonMatchConfirm,
    handleAwardPenaltyConfirm,
    handleConfirmBatsmen,
    handleConfirmBowler,
    handleEndInnings,
    handleReassignOverBowler,
    handleRedo,
    handleReplaceBatter,
    handleSwapBatters,
    handleCorrectOverBowler,
    handleRetirePlayerConfirm,
    handleReviseTargetConfirm,
    handleSkipHeadAction,
    handleStartMatch,
    handleStartSuperOver,
    handleUndo,
    handleUpdateBall,
    isAuthorized,
    isFreeHit,
    isInningsComplete,
    isOffline,
    isOverComplete,
    isProcessing,
    isSaving,
    isScorer,
    isScoringDisabled,
    isScreenAwake,
    lastBalls,
    lastOverBowlerIds,
    loading,
    match,
    matchId,
    nonStrikerDisplay,
    nonStrikerId,
    onScore,
    onWicketConfirm,
    openWicketDialog,
    overBalls,
    params,
    pendingCount,
    rawDeliveries,
    refreshSquads,
    retireTarget,
    runsCompletedBeforeRunOut,
    scoringKeyboardSuppressed,
    setActionsMenuOpen,
    setBatsmenFocus,
    setDismissalType,
    setDismissedPlayerId,
    setEditingDelivery,
    setFielderId,
    setRetireTarget,
    setRunsCompletedBeforeRunOut,
    setSelectedTossWinner,
    setShowAbandonMatchDialog,
    setShowAddPlayerDialog,
    setShowDeleteMatchDialog,
    setShowEditBallDialog,
    setShowInviteDialog,
    setShowMatchSettingsDialog,
    showEndInnings,
    setShowEndInnings,
    setShowPenaltyBonusDialog,
    setShowPotmDialog,
    setShowReviseTargetDialog,
    setShowSelectBatsmen,
    setShowSelectBowler,
    setShowShortcuts,
    setShowWicketDialog,
    setTossDecision,
    setTossDialogDismissed,
    matchShare,
    showAbandonMatchDialog,
    showAddPlayerDialog,
    showDeleteMatchDialog,
    showEditBallDialog,
    showInviteDialog,
    showMatchSettingsDialog,
    showPenaltyBonusDialog,
    showPotmDialog,
    showReviseTargetDialog,
    showSelectBatsmen,
    showSelectBowler,
    showShortcuts,
    showTossDialog,
    showWicketDialog,
    squadActiveIds,
    squadUsedIds,
    strikerDisplay,
    strikerId,
    sunlightMode,
    syncFromDb,
    syncStuck,
    takingBack,
    toggleSunlightMode,
    toggleVoiceAnnouncements,
    toggleWagonWheelPrompt,
    tossDecision,
    tossWinner,
    undoBusy,
    undoNotice,
    user,
    voiceAnnouncements,
    wagonWheelPrompt,
    wicketExtraType,
  };
}

type ScoringScreen = ReturnType<typeof useScoringScreen>;

/** The screen once its match has loaded (what the sections render). */
export type LoadedScreen = ScoringScreen & {
  match: NonNullable<ScoringScreen["match"]>;
};

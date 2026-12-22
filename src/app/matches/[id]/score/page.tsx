"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { ScoringPanel } from "~/components/matches/scoring-panel";
import { LiveMatchHUD } from "~/components/matches/live-match-hud";
import dynamic from "next/dynamic";
import {
  isRetirementType,
  fielderIdOf,
  wicketMissing,
  type RunsKind,
} from "./components/WicketDialog";
import type {
  BallCorrection,
  DeliveryToEdit,
  LoggedBall,
} from "./components/EditBallDialog";
import type { FixStart } from "./components/FixMistakeDialog";
import { useQueryClient } from "@tanstack/react-query";
import { useLiveState } from "~/lib/hooks/useLiveState";
import { Tabs, TabsContent } from "~/components/ui/tabs";
import {
  Button as DsButton,
  buttonVariants as dsButtonVariants,
} from "~/components/ds/button";
import { ScreenWash } from "~/components/ds/screen";
import type { FixInnings } from "./components/FixMistakeDialog";
import type { Innings, Match } from "~/lib/match-types";
import { isAtInningsBreak } from "./innings-break";
import {
  ScoringBalls,
  ScoringScoreLine,
  ScoringScorecard,
  ScoringViewSwitch,
} from "./components/ScoringViews";
import { setUrlParam } from "~/lib/url-state";
import {
  DEFAULT_SCORING_VIEW,
  ballLogStampOf,
  scorecardMatchOf,
  scoringViewFrom,
  type ScoringSide,
  type ScoringView,
} from "./scoring-views";
import { ConfirmDialog } from "~/components/ui/confirm-dialog";
import { ActionMenu } from "~/components/ds/action-menu";
import { freeHitsOn, nextIsFreeHit } from "~/lib/free-hit";
import { describeQueuedAction } from "./describe-action";
import { overBowlingOf } from "~/lib/firebase/scoring/ball-docs";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import {
  daysOf,
  followOnOf,
  inningsHeading,
  isTwoInningsMatch,
  playBreakName,
  standingLine,
} from "~/lib/multi-innings";
import { OtherScorerNotice } from "./components/OtherScorerNotice";
import { useLiveResync } from "./useLiveResync";
import type { LiveChanges } from "~/lib/scoring-delta";

const TossDialog = dynamic(
  () => import("./components/TossDialog").then((m) => m.TossDialog),
  { ssr: false },
);
const BatsmenDialog = dynamic(
  () => import("./components/BatsmenDialog").then((m) => m.BatsmenDialog),
  { ssr: false },
);
const BowlerDialog = dynamic(
  () => import("./components/BowlerDialog").then((m) => m.BowlerDialog),
  { ssr: false },
);
const WicketDialog = dynamic(
  () => import("./components/WicketDialog").then((m) => m.WicketDialog),
  { ssr: false },
);
const EditBallDialog = dynamic(
  () => import("./components/EditBallDialog").then((m) => m.EditBallDialog),
  { ssr: false },
);
const SquadManagerDialog = dynamic(
  () =>
    import("./components/SquadManagerDialog").then((m) => m.SquadManagerDialog),
  { ssr: false },
);
const PotmDialog = dynamic(
  () => import("./components/PotmDialog").then((m) => m.PotmDialog),
  { ssr: false },
);
const MatchSettingsDialog = dynamic(
  () =>
    import("./components/MatchSettingsDialog").then(
      (m) => m.MatchSettingsDialog,
    ),
  { ssr: false },
);
const PenaltyBonusDialog = dynamic(
  () =>
    import("./components/PenaltyBonusDialog").then((m) => m.PenaltyBonusDialog),
  { ssr: false },
);
const PlayBreakDialog = dynamic(
  () => import("./components/PlayBreakDialog").then((m) => m.PlayBreakDialog),
  { ssr: false },
);
const AbandonMatchDialog = dynamic(
  () =>
    import("./components/AbandonMatchDialog").then((m) => m.AbandonMatchDialog),
  { ssr: false },
);
const DeleteMatchDialog = dynamic(
  () =>
    import("~/components/matches/delete-match-dialog").then(
      (m) => m.DeleteMatchDialog,
    ),
  { ssr: false },
);
const RetirePlayerDialog = dynamic(
  () =>
    import("./components/RetirePlayerDialog").then((m) => m.RetirePlayerDialog),
  { ssr: false },
);
const ReviseTargetDialog = dynamic(
  () =>
    import("./components/ReviseTargetDialog").then((m) => m.ReviseTargetDialog),
  { ssr: false },
);
const DlsCalculatorModal = dynamic(
  () =>
    import("~/components/matches/dls-calculator-modal").then(
      (m) => m.DlsCalculatorModal,
    ),
  { ssr: false },
);
const MatchScorersDialog = dynamic(
  () =>
    import("~/components/matches/match-scorers-dialog").then(
      (m) => m.MatchScorersDialog,
    ),
  { ssr: false },
);
const InviteDialog = dynamic(
  () => import("~/components/invite-dialog").then((m) => m.InviteDialog),
  { ssr: false },
);
const FixMistakeDialog = dynamic(
  () =>
    import("./components/FixMistakeDialog").then((m) => m.FixMistakeDialog),
  { ssr: false },
);
const UnsavedActionsDialog = dynamic(
  () =>
    import("./components/UnsavedActionsDialog").then(
      (m) => m.UnsavedActionsDialog,
    ),
  { ssr: false },
);

/** Fetches the code of the dialogs above (used before going offline). */
function preloadScoringDialogs(): Promise<unknown> {
  return Promise.allSettled([
    import("./components/TossDialog"),
    import("./components/BatsmenDialog"),
    import("./components/BowlerDialog"),
    import("./components/WicketDialog"),
    import("./components/EditBallDialog"),
    import("./components/SquadManagerDialog"),
    import("./components/PotmDialog"),
    import("./components/MatchSettingsDialog"),
    import("./components/PenaltyBonusDialog"),
    import("./components/AbandonMatchDialog"),
    import("./components/RetirePlayerDialog"),
    import("./components/ReviseTargetDialog"),
    import("~/components/matches/dls-calculator-modal"),
    import("~/components/matches/match-scorers-dialog"),
    import("~/components/invite-dialog"),
    import("./components/FixMistakeDialog"),
    import("./components/UnsavedActionsDialog"),
  ]);
}
import { useScoring } from "./useScoring";
import {
  inningsOverNotice,
  isChaseInnings,
  limitsOfInnings,
} from "./innings-notice";
import { getMatchBallLog } from "../../queries";
import {
  isKnownSpectator,
  resolveScorerAccess,
  serverScorerAnswer,
} from "./scorer-access";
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
  useMatchClubChoices,
} from "~/lib/hooks/useMatchQueries";
import { MatchClubDialog } from "~/components/matches/match-club-dialog";
import { Chip, chipVariants } from "~/components/ds/chip";
import { ClubSuggestionCard } from "~/components/matches/club-suggestion";
import { useScoringUIStore } from "~/lib/stores/useScoringUIStore";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";
import { useWakeLock } from "~/lib/hooks/useWakeLock";
import { useKeepConnectionWarm } from "~/lib/hooks/useKeepConnectionWarm";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import { MyPlayersContext } from "~/components/players/your-players";
import { useTakingLong } from "~/lib/hooks/useTakingLong";
import { canDeriveSquadPlayerId } from "~/lib/squad-player-id";
import { cn } from "~/lib/utils";
import {
  updateMatchSettings,
  abandonMatch,
  setPlayBreak,
  updateTargetRuns,
  type PlayAction,
} from "../../mutations";
import type { ExtraType, NoBallRuns } from "../../types";
import { toast } from "sonner";
import {
  ChevronLeft,
  Tv,
  Check,
  Loader2,
  AlertCircle,
  UserPlus,
  Users,
  Award,
  Shield,
  ShieldAlert,
  UserCog,
  Play,
  SlidersHorizontal,
  Sun,
  MoreHorizontal,
  CloudRain,
  WifiOff,
  RefreshCw,
  Eye,
  Lock,
  Clock,
  ChevronDown,
  Volume2,
  Keyboard,
  Compass,
  HeartPulse,
  Crosshair,
  Share2,
  MessageCircle,
  Trash2,
  Flag,
  Pencil,
  Wrench,
  Coffee,
  Handshake,
} from "lucide-react";
import {
  chaseLine,
  deliveryKind,
  deliveryLabel,
  economyRate,
  inningsOvers,
  oversFromBalls,
} from "~/lib/cricket";
import { useMatchShare } from "~/components/matches/use-match-share";
import { matchParts, playedForTeams, sideRuleOf } from "~/lib/match-players";
import type { SideRules } from "./components/player-rows";
import { lookUpPlayers } from "~/lib/player-lookup";
import { PlayerDescribeContext } from "~/components/players/recent-players";
import type { FoundPlayer, PlayerSearchResult } from "~/lib/player-search";
import { PickerMatchState } from "./components/PickerMatchState";
import { PlayerSearchContext } from "./components/PlayerPicker";
import { hapticUndo } from "~/lib/haptics";

import {
  matchShareMessage,
  matchShareUrl,
  whatsappShareUrl,
} from "~/lib/share-match";
import { LiveIndicator } from "~/components/matches/live-indicator";

/**
 * Calls a server action that may get no answer (no signal at the ground):
 * a network failure becomes an error the scorer can read, not a silent
 * rejection that leaves a dialog waiting.
 */
async function callServer<T extends { error?: string | null }>(
  run: () => Promise<T>,
): Promise<T | { error: string }> {
  try {
    return await run();
  } catch {
    return { error: "No connection: nothing was saved. Try again." };
  }
}

/**
 * The scoring screen's state, handlers and derived values (everything the
 * page renders reads them from here).
 */
/**
 * "1st innings", "2nd innings", "Super over 1" (as the overlays name them);
 * a Test's third and fourth innings are each side's 2nd, "(f/o)" marked.
 */
function inningsName(
  match: Pick<Match, "innings_per_side">,
  innings: Pick<Innings, "innings_number" | "follow_on">,
): string {
  const n = innings.innings_number;
  if (isSuperOverInnings(match, n) && !isTwoInningsMatch(match)) {
    return `Super over ${Math.ceil((n - 2) / 2)}`;
  }
  return inningsHeading(match, innings);
}

function useScoringScreen() {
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
    if (!remoteSyncRef.current || isScorerRef.current)
      setShowSelectBowler(true);
  }, [setShowSelectBowler]);

  // At an innings break the openers wait for "Start the chase" on the break
  // card: the scorer checks the total (and undoes a wrong last ball) first.
  const handleNeedsBatsman = useCallback((at?: { inningsBreak: boolean }) => {
    if (at?.inningsBreak) return;
    if (!remoteSyncRef.current || isScorerRef.current) {
      setShowSelectBatsmen(true);
    }
  }, [setShowSelectBatsmen]);

  const scoringOptions = useMemo(
    () => ({
      onNeedsBowler: handleNeedsBowler,
      onNeedsBatsman: handleNeedsBatsman,
    }),
    [handleNeedsBowler, handleNeedsBatsman],
  );

  const {
    match,
    loading,
    error,
    battingTeamPlayers,
    bowlingTeamPlayers,
    strikerId,
    nonStrikerId,
    currentBowlerId,
    lastOverBowlerId,
    lastBalls,
    rawDeliveries,
    isProcessing,
    undoBusy,
    undoNotice,
    handleRedo,
    isSaving,
    syncStuck,
    isOffline,
    pendingCount,
    deadLetterCount,
    deadLetters,
    refusedHead,
    awaitingServer,
    flushOfflineQueue,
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

  // Spectators who opened this link and co-scorers follow live changes.
  const remoteSync = useCallback(async () => {
    remoteSyncRef.current = true;
    try {
      await syncFromDb();
    } finally {
      remoteSyncRef.current = false;
    }
  }, [syncFromDb]);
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
    userId: user?.id,
    busy: isProcessing || pendingCount > 0,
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
    else if (isAdminData === false && !isOffline) forgetScorer(matchId);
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
  useEffect(() => {
    if (spectator) router.replace(`/matches/${matchId}`);
  }, [spectator, router, matchId]);
  useEffect(() => {
    isScorerRef.current = isScorer;
  }, [isScorer]);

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

  const currentInnings = match?.innings?.find(
    (i) => i.innings_number === match?.current_innings,
  );
  // This over's balls, without retirements (logged between balls): the
  // last of them decides a free hit and is the one "Edit last ball" edits.
  const overBalls = rawDeliveries.filter(
    (d) => !(d.is_wicket && isRetirementType(d.dismissal_type)),
  );
  // The ball after a no-ball, while the match plays free hits; it carries
  // on through a wide or another no-ball.
  const isFreeHit = nextIsFreeHit(rawDeliveries, freeHitsOn(match));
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
  const battingTeam = currentInnings
    ? currentInnings.team_id === match?.team1_id
      ? match?.team1
      : match?.team2
    : match?.team1;
  // Sharing the score (header icon and Match Tools): the summary image of
  // the match so far with a message; the scorer pastes the message where
  // the image is downloaded instead (desktop).
  const matchShare = useMatchShare(match, { copyMessage: true });

  const bowlingTeam = currentInnings
    ? currentInnings.team_id === match?.team1_id
      ? match?.team2
      : match?.team1
    : match?.team2;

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
  // look as if they were not on CricScore.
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
    });
    if (res?.data) {
      // The innings just ended: the break card comes first (its button
      // opens the next innings' openers).
      if ((res.data as { innings_completed?: boolean }).innings_completed) return;
      if (res.data.over_completed || res.data.needs_bowler) {
        setShowSelectBowler(true);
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
  // them in the slot being filled.
  const createPickedPlayer =
    (side: "batting" | "bowling") =>
    async (name: string, existingId?: string) => {
      const res = await handleAddPlayerInline(side, name, match, existingId);
      return res?.data?.user_id ?? null;
    };
  // Without signal a player is still added by name (shown at once, sent
  // with the queue); only a phone that cannot work their id out has to wait.
  const addPlayerDisabledReason =
    isOffline && !canDeriveSquadPlayerId()
      ? "Adding players needs a connection. Use the squad you have or reconnect."
      : null;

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
    const res = await handleUpdateBall(params);
    return { error: res?.error ?? null };
  };

  // The match's ball log: one read per change of it (`ballLogStampOf`),
  // shared by the Balls view, Fix a mistake and Edit ball's preview.
  // The same live_state entry useLiveResync follows: no extra listener.
  const liveVersion = useLiveState(matchId).version;
  const ballLogStamp = match ? ballLogStampOf(match, liveVersion) : "";
  const ballLogKey = useMemo(
    () => ["scoringBallLog", matchId, ballLogStamp] as const,
    [matchId, ballLogStamp],
  );
  const fetchBallLog = useCallback(async () => {
    const res = await getMatchBallLog(matchId);
    if (res.error) throw new Error(res.error);
    return (res.data ?? []) as unknown as DeliveryToEdit[];
  }, [matchId]);
  const loadBallLog = useCallback(
    () =>
      queryClient.fetchQuery({
        queryKey: ballLogKey,
        queryFn: fetchBallLog,
        staleTime: Infinity,
      }),
    [queryClient, ballLogKey, fetchBallLog],
  );

  // Score / Scorecard / Balls, in `?tab=` (a reload keeps it; no history
  // entry, no server read).
  const [view, setViewState] = useState<ScoringView>(() =>
    typeof window === "undefined"
      ? DEFAULT_SCORING_VIEW
      : scoringViewFrom(new URLSearchParams(window.location.search).get("tab")),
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
  const unsavedItems = deadLetters.map((d) => ({
    id: d.action.queueId,
    description: describeQueuedAction(d.action, nameOfPlayer),
    error: d.error.startsWith("Not sent")
      ? "Not sent: an earlier action was refused"
      : `Refused: ${d.error}`,
  }));
  const refusedHeadText = refusedHead
    ? describeQueuedAction(refusedHead, nameOfPlayer)
    : null;

  return {
    actionsMenuOpen,
    addPlayerDisabledReason,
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
    lastOverBowlerId,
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
type LoadedScreen = ScoringScreen & {
  match: NonNullable<ScoringScreen["match"]>;
};

/**
 * How long a save may take before the screen says "Saving…". An ordinary
 * save is back in well under a second; past this it is worth a word.
 */
const SAVE_QUIET_MS = 2_000;

/**
 * Save, offline, sunlight and awake status, and the other scorer's notice:
 * on the score card's top line (`onBoard`), or above the Score view when
 * there is no score card (before the start, after the end).
 */
function ScoringStatus({
  s,
  onBoard = false,
}: {
  s: LoadedScreen;
  onBoard?: boolean;
}) {
  const {
    matchId,
    user,
    isOffline,
    match,
    isScorer,
    syncStuck,
    pendingCount,
    flushOfflineQueue,
    isSaving,
    isProcessing,
    sunlightMode,
    isScreenAwake,
    battingTeamPlayers,
    bowlingTeamPlayers,
  } = s;
  const saving = pendingCount > 0 || isSaving || isProcessing;
  const savingLong = useTakingLong(saving, SAVE_QUIET_MS);
  // Quiet text on the dark score card, or on the page.
  const quiet = onBoard
    ? sunlightMode
      ? "text-black/70"
      : "text-board-muted"
    : "text-muted-foreground";
  const playerName = (id: string) =>
    [...battingTeamPlayers, ...bowlingTeamPlayers].find((p) => p.user_id === id)
      ?.user?.full_name ?? null;
  return (
    <>
      {/* Someone else scored this match in the last ~2 minutes */}
      <OtherScorerNotice
        matchId={matchId}
        userId={user?.id}
        nameOf={playerName}
      />
      {/* Save status (instant scoring saves in the background) */}
      {!isOffline &&
        match.status === "live" &&
        isScorer &&
        (syncStuck && pendingCount > 0 ? (
          <button
            type="button"
            onClick={() => void flushOfflineQueue()}
            title="Some changes have not reached the server yet. Tap to send them again."
            className={chipVariants({ tone: "warning", size: "sm" })}
          >
            <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Not saved</span>
            <span className="tabular-nums">({pendingCount})</span>
          </button>
        ) : (
          // What is true (`data-save-state`) and what is worth saying differ
          // for a moment: a ball is kept on the phone the instant it is
          // tapped and sent behind the screen, so a save that is done in a
          // moment shows no spinner (one on every ball made ordinary
          // scoring look like trouble). One that drags says so; one that
          // fails says "Not saved" above.
          <span
            data-save-state={saving ? "saving" : "saved"}
            className={cn("flex items-center gap-1 px-1 text-xs font-medium", quiet)}
            title={saving ? "Saving to the server" : "All changes saved"}
          >
            {savingLong ? (
              <Loader2
                className="h-3 w-3 shrink-0 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            <span>{savingLong ? "Saving…" : "Saved"}</span>
          </span>
        ))}
      {/* Offline indicator */}
      {isOffline && (
        <Chip
          role="status"
          title="Offline: changes are kept on this device"
          tone="warning"
          size="sm"
        >
          <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Offline</span>
          {pendingCount > 0 && <span className="tabular-nums">({pendingCount})</span>}
        </Chip>
      )}
      {/* Sunlight indicator */}
      {sunlightMode && (
        <span className={cn(chipVariants({ size: "sm" }), "hidden bg-black text-white sm:inline-flex")}>
          <Sun className="h-3 w-3" aria-hidden="true" /> Sun
        </span>
      )}

      {/* Awake indicator */}
      {isScreenAwake && (
        <Chip
          title="The screen will not dim or lock while you score"
          tone="outline"
          size="sm"
          className="hidden text-muted-foreground sm:inline-flex"
        >
          {/* Says what it means, not "Awake" (S13). */}
          Screen stays on
        </Chip>
      )}

    </>
  );
}

/** The Match Tools menu (match-level actions). */
function MatchToolsMenu({ s }: { s: LoadedScreen }) {
  const {
    setActionsMenuOpen,
    sunlightMode,
    isScorer,
    setShowMatchSettingsDialog,
    setShowEndInnings,
    isInningsComplete,
    match,
    isChase,
    setShowReviseTargetDialog,
    strikerDisplay,
    setRetireTarget,
    nonStrikerDisplay,
    setShowPenaltyBonusDialog,
    user,
    setShowInviteDialog,
    toggleWagonWheelPrompt,
    wagonWheelPrompt,
    toggleVoiceAnnouncements,
    voiceAnnouncements,
    toggleSunlightMode,
    setShowShortcuts,
    canDeleteMatch,
    setShowDeleteMatchDialog,
    setShowAbandonMatchDialog,
    actionsMenuOpen,
    showClubDialog,
    setShowClubDialog,
    setShowAddPlayerDialog,
    setShowFixMistake,
    setShowPlayBreak,
    setConfirmDraw,
    matchShare,
  } = s;
  const twoInnings = isTwoInningsMatch(match);
  const club = useMatchClubChoices(
    match,
    user?.id,
    isScorer,
    actionsMenuOpen || showClubDialog,
  );
  const [showDls, setShowDls] = useState(false);
  const [showScorers, setShowScorers] = useState(false);
  const live = match.status === "live";
  // The top bar has only back, the views and this: Squads and Share live
  // here too. Fix a mistake has the keypad's pencil (S5).
  return (
    <>
      <ActionMenu
        title="Match tools"
        onOpenChange={setActionsMenuOpen}
        contentClassName="w-64"
        trigger={
          <DsButton
            variant="surface"
            size="icon"
            className={cn(
              "shrink-0 sm:w-auto sm:px-4",
              sunlightMode && "border-2 border-black bg-white font-bold text-black",
            )}
            // Named as it reads from sm up (X4); phones show ⋯ alone.
            aria-label="Match tools"
            title="Match tools & scoring options"
          >
            <span className="hidden sm:inline">Match tools</span>
            <MoreHorizontal className="sm:hidden" />
            <ChevronDown className="hidden opacity-60 sm:inline" />
          </DsButton>
        }
        groups={[
          // First: the screen is scored outdoors, and this is what helps
          // in bright light (S13), not three groups down.
          {
            items: [
              {
                key: "sunlight",
                label: `Sunlight mode: ${sunlightMode ? "On" : "Off"}`,
                icon: Sun,
                onSelect: toggleSunlightMode,
              },
            ],
          },
          {
            label: "This match",
            items: [
              // First: any ball, any over (the keypad has it as a word too).
              // Replace below moves a whole match, for a wrong player only.
              isScorer && {
                key: "fix",
                label: "Fix a mistake",
                icon: Wrench,
                onSelect: () => setShowFixMistake(true),
              },
              {
                key: "squads",
                label: "Squads: add or remove players",
                icon: Users,
                onSelect: () => setShowAddPlayerDialog(true),
              },
              isScorer && {
                key: "settings",
                label: "Match settings",
                icon: SlidersHorizontal,
                onSelect: () => setShowMatchSettingsDialog(true),
              },
              // The team sheet, where any player can be replaced.
              isScorer && {
                key: "replace",
                label: "Replace a player",
                icon: UserCog,
                href: `/matches/${match.id}/players`,
              },
              // The main match's chase only (updateTargetRuns refuses others,
              // and a two-innings match's target follows its totals).
              live &&
                isScorer &&
                isChase &&
                !isTwoInningsMatch(match) &&
                !isSuperOverInnings(match, match.current_innings ?? 1) && {
                  key: "target",
                  label: "Revise target / overs",
                  icon: Crosshair,
                  onSelect: () => setShowReviseTargetDialog(true),
                },
              live &&
                isScorer &&
                strikerDisplay && {
                  key: "retire-striker",
                  label: `Retire ${strikerDisplay.name}`,
                  icon: HeartPulse,
                  onSelect: () =>
                    setRetireTarget({
                      playerId: strikerDisplay.id,
                      playerName: strikerDisplay.name,
                    }),
                },
              live &&
                isScorer &&
                nonStrikerDisplay && {
                  key: "retire-non-striker",
                  label: `Retire ${nonStrikerDisplay.name}`,
                  icon: HeartPulse,
                  onSelect: () =>
                    setRetireTarget({
                      playerId: nonStrikerDisplay.id,
                      playerName: nonStrikerDisplay.name,
                    }),
                },
              live &&
                isScorer && {
                  key: "penalty",
                  label: "Penalty / bonus runs",
                  icon: ShieldAlert,
                  onSelect: () => setShowPenaltyBonusDialog(true),
                },
              // Always here; the scoreboard shows it only near the end (S13).
              live &&
                isScorer &&
                !isInningsComplete && {
                  key: "end-innings",
                  label: twoInnings ? "Declare or end innings" : "End innings",
                  icon: Flag,
                  onSelect: () => setShowEndInnings(true),
                },
              // A two-innings match: its breaks and days, and a draw when
              // time runs out.
              live &&
                isScorer &&
                twoInnings && {
                  key: "play-break",
                  label: match.play_break
                    ? `${playBreakName(match.play_break)}: resume play`
                    : "Lunch, tea or stumps",
                  icon: Coffee,
                  onSelect: () => setShowPlayBreak(true),
                },
              live &&
                isScorer &&
                twoInnings && {
                  key: "draw",
                  label: "Draw the match (time is up)",
                  icon: Handshake,
                  destructive: true,
                  onSelect: () => setConfirmDraw(true),
                },
              live &&
                isScorer &&
                !twoInnings && {
                  key: "dls",
                  label: "DLS calculator",
                  icon: CloudRain,
                  onSelect: () => setShowDls(true),
                },
              (live || match.status === "scheduled") &&
                isScorer && {
                  key: "abandon",
                  label: "End the match early (rain, walkover)",
                  icon: Flag,
                  destructive: true,
                  onSelect: () => setShowAbandonMatchDialog(true),
                },
            ],
          },
          {
            label: "People",
            items: [
              isScorer && {
                key: "scorers",
                label: "Add or invite scorers",
                icon: Users,
                onSelect: () => setShowScorers(true),
              },
              club.offer && {
                key: "club",
                label: match.club_id ? "Change club" : "Add to club",
                icon: Shield,
                onSelect: () => setShowClubDialog(true),
              },
              {
                key: "invite",
                label: "Invite someone to CricScore",
                icon: UserPlus,
                onSelect: () => setShowInviteDialog(true),
              },
            ],
          },
          {
            label: "Share",
            items: [
              {
                key: "share",
                label: live ? "Share the live score" : "Share the result",
                icon: Share2,
                onPointerDown: matchShare.prepare,
                onSelect: () => void matchShare.share(),
              },
              {
                key: "overlay",
                label: "Open the broadcast overlay",
                icon: Tv,
                href: `/overlay/${match.id}`,
                external: true,
              },
              {
                key: "whatsapp",
                label: "Share on WhatsApp",
                icon: MessageCircle,
                href: whatsappShareUrl(
                  matchShareMessage(match, matchShareUrl(match.id)),
                ),
                external: true,
              },
            ],
          },
          {
            label: "Preferences",
            items: [
              {
                key: "wagon",
                label: `Wagon wheel prompt: ${wagonWheelPrompt ? "On" : "Off"}`,
                icon: Compass,
                onSelect: toggleWagonWheelPrompt,
              },
              {
                key: "voice",
                label: `Voice announcements: ${voiceAnnouncements ? "On" : "Off"}`,
                icon: Volume2,
                onSelect: toggleVoiceAnnouncements,
              },
              {
                key: "shortcuts",
                label: "Keyboard shortcuts",
                icon: Keyboard,
                desktopOnly: true,
                onSelect: () => setShowShortcuts(true),
              },
            ],
          },
          {
            items: [
              canDeleteMatch && {
                key: "delete",
                label: "Delete match",
                icon: Trash2,
                destructive: true,
                onSelect: () => setShowDeleteMatchDialog(true),
              },
            ],
          },
        ]}
      />
      {live && isScorer && showDls && (
        <DlsCalculatorModal
          match={match}
          canEdit={isScorer}
          open
          onOpenChange={setShowDls}
        />
      )}
      {isScorer && showScorers && (
        <MatchScorersDialog
          matchId={match.id}
          match={match}
          isCreator={match.created_by === user?.id}
          open
          onOpenChange={setShowScorers}
        />
      )}
    </>
  );
}

/**
 * The top bar, as on the other detail screens (`ScreenBar`): the round back
 * button, Score / Scorecard / Balls where the title was, and Match tools.
 * Who bats, the innings and the save status are on the score card's top
 * line (docs/scoring-screen-ux.md). The screen's one h1 is for screen
 * readers; Match tools is titled with the match.
 */
function ScoringBar({ s }: { s: LoadedScreen }) {
  const { sunlightMode, match } = s;
  const title = `${match.team1.short_name || match.team1.name} vs ${
    match.team2.short_name || match.team2.name
  }`;
  const bar = (
    <div className="mx-auto flex w-full max-w-6xl items-center gap-2 px-2.5 pb-1 pt-[max(0.25rem,env(safe-area-inset-top))] sm:px-4 sm:pb-1.5 sm:pt-2">
      <h1 className="sr-only">Scoring {title}</h1>
      <Link
        href={`/matches/${match.id}`}
        aria-label="Exit scoring and return to match details"
        title="Exit scoring"
        className={cn(
          dsButtonVariants({ variant: "surface", size: "icon" }),
          "shrink-0",
          sunlightMode && "border-2 border-black bg-white text-black",
        )}
      >
        <ChevronLeft />
      </Link>
      <ScoringViewSwitch
        sunlight={sunlightMode}
        className="min-w-0 flex-1 sm:mx-auto sm:max-w-md"
      />
      <MatchToolsMenu s={s} />
    </div>
  );
  return (
    <header
      className={cn(
        "shrink-0",
        sunlightMode && "border-b-2 border-black bg-white",
      )}
    >
      {sunlightMode ? bar : <ScreenWash>{bar}</ScreenWash>}
    </header>
  );
}

/** Offline / unsynced actions banner, and the actions the server refused. */
function SyncBanner({ s }: { s: LoadedScreen }) {
  const {
    isOffline,
    pendingCount,
    syncStuck,
    deadLetterCount,
    isProcessing,
    flushOfflineQueue,
    refusedHead,
    refusedHeadText,
    setConfirmSkip,
    setShowUnsaved,
  } = s;
  const changes = (n: number) => `${n} change${n === 1 ? "" : "s"}`;
  return (
    <>
      {/* Offline Alert & Sync Banner (not for instant saves in progress) */}
      {(isOffline || (pendingCount > 0 && syncStuck)) && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs font-medium sm:px-6",
            isOffline
              ? "border-warning/40 bg-warning/10 text-warning dark:bg-warning/20"
              : "border-primary/40 bg-primary/10 text-primary dark:bg-primary/20",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                "h-2 w-2 shrink-0 rounded-full",
                isOffline ? "bg-warning" : "bg-primary",
              )}
              aria-hidden="true"
            />
            <span>
              {isOffline ? (
                <>
                  <strong className="font-semibold">Offline:</strong> keep
                  scoring.{" "}
                  {pendingCount > 0
                    ? `${changes(pendingCount)} kept on this device, sent when you are back online.`
                    : "Changes are kept on this device."}
                </>
              ) : refusedHead ? (
                <>
                  <strong className="font-semibold">Not saved:</strong> the
                  server refused “{refusedHeadText}”
                  {refusedHead.lastError ? ` (${refusedHead.lastError})` : ""}.
                  {pendingCount > 1
                    ? ` ${changes(pendingCount - 1)} after it wait${pendingCount - 1 === 1 ? "s" : ""}.`
                    : ""}
                </>
              ) : (
                <>
                  <strong className="font-semibold">Not saved yet:</strong>{" "}
                  {changes(pendingCount)} kept on this device. No answer from
                  the server; they are sent again shortly.
                </>
              )}
            </span>
          </div>
          {!isOffline && pendingCount > 0 && (
            <div className="flex items-center gap-2">
              {/* Only an action the server refused may be dropped: one that
                  went unanswered may yet be saved. */}
              {refusedHead && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={isProcessing}
                  onClick={() => setConfirmSkip(true)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  Discard it
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={isProcessing}
                onClick={() => flushOfflineQueue()}
                className="gap-1"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", isProcessing && "animate-spin")}
                  aria-hidden="true"
                />
                {isProcessing ? "Sending…" : "Send now"}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Lasting until reviewed: what the server refused */}
      {deadLetterCount > 0 && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive sm:px-6"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {deadLetterCount === 1
                ? "1 action not saved"
                : `${deadLetterCount} actions not saved`}
              : not on the scorecard.
            </span>
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowUnsaved(true)}
            className="shrink-0"
          >
            Review
          </Button>
        </div>
      )}
    </>
  );
}

/** Notices for a match not started, finished, or watched. */
function MatchNotices({ s }: { s: LoadedScreen }) {
  const {
    match,
    setTossDialogDismissed,
    setShowPotmDialog,
    setShowFixMistake,
    isScorer,
    user,
    matchId,
    syncFromDb,
    matchShare,
    battingTeamPlayers,
    bowlingTeamPlayers,
  } = s;
  // The finished card's line: each side's total, then who was named best.
  const bpo = match.balls_per_over ?? 6;
  const totals = [...(match.innings ?? [])]
    .sort((a, b) => a.innings_number - b.innings_number)
    .map((inn) => {
      const team = inn.team_id === match.team2_id ? match.team2 : match.team1;
      return `${team.short_name || team.name} ${inn.total_runs ?? 0}/${inn.total_wickets ?? 0}${inn.declared ? "d" : ""} (${oversFromBalls(inn.total_balls ?? 0, bpo)})`;
    })
    .join(" · ");
  const potmName = match.player_of_the_match_id
    ? [...battingTeamPlayers, ...bowlingTeamPlayers].find(
        (p) => p.user_id === match.player_of_the_match_id,
      )?.user?.full_name ?? null
    : null;
  return (
    <>
      {match.status === "scheduled" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              Match scheduled: toss required
            </p>
            <p className="text-xs text-muted-foreground">
              Record the toss winner and their decision to start the match and
              enable scoring.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => setTossDialogDismissed(false)}
            className="font-medium"
          >
            <Play className="mr-1.5 h-4 w-4" /> Record toss & start
          </Button>
        </div>
      )}

      {match.status === "completed" && (
        // The result, the totals and the player of the match, then what a
        // scorer does next: share it (to WhatsApp, the moment it ends).
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="min-w-0">
            <p className="text-balance text-sm font-semibold">
              {match.result_description || "Match completed"}
            </p>
            {totals && (
              <p className="font-score text-xs tabular-nums text-muted-foreground">
                {totals}
              </p>
            )}
            {potmName && (
              <p className="text-xs text-muted-foreground">
                Player of the match: {potmName}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onPointerDown={matchShare.prepare}
              onClick={() => void matchShare.share()}
              disabled={matchShare.busy}
              className="font-medium max-sm:min-h-11"
            >
              {matchShare.busy ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Share2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
              )}
              Share result
            </Button>
            {isScorer && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowFixMistake(true)}
                className="font-medium max-sm:min-h-11"
              >
                <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Fix a mistake
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowPotmDialog(true)}
              className="font-medium max-sm:min-h-11"
            >
              <Award className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {match.player_of_the_match_id
                ? "Change player of the match"
                : "Choose player of the match"}
            </Button>
          </div>
        </div>
      )}
      {/* A finished match whose players play for the scorer's club. */}
      <ClubSuggestionCard
        match={match}
        isScorer={isScorer}
        onAdded={() => void syncFromDb()}
      />

      {!isScorer && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 sm:p-4">
          <div className="flex min-w-0 items-center gap-3">
            <Eye
              className="h-5 w-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold text-foreground sm:text-sm">
                  Spectator view
                </p>
                {match.status === "live" && <LiveIndicator />}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {user
                  ? "Only this match's scorers can score it."
                  : "Scorers invited to this match can sign in to score."}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!user ? (
              <Button size="sm" asChild>
                <Link href={`/auth/login?redirect=/matches/${matchId}/score`}>
                  Sign in to score
                </Link>
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              asChild
            >
              <Link href={`/matches/${matchId}`}>Match page</Link>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              asChild
            >
              <Link href={`/overlay/${matchId}`} target="_blank">
                Overlay
              </Link>
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

/** The live scoreboard (batters, bowler, this over). */
function Scoreboard({ s }: { s: LoadedScreen }) {
  const {
    match,
    currentInnings,
    battingTeam,
    isScorer,
    handleEndInnings,
    isProcessing,
    strikerDisplay,
    nonStrikerDisplay,
    bowlerDisplay,
    lastBalls,
    rawDeliveries,
    strikerId,
    nonStrikerId,
    handleConfirmBatsmen,
    setTossDialogDismissed,
    setBatsmenFocus,
    setShowSelectBatsmen,
    setShowSelectBowler,
    sunlightMode,
  } = s;
  return (
    <>
      <LiveMatchHUD
        match={match}
        currentInnings={currentInnings}
        battingTeamName={battingTeam?.name}
        sideOnPhones
        // Between innings the break card follows the score: no empty
        // "Select striker" / "No bowler yet" rows above it.
        scoreOnly={s.atInningsBreak}
        status={<ScoringStatus s={s} onBoard />}
        onEndInnings={
          // Once the innings is over, its banner says what happens next.
          isScorer && !s.isInningsComplete
            ? (options) => void handleEndInnings(options?.declared)
            : undefined
        }
        endInningsOpen={s.showEndInnings}
        onEndInningsOpenChange={s.setShowEndInnings}
        isProcessing={isProcessing}
        striker={strikerDisplay}
        nonStriker={nonStrikerDisplay}
        bowler={bowlerDisplay}
        lastBalls={lastBalls}
        rawDeliveries={rawDeliveries}
        onSwapStriker={
          isScorer
            ? () => {
                if (strikerId && nonStrikerId && !isProcessing) {
                  void handleConfirmBatsmen(nonStrikerId, strikerId);
                }
              }
            : undefined
        }
        onChangeStriker={
          isScorer
            ? () => {
                if (match.status === "scheduled") {
                  setTossDialogDismissed(false);
                  toast.info("Record the toss to start the match");
                  return;
                }
                setBatsmenFocus("striker");
                setShowSelectBatsmen(true);
              }
            : undefined
        }
        onChangeNonStriker={
          isScorer
            ? () => {
                if (match.status === "scheduled") {
                  setTossDialogDismissed(false);
                  toast.info("Record the toss to start the match");
                  return;
                }
                setBatsmenFocus("nonStriker");
                setShowSelectBatsmen(true);
              }
            : undefined
        }
        onChangeBowler={
          isScorer
            ? () => {
                if (match.status === "scheduled") {
                  setTossDialogDismissed(false);
                  toast.info("Record the toss to start the match");
                  return;
                }
                setShowSelectBowler(true);
              }
            : undefined
        }
        sunlightMode={sunlightMode}
      />
    </>
  );
}

/** Innings complete, new over and new batter prompts. */
function ConsoleBanners({ s }: { s: LoadedScreen }) {
  const {
    isInningsComplete,
    match,
    isScorer,
    handleEndInnings,
    isProcessing,
    isOverComplete,
    setShowSelectBowler,
    strikerId,
    nonStrikerId,
    setShowSelectBatsmen,
    currentInnings,
    isChase,
    isOffline,
    awaitingServer,
    atInningsBreak,
    startNextInnings,
    setView,
    handleSetFollowOn,
    setShowPlayBreak,
  } = s;
  const notice = inningsOverNotice({ isChase, isOffline, awaitingServer });
  const twoInnings = isTwoInningsMatch(match);
  // A two-innings match: the follow-on while it can be decided (before the
  // third innings' first ball), and where the side about to bat stands.
  const followOn =
    atInningsBreak && currentInnings
      ? followOnOf(match, match.innings ?? [], false)
      : null;
  // The innings just closed, for the break card: its side and total.
  const closed = atInningsBreak
    ? (match.innings ?? []).find(
        (i) => i.innings_number === (currentInnings?.innings_number ?? 1) - 1,
      )
    : undefined;
  const nameOfSide = (teamId: string | null | undefined) =>
    (teamId === match.team2_id ? match.team2 : match.team1)?.name ?? "";
  const superOver = isSuperOverInnings(
    match,
    currentInnings?.innings_number ?? 1,
  );
  const standing =
    twoInnings && !superOver && currentInnings && !isChase
      ? standingLine(
          match.innings ?? [],
          currentInnings,
          nameOfSide(currentInnings.team_id),
        )
      : null;
  // Nothing bowled yet: the openers and the opening bowler come first.
  const inningsStart = (currentInnings?.total_balls ?? 0) === 0;
  const oneEmpty = Boolean(strikerId) !== Boolean(nonStrikerId);
  return (
    <>
      {/* A two-innings match at lunch, tea or stumps: scoring waits. */}
      {match.status === "live" && match.play_break && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 sm:p-4"
        >
          <div className="space-y-0.5">
            <p className="text-sm font-semibold">
              {playBreakName(match.play_break)}, day {match.current_day ?? 1}
            </p>
            <p className="text-xs text-muted-foreground">
              {match.play_break === "stumps"
                ? "Play has ended for the day."
                : "Scoring resumes when play does."}
            </p>
          </div>
          {isScorer && (
            <Button
              size="sm"
              onClick={() => setShowPlayBreak(true)}
              disabled={isProcessing}
              className="h-10"
            >
              {match.play_break === "stumps"
                ? `Start day ${(match.current_day ?? 1) + 1}`
                : "Resume play"}
            </Button>
          )}
        </div>
      )}

      {/* Innings Complete Banner */}
      {isInningsComplete && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-warning dark:bg-warning/20 sm:p-4"
        >
          <div className="space-y-0.5">
            <p className="flex items-center gap-1.5 text-xs font-bold sm:text-sm">
              {notice.title}
            </p>
            <p className="text-xs text-muted-foreground">
              {notice.text}
            </p>
          </div>
          {notice.action && isScorer && (
            <Button
              size="sm"
              onClick={() => void handleEndInnings()}
              disabled={isProcessing}
              className="h-10"
            >
              {notice.action === "finish" ? "Finish the match" : "End innings"}
            </Button>
          )}
        </div>
      )}

      {/* Innings break: the total to agree with the umpire, the scorecard to
          check (a wrong last ball: the keypad's Undo, right below), then the
          next innings' openers. */}
      {atInningsBreak && closed && (
        <div
          role="status"
          className="space-y-3 rounded-xl border border-border bg-card p-4"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold">Innings break</p>
            <p className="font-score text-base font-semibold tabular-nums">
              {nameOfSide(closed.team_id)} {closed.total_runs ?? 0}/
              {closed.total_wickets ?? 0}
              {closed.declared ? "d" : ""}{" "}
              <span className="text-sm text-muted-foreground">
                ({oversFromBalls(closed.total_balls ?? 0, match.balls_per_over ?? 6)} ov)
              </span>
            </p>
            {isChase && currentInnings?.target_runs ? (
              <p className="text-xs text-muted-foreground">
                {nameOfSide(currentInnings.team_id)} need{" "}
                {currentInnings.target_runs} to win.
              </p>
            ) : standing ? (
              <p className="text-xs text-muted-foreground">
                {standing}. {nameOfSide(currentInnings?.team_id)} bat next
                {currentInnings?.follow_on ? ", following on" : ""}.
              </p>
            ) : null}
          </div>
          {followOn && isScorer && (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-sm">
                {nameOfSide(followOn.leaderId)} lead by{" "}
                <span className="font-semibold tabular-nums">{followOn.lead}</span>{" "}
                (the follow-on needs {followOn.needed}). Their captain decides
                whether {nameOfSide(followOn.trailerId)} bat again.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={followOn.enforced ? "default" : "outline"}
                  aria-pressed={followOn.enforced}
                  onClick={() => {
                    if (!followOn.enforced) void handleSetFollowOn(true);
                  }}
                  disabled={isProcessing}
                  className="max-sm:min-h-11"
                >
                  Enforce: {nameOfSide(followOn.trailerId)} bat
                </Button>
                <Button
                  size="sm"
                  variant={followOn.enforced ? "outline" : "default"}
                  aria-pressed={!followOn.enforced}
                  onClick={() => {
                    if (followOn.enforced) void handleSetFollowOn(false);
                  }}
                  disabled={isProcessing}
                  className="max-sm:min-h-11"
                >
                  Don&apos;t enforce: {nameOfSide(followOn.leaderId)} bat
                </Button>
              </div>
            </div>
          )}
          {isScorer && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={startNextInnings}
                disabled={isProcessing}
                className="font-medium max-sm:min-h-11"
              >
                {isChase
                  ? "Start the chase"
                  : superOver
                    ? "Start the super over"
                    : "Start the next innings"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setView("scorecard")}
                className="font-medium max-sm:min-h-11"
              >
                Scorecard
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Choose the bowler: the opening one, or after an over */}
      {isOverComplete && !atInningsBreak && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 p-3 text-primary dark:bg-primary/20 sm:p-4">
          <div className="space-y-0.5">
            <p className="flex items-center gap-1.5 text-xs font-bold sm:text-sm">
              {inningsStart
                ? "Choose the opening bowler"
                : `Over ${match.current_over} complete`}
            </p>
            <p className="text-xs text-muted-foreground">
              {inningsStart
                ? "Pick who bowls the first over to start scoring."
                : `Choose the bowler for over ${match.current_over + 1}.`}
            </p>
          </div>
          {isScorer && (
            <Button
              size="sm"
              onClick={() => setShowSelectBowler(true)}
              disabled={isProcessing}
              className="h-10"
            >
              Choose bowler
            </Button>
          )}
        </div>
      )}

      {/* Choose the batters: the openers, or after a wicket */}
      {match.status === "live" &&
        (!strikerId || !nonStrikerId) &&
        !isInningsComplete &&
        !atInningsBreak && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-warning dark:bg-warning/20 sm:p-4">
            <div className="space-y-0.5">
              <p className="flex items-center gap-1.5 text-xs font-bold sm:text-sm">
                {oneEmpty
                  ? "Choose the new batter"
                  : inningsStart
                    ? "Choose the opening batters"
                    : "Choose the batters"}
              </p>
              <p className="text-xs text-muted-foreground">
                {oneEmpty
                  ? "A batter is out or has retired: who comes in?"
                  : "Scoring starts once both batters are in."}
              </p>
            </div>
            {isScorer && (
              <Button
                size="sm"
                onClick={() => setShowSelectBatsmen(true)}
                disabled={isProcessing}
                className="h-10"
              >
                {oneEmpty ? "Choose batter" : "Choose batters"}
              </Button>
            )}
          </div>
        )}
    </>
  );
}

/** The keypad for scorers, the read-only view for others. */
function Console({ s }: { s: LoadedScreen }) {
  const {
    isScorer,
    match,
    rawDeliveries,
    bowlingTeamPlayers,
    bowlerDisplay,
    battingTeamPlayers,
    strikerDisplay,
    onScore,
    openWicketDialog,
    handleUndo,
    overBalls,
    setEditingDelivery,
    setShowEditBallDialog,
    strikerId,
    nonStrikerId,
    isProcessing,
    handleConfirmBatsmen,
    lastBalls,
    isFreeHit,
    isScoringDisabled,
    undoBusy,
    undoNotice,
    handleRedo,
    scoringKeyboardSuppressed,
    sunlightMode,
    wagonWheelPrompt,
    showShortcuts,
    setShowShortcuts,
    awaitingServer,
    isInningsComplete,
    isChase,
    setShowFixMistake,
  } = s;
  // Waiting for the server's answer (a ball that ends the innings, a
  // correction): say why the keypad does not respond.
  const waitingNote = awaitingServer
    ? isInningsComplete
      ? isChase
        ? "Saving the last ball. The result follows."
        : "Saving the last ball. The next innings opens after it."
      : "Saving. Scoring goes on once the server answers."
    : null;
  return (
    <>
      {!isScorer ? (
        <div className="space-y-3">
          <Card className="rounded-xl border border-border bg-card shadow-sm">
            <CardContent className="space-y-3 p-3.5 sm:p-4">
              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Over {match.current_over + 1}
                  </h3>
                </div>
                <Badge
                  variant="outline"
                  size="sm"
                  className="text-muted-foreground"
                >
                  {rawDeliveries.length} ball
                  {rawDeliveries.length === 1 ? "" : "s"} this over
                </Badge>
              </div>

              {rawDeliveries.length > 0 ? (
                <div className="space-y-2">
                  {rawDeliveries
                    .slice()
                    .reverse()
                    .map((d, idx) => {
                      const bowlerName =
                        bowlingTeamPlayers.find(
                          (p) => p.user_id === d.bowler_id,
                        )?.user?.full_name ??
                        bowlerDisplay?.name ??
                        "Bowler";
                      const batterName =
                        battingTeamPlayers.find(
                          (p) => p.user_id === d.batsman_id,
                        )?.user?.full_name ??
                        (d.is_wicket
                          ? "Dismissed Batter"
                          : (strikerDisplay?.name ?? "Batter"));
                      const isBoundary =
                        d.runs_scored === 4 || d.runs_scored === 6;
                      const isWicket = deliveryKind(d) === "wicket";
                      return (
                        <div
                          key={d.id || idx}
                          className={cn(
                            "flex items-center justify-between rounded-xl border p-2.5 text-xs transition-colors",
                            isWicket
                              ? "border-destructive/30 bg-destructive/10 text-destructive"
                              : isBoundary
                                ? d.runs_scored === 6
                                  ? "border-six/30 bg-six/10 text-six"
                                  : "border-success/30 bg-success/10 text-success"
                                : "border-border/50 bg-muted/30 text-foreground",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="w-8 shrink-0 font-score text-xs font-bold tabular-nums text-muted-foreground">
                              {d.over_number}.{d.ball_number}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-semibold">
                                <strong>{bowlerName}</strong> to{" "}
                                <strong>{batterName}</strong>
                              </p>
                              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                {d.extra_type ? (
                                  <span className="font-medium capitalize text-warning">
                                    {d.extra_type.replace("_", " ")} ({d.extras}{" "}
                                    extra
                                    {d.extras === 1 ? "" : "s"})
                                  </span>
                                ) : null}
                                {d.shot_zone ? (
                                  <span className="capitalize text-primary">
                                    Shot: {d.shot_zone.replace("_", " ")}
                                  </span>
                                ) : null}
                                {d.dismissal_type ? (
                                  <span className="font-medium capitalize text-destructive">
                                    {isWicket ? "Out: " : ""}
                                    {d.dismissal_type.replace("_", " ")}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <span
                              className={cn(
                                "inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg px-2 font-score text-xs font-bold tabular-nums",
                                isWicket
                                  ? "bg-wicket text-wicket-foreground"
                                  : d.runs_scored === 6
                                    ? "bg-six text-six-foreground"
                                    : d.runs_scored === 4
                                      ? "bg-four text-four-foreground"
                                      : d.runs_scored === 0 && !d.extra_type
                                        ? "bg-muted text-muted-foreground"
                                        : "border border-extra/30 bg-extra/15 text-extra",
                              )}
                            >
                              {deliveryLabel(d)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border/60 py-6 text-center text-xs text-muted-foreground">
                  <Clock className="mx-auto mb-1.5 h-5 w-5 opacity-40" />
                  Awaiting the first delivery of over {match.current_over + 1}
                  ...
                </div>
              )}
            </CardContent>
          </Card>

          {/* Locked Console Info Card */}
          <div className="flex items-center justify-between rounded-xl border border-border/60 bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
              <span>
                Scoring keypad locked · Live feed updates automatically
              </span>
            </div>
            {/* The Scorecard view, in place: nothing to leave the screen for. */}
            <button
              type="button"
              onClick={() => s.setView("scorecard")}
              className="shrink-0 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              Scorecard
            </button>
          </div>
        </div>
      ) : (
        <ScoringPanel
          onScore={onScore}
          onWicket={openWicketDialog}
          onUndo={() => void handleUndo()}
          onEditLastBall={() => {
            const d = overBalls.at(-1);
            if (d) {
              setEditingDelivery(d);
              setShowEditBallDialog(true);
            }
          }}
          onSwapStriker={() => {
            if (strikerId && nonStrikerId && !isProcessing) {
              void handleConfirmBatsmen(nonStrikerId, strikerId);
            }
          }}
          onSelectBall={(idx) => {
            const d = rawDeliveries[idx];
            if (d) {
              setEditingDelivery(d);
              setShowEditBallDialog(true);
            }
          }}
          onEditBalls={
            match.status === "live" ? () => setShowFixMistake(true) : undefined
          }
          waitingNote={waitingNote}
          freeHitsOn={freeHitsOn(match)}
          currentOver={match.current_over}
          currentBall={match.current_ball}
          lastBalls={lastBalls}
          isFreeHit={isFreeHit}
          disabled={isScoringDisabled}
          undoDisabled={
            !isScorer ||
            undoBusy ||
            (match?.status !== "live" && match?.status !== "completed")
          }
          undoNotice={undoNotice}
          onRedo={() => void handleRedo()}
          keyboardSuppressed={scoringKeyboardSuppressed || s.view !== "score"}
          sunlightMode={sunlightMode}
          wagonWheelPrompt={wagonWheelPrompt}
          shortcutsOpen={showShortcuts}
          onShortcutsOpenChange={setShowShortcuts}
        />
      )}
    </>
  );
}

/** Super over after a tie. */
function TieActions({ s }: { s: LoadedScreen }) {
  const {
    match,
    isScorer,
    handleStartSuperOver,
    isProcessing,
    confirmSuperOver,
    setConfirmSuperOver,
  } = s;
  const tied =
    match.result_type === "tie" ||
    Boolean(match.result_description?.toLowerCase().includes("tie"));
  return (
    <>
      {/* A tied Test stays tied: no super over in a two-innings match. */}
      {match.status === "completed" && tied && isScorer && !isTwoInningsMatch(match) && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-center">
          <h4 className="text-base font-semibold text-warning">Match tied</h4>
          <p className="mt-1 text-xs text-muted-foreground">
            Scores are level. If the competition settles ties with a super
            over, start one here.
          </p>
          <Button
            className="mt-3 min-h-11 gap-2"
            onClick={() => setConfirmSuperOver(true)}
            disabled={isProcessing}
          >
            Start super over
          </Button>
          <ConfirmDialog
            open={confirmSuperOver}
            onOpenChange={setConfirmSuperOver}
            title="Start a super over?"
            description="The match goes live again for one over and two wickets a side. The super over's result replaces the tie."
            confirmLabel="Start super over"
            cancelLabel="Not now"
            busy={isProcessing}
            onConfirm={() => {
              setConfirmSuperOver(false);
              void handleStartSuperOver();
            }}
          />
        </div>
      )}
    </>
  );
}

/** The batting side's bench and batting order (wide screens). */
function BenchCard({ s }: { s: LoadedScreen }) {
  const { battingTeam, match, battingBench, isScorer, setShowAddPlayerDialog } =
    s;
  return (
    <>
      {/* Bench & Batting Order */}
      <Card className="rounded-xl border border-border bg-card shadow-sm">
        <CardContent className="space-y-3.5 p-4">
          <div className="flex items-center justify-between border-b border-border/50 pb-2">
            <h3 className="text-sm font-semibold">
              <span>{battingTeam?.name ?? "Batting team"} bench</span>
            </h3>
            <Badge variant="outline" size="sm">
              Inns {match.current_innings}
            </Badge>
          </div>

          {/* 2. Yet To Bat */}
          {battingBench.yetToBat.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Yet to bat ({battingBench.yetToBat.length})
              </p>
              <div className="flex flex-wrap gap-1">
                {battingBench.yetToBat.map((p) => (
                  <Badge
                    key={p.playerId}
                    variant="secondary"
                    size="sm"
                  >
                    {p.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* 3. Dismissed Batters */}
          {battingBench.dismissed.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Dismissed ({battingBench.dismissed.length})
              </p>
              <div className="space-y-1">
                {battingBench.dismissed.map((d) => (
                  <div
                    key={d.playerId}
                    className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-medium text-foreground">
                        {d.name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {d.dismissalType
                          ? d.dismissalType.replace("_", " ")
                          : "out"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="font-score text-xs font-bold tabular-nums">
                        {d.runs}
                      </span>
                      <span className="ml-1 text-xs text-muted-foreground">
                        ({d.balls})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isScorer && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 w-full"
              onClick={() => setShowAddPlayerDialog(true)}
            >
              <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Manage players
            </Button>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** This innings' bowling figures (wide screens). */
function BowlingAttackCard({ s }: { s: LoadedScreen }) {
  const { bowlingSpells, bowlingTeam } = s;
  return (
    <>
      {/* Bowling Attack Spell Table */}
      {bowlingSpells.length > 0 && (
        <Card className="rounded-xl border border-border bg-card shadow-sm">
          <CardContent className="space-y-2.5 p-3.5 sm:p-4">
            <div className="flex items-center justify-between border-b border-border/50 pb-2">
              <h3 className="text-sm font-semibold">
                <span>{bowlingTeam?.name ?? "Bowling"} attack</span>
              </h3>
              <span className="text-xs font-semibold text-muted-foreground">
                O · M · R · W · Econ
              </span>
            </div>
            <div className="space-y-1.5">
              {bowlingSpells.map((sp) => (
                <div
                  key={sp.playerId}
                  className={cn(
                    "flex items-center justify-between rounded-xl border p-2 text-xs transition-colors",
                    sp.isCurrent
                      ? "border-foreground/30 bg-muted font-medium"
                      : "border-border/40 bg-muted/30",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium text-foreground">
                      {sp.name}
                      {sp.isCurrent && (
                        <span className="ml-1 text-muted-foreground">*</span>
                      )}
                    </span>
                  </div>
                  <div className="shrink-0 space-x-1.5 text-right font-score text-xs font-semibold tabular-nums text-foreground">
                    <span>{sp.overs}ov</span>
                    <span className="text-muted-foreground">{sp.maidens}m</span>
                    <span>{sp.runs}r</span>
                    <span className="font-bold text-destructive">
                      {sp.wickets}w
                    </span>
                    <span className="text-xs text-muted-foreground">
                      ({sp.econ})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}

/** "Add to club" from Match tools (`MatchClubDialog`), mounted while open. */
function ScoringClubDialog({
  match,
  userId,
  isScorer,
  open,
  onOpenChange,
  onSaved,
}: {
  match: LoadedScreen["match"];
  userId: string | undefined;
  isScorer: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const { choosable, loading } = useMatchClubChoices(
    match,
    userId,
    isScorer,
    open,
  );
  if (!open) return null;
  return (
    <MatchClubDialog
      open={open}
      onOpenChange={onOpenChange}
      match={match}
      clubs={choosable}
      loading={loading}
      onSaved={onSaved}
    />
  );
}

/** Every dialog of the scoring screen. */
/**
 * Both sides with their squads, and the match's innings in order (named
 * "1st innings · Omkar 11"): for Fix a mistake and the Scorecard and Balls
 * views.
 */
function matchSidesOf(s: LoadedScreen): {
  sides: ScoringSide[];
  innings: FixInnings[];
} {
  const { battingTeam, bowlingTeam, battingTeamPlayers, bowlingTeamPlayers, match } = s;
  const sides = [
    battingTeam && {
      id: battingTeam.id,
      name: battingTeam.name,
      players: battingTeamPlayers,
    },
    bowlingTeam && {
      id: bowlingTeam.id,
      name: bowlingTeam.name,
      players: bowlingTeamPlayers,
    },
  ].filter((t): t is NonNullable<typeof t> => Boolean(t));
  const teamName = (id: string | null | undefined) =>
    sides.find((t) => t.id === id)?.name ?? "";
  const innings = [...(match.innings ?? [])]
    .sort((a, b) => a.innings_number - b.innings_number)
    .map((i) => ({
      id: i.id,
      number: i.innings_number,
      teamId: i.team_id,
      label: `${inningsName(match, i)} · ${teamName(i.team_id)}`,
    }));
  return { sides, innings };
}

/** Scorecard and Balls: the match while scoring, without leaving it. */
function MatchViews({ s }: { s: LoadedScreen }) {
  const {
    match,
    currentInnings,
    battingTeam,
    view,
    isScorer,
    isOffline,
    pendingCount,
    ballLogKey,
    fetchBallLog,
    setFixStart,
    setShowFixMistake,
  } = s;
  const { sides, innings } = matchSidesOf(s);
  const shown =
    currentInnings ??
    [...(match.innings ?? [])].sort((a, b) => b.innings_number - a.innings_number)[0];
  const side =
    shown?.team_id === match.team2_id ? match.team2 : match.team1;
  const scoreLine = (
    <ScoringScoreLine
      match={match}
      innings={shown}
      battingName={
        (shown?.team_id === battingTeam?.id ? battingTeam?.short_name : null) ||
        side?.short_name ||
        side?.name ||
        "Batting"
      }
    />
  );
  const fix = (start: FixStart) => {
    setFixStart(start);
    setShowFixMistake(true);
  };
  const page =
    "container mx-auto w-full max-w-3xl space-y-3 px-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-1.5 sm:px-4 sm:py-6";
  return (
    <>
      <TabsContent value="scorecard" className="mt-0">
        <div className={page}>
          {scoreLine}
          {view === "scorecard" && <ScoringScorecard match={match} sides={sides} />}
        </div>
      </TabsContent>
      <TabsContent value="balls" className="mt-0">
        <div className={page}>
          {scoreLine}
          <ScoringBalls
            active={view === "balls"}
            ballLogKey={ballLogKey}
            fetchBallLog={fetchBallLog}
            offline={isOffline}
            innings={innings}
            defaultInningsId={currentInnings?.id ?? innings.at(-1)?.id ?? null}
            sides={sides}
            unsaved={pendingCount}
            onBall={
              isScorer
                ? (inningsId, ballId) => fix({ inningsId, ballId, mode: "ball" })
                : undefined
            }
            onBowler={
              isScorer
                ? (inningsId, over) => fix({ inningsId, over, mode: "bowler" })
                : undefined
            }
          />
        </div>
      </TabsContent>
    </>
  );
}

function ScoringDialogs({ s }: { s: LoadedScreen }) {
  const {
    showPlayBreak,
    setShowPlayBreak,
    handlePlayBreak,
    confirmDraw,
    setConfirmDraw,
    handleDrawMatch,
    showTossDialog,
    setTossDialogDismissed,
    match,
    tossWinner,
    tossDecision,
    setSelectedTossWinner,
    setTossDecision,
    handleStartMatch,
    setShowSelectBatsmen,
    isProcessing,
    showSelectBatsmen,
    setBatsmenFocus,
    batsmenFocus,
    battingTeamPlayers,
    battingTeam,
    currentInnings,
    battingOnlyIds,
    bowlingOnlyIds,
    battingSide,
    fieldingSide,
    sharedSquadCount,
    currentBowlerId,
    strikerId,
    nonStrikerId,
    dismissedPlayerIds,
    handleConfirmBatsmen,
    setShowSelectBowler,
    createPickedPlayer,
    addPlayerDisabledReason,
    isScorer,
    setRetireTarget,
    handleEndInnings,
    showSelectBowler,
    bowlingTeamPlayers,
    bowlingTeam,
    lastOverBowlerId,
    rawDeliveries,
    handleReassignOverBowler,
    handleReplaceBatter,
    handleConfirmBowler,
    showAddPlayerDialog,
    setShowAddPlayerDialog,
    squadActiveIds,
    squadUsedIds,
    createSquadPlayer,
    refreshSquads,
    isOffline,
    showWicketDialog,
    setShowWicketDialog,
    dismissalType,
    setDismissalType,
    fielderId,
    setFielderId,
    dismissedPlayerId,
    setDismissedPlayerId,
    wicketExtraType,
    runsCompletedBeforeRunOut,
    setRunsCompletedBeforeRunOut,
    onWicketConfirm,
    isFreeHit,
    showEditBallDialog,
    setShowEditBallDialog,
    editingDelivery,
    showPotmDialog,
    setShowPotmDialog,
    matchId,
    showMatchSettingsDialog,
    setShowMatchSettingsDialog,
    syncFromDb,
    setShowAbandonMatchDialog,
    showPenaltyBonusDialog,
    setShowPenaltyBonusDialog,
    handleAwardPenaltyConfirm,
    showInviteDialog,
    setShowInviteDialog,
    canDeleteMatch,
    showDeleteMatchDialog,
    setShowDeleteMatchDialog,
    showAbandonMatchDialog,
    handleAbandonMatchConfirm,
    retireTarget,
    handleRetirePlayerConfirm,
    showReviseTargetDialog,
    setShowReviseTargetDialog,
    handleReviseTargetConfirm,
    wicketRunsKind,
    setWicketRunsKind,
    handleCorrectBall,
    showFixMistake,
    setShowFixMistake,
    fixStart,
    setFixStart,
    editingBattingTeamId,
    setEditingBattingTeamId,
    editingLog,
    setEditingLog,
    handleSwapBatters,
    handleCorrectOverBowler,
    loadBallLog,
    pendingCount,
    showUnsaved,
    setShowUnsaved,
    unsavedItems,
    handleResendDeadLetters,
    handleDiscardDeadLetter,
    isProcessing: busy,
    confirmSkip,
    setConfirmSkip,
    refusedHead,
    refusedHeadText,
    handleSkipHeadAction,
    setEditingDelivery,
    user,
    showClubDialog,
    setShowClubDialog,
  } = s;
  const { sides: fixTeams, innings: fixInnings } = matchSidesOf(s);
  // Edit ball on a ball of the other side's innings: its sides swap.
  const editingInOtherInnings =
    editingBattingTeamId !== null &&
    Boolean(battingTeam) &&
    editingBattingTeamId !== battingTeam?.id;
  // The pickers cover the score and the keypad's Undo, and open by
  // themselves right after the ball that may be wrong: both come along.
  // `afterBall`: the picker is up because of the last ball.
  const pickerState = (afterBall: boolean, close: () => void) => {
    if (!currentInnings || !currentInnings.total_balls) return null;
    const bpo = match.balls_per_over ?? 6;
    return (
      <PickerMatchState
        score={`${currentInnings.total_runs ?? 0}/${currentInnings.total_wickets ?? 0}`}
        overs={oversFromBalls(currentInnings.total_balls, bpo)}
        chase={chaseLine(
          match,
          currentInnings,
          battingTeam?.short_name || battingTeam?.name || "Batting",
          bpo,
        )}
        lastBall={s.lastBalls.at(-1)}
        undoDisabled={s.undoBusy}
        onUndo={
          isScorer && afterBall
            ? () => {
                hapticUndo();
                close();
                void s.handleUndo();
              }
            : undefined
        }
      />
    );
  };
  return (
    <>
      <ScoringClubDialog
        match={match}
        userId={user?.id}
        isScorer={isScorer}
        open={showClubDialog}
        onOpenChange={setShowClubDialog}
        onSaved={() => void syncFromDb()}
      />
      <TossDialog
        open={showTossDialog}
        onOpenChange={(open) => setTossDialogDismissed(!open)}
        match={match}
        tossWinner={tossWinner}
        tossDecision={tossDecision ?? ""}
        sharedPlayers={sharedSquadCount}
        onTossWinnerChange={setSelectedTossWinner}
        onTossDecisionChange={(v) => setTossDecision(v as never)}
        onConfirm={async () => {
          if (!tossDecision) return;
          const res = await handleStartMatch(tossWinner, tossDecision);
          if (!res.error) {
            setTossDialogDismissed(true);
            setShowSelectBatsmen(true);
          }
        }}
        isProcessing={isProcessing}
      />

      <BatsmenDialog
        matchState={pickerState(
          // After a wicket (or a retirement): one end is empty.
          Boolean(strikerId) !== Boolean(nonStrikerId),
          () => setShowSelectBatsmen(false),
        )}
        open={showSelectBatsmen}
        onOpenChange={(open) => {
          setShowSelectBatsmen(open);
          if (!open) setBatsmenFocus(null);
        }}
        focusEnd={batsmenFocus}
        battingTeamPlayers={battingTeamPlayers}
        battingTeamName={battingTeam?.name}
        battingPerformances={currentInnings?.batting_performances}
        partnerships={currentInnings?.partnerships}
        bowlingTeamPlayerIds={bowlingOnlyIds}
        side={battingSide}
        currentBowlerId={currentBowlerId}
        strikerId={strikerId}
        nonStrikerId={nonStrikerId}
        dismissedPlayerIds={dismissedPlayerIds}
        onConfirm={async (pair) => {
          const res = await handleConfirmBatsmen(
            pair.strikerId,
            pair.nonStrikerId,
          );
          if (!res.error) {
            setShowSelectBatsmen(false);
            setBatsmenFocus(null);
            if (!currentBowlerId) setShowSelectBowler(true);
          }
        }}
        isProcessing={isProcessing}
        onCreatePlayer={createPickedPlayer("batting")}
        addPlayerDisabledReason={addPlayerDisabledReason}
        onReplace={
          isScorer && match.status === "live"
            ? async (fromId, toId) => {
                const res = await handleReplaceBatter({ fromId, toId });
                if (res.error) {
                  toast.error(res.error);
                } else {
                  setShowSelectBatsmen(false);
                  setBatsmenFocus(null);
                  if (!res.queued) {
                    const name = (id: string) =>
                      battingTeamPlayers.find((p) => p.user_id === id)?.user
                        ?.full_name ?? "the new batter";
                    toast.success(
                      `${name(fromId)}'s runs and balls now go to ${name(toId)}`,
                    );
                  }
                }
                return { error: res.error };
              }
            : undefined
        }
        onRetire={
          isScorer && match.status === "live"
            ? (playerId) => {
                setShowSelectBatsmen(false);
                setBatsmenFocus(null);
                setRetireTarget({
                  playerId,
                  playerName:
                    battingTeamPlayers.find((p) => p.user_id === playerId)?.user
                      ?.full_name ?? "Batter",
                });
              }
            : undefined
        }
        onEndInnings={
          isScorer
            ? () => {
                setShowSelectBatsmen(false);
                void handleEndInnings();
              }
            : undefined
        }
      />

      <BowlerDialog
        matchState={pickerState(s.isOverComplete, () =>
          setShowSelectBowler(false),
        )}
        open={showSelectBowler}
        onOpenChange={setShowSelectBowler}
        bowlingTeamPlayers={bowlingTeamPlayers}
        bowlingTeamName={bowlingTeam?.name}
        bowlingPerformances={currentInnings?.bowling_performances}
        oversPerInnings={match.overs_per_innings}
        currentBowlerId={currentBowlerId}
        lastOverBowlerId={lastOverBowlerId}
        strikerId={strikerId}
        nonStrikerId={nonStrikerId}
        battingTeamPlayerIds={battingOnlyIds}
        side={fieldingSide}
        overBowling={overBowlingOf(rawDeliveries, match.current_over ?? 0)}
        overNumber={(match.current_over ?? 0) + 1}
        onConfirm={async (bowlerId) => {
          const res = await handleConfirmBowler(bowlerId);
          if (!res.error) setShowSelectBowler(false);
        }}
        onReassign={async (bowlerId) => {
          const res = await handleReassignOverBowler(bowlerId);
          if (res.error) {
            toast.error(res.error);
            return;
          }
          if (!res.queued) {
            toast.success("Bowler changed for this over's deliveries");
          }
          setShowSelectBowler(false);
        }}
        isProcessing={isProcessing}
        onCreatePlayer={createPickedPlayer("bowling")}
        addPlayerDisabledReason={addPlayerDisabledReason}
      />

      <SquadManagerDialog
        open={showAddPlayerDialog}
        onOpenChange={setShowAddPlayerDialog}
        batting={
          battingTeam
            ? {
                id: battingTeam.id,
                name: battingTeam.name,
                players: battingTeamPlayers,
              }
            : null
        }
        bowling={
          bowlingTeam
            ? {
                id: bowlingTeam.id,
                name: bowlingTeam.name,
                players: bowlingTeamPlayers,
              }
            : null
        }
        activeIds={squadActiveIds}
        usedIds={squadUsedIds}
        dismissedIds={dismissedPlayerIds}
        onCreatePlayer={createSquadPlayer}
        onChanged={refreshSquads}
        isProcessing={isProcessing}
        isOffline={isOffline}
      />

      <WicketDialog
        open={showWicketDialog}
        onOpenChange={setShowWicketDialog}
        dismissalType={dismissalType}
        onDismissalTypeChange={setDismissalType}
        fielderId={fielderId}
        onFielderChange={setFielderId}
        bowlingTeamPlayers={bowlingTeamPlayers}
        bowlingTeamName={bowlingTeam?.name}
        bowlerId={currentBowlerId}
        side={fieldingSide}
        onCreateFielder={createPickedPlayer("bowling")}
        addPlayerDisabledReason={addPlayerDisabledReason}
        strikerId={strikerId}
        nonStrikerId={nonStrikerId}
        strikerName={
          battingTeamPlayers.find((p) => p.user_id === strikerId)?.user
            ?.full_name
        }
        nonStrikerName={
          battingTeamPlayers.find((p) => p.user_id === nonStrikerId)?.user
            ?.full_name
        }
        dismissedPlayerId={dismissedPlayerId}
        onDismissedPlayerChange={setDismissedPlayerId}
        extraType={wicketExtraType}
        runsCompleted={runsCompletedBeforeRunOut}
        onRunsCompletedChange={setRunsCompletedBeforeRunOut}
        runsKind={wicketRunsKind}
        onRunsKindChange={setWicketRunsKind}
        onConfirm={() => void onWicketConfirm()}
        isProcessing={isProcessing}
        isFreeHit={isFreeHit}
      />

      <EditBallDialog
        open={showEditBallDialog}
        onOpenChange={(next) => {
          setShowEditBallDialog(next);
          if (!next) {
            setEditingBattingTeamId(null);
            setEditingLog(null);
          }
        }}
        delivery={editingDelivery}
        battingTeamPlayers={
          editingInOtherInnings ? bowlingTeamPlayers : battingTeamPlayers
        }
        bowlingTeamPlayers={
          editingInOtherInnings ? battingTeamPlayers : bowlingTeamPlayers
        }
        onSave={handleCorrectBall}
        preview={{
          log: editingLog,
          load: editingLog ? undefined : loadBallLog,
          rules: match,
          teamId: editingBattingTeamId ?? battingTeam?.id ?? null,
          finished: match.status === "completed",
          nameOf: (id) =>
            fixTeams
              .flatMap((t) => t.players)
              .find((p) => p.user_id === id)?.user?.full_name ??
            "Unknown player",
        }}
        onWrongBatterOut={
          isScorer && editingDelivery
            ? () => {
                const ball = editingDelivery as DeliveryToEdit & {
                  innings_id?: string | null;
                };
                const inningsId = ball.innings_id ?? currentInnings?.id;
                if (!inningsId) return;
                setShowEditBallDialog(false);
                setEditingBattingTeamId(null);
                setFixStart({
                  inningsId,
                  ballId: ball.id,
                  mode: "wrong_batter_out",
                });
                setShowFixMistake(true);
              }
            : undefined
        }
        onEndsWrongFrom={
          isScorer && editingDelivery
            ? (nextBallId) => {
                const ball = editingDelivery as DeliveryToEdit & {
                  innings_id?: string | null;
                };
                const inningsId = ball.innings_id ?? currentInnings?.id;
                if (!inningsId) return;
                setEditingBattingTeamId(null);
                setFixStart({ inningsId, ballId: nextBallId, mode: "ends" });
                setShowFixMistake(true);
              }
            : undefined
        }
        isProcessing={isProcessing}
      />

      <FixMistakeDialog
        open={showFixMistake}
        onOpenChange={(next) => {
          setShowFixMistake(next);
          if (!next) setFixStart(null);
        }}
        innings={fixInnings}
        defaultInningsId={currentInnings?.id ?? fixInnings.at(-1)?.id ?? null}
        teams={fixTeams}
        rules={match}
        loadBalls={loadBallLog}
        start={fixStart}
        offline={isOffline}
        unsaved={pendingCount}
        onEditBall={(ball, battingTeamId, log) => {
          setShowFixMistake(false);
          setFixStart(null);
          setEditingBattingTeamId(battingTeamId);
          setEditingLog(log);
          setEditingDelivery(ball);
          setShowEditBallDialog(true);
        }}
        onSwapBatters={async (payload) => {
          const res = await handleSwapBatters(payload);
          return { error: res.error };
        }}
        onCorrectOverBowler={async (payload) => {
          const res = await handleCorrectOverBowler(payload);
          return { error: res.error };
        }}
      />

      <UnsavedActionsDialog
        open={showUnsaved}
        onOpenChange={setShowUnsaved}
        items={unsavedItems}
        busy={busy}
        offline={isOffline}
        onResend={() => {
          setShowUnsaved(false);
          void handleResendDeadLetters();
        }}
        onDiscard={(id) => {
          handleDiscardDeadLetter(id);
          if (!id) setShowUnsaved(false);
        }}
      />

      <ConfirmDialog
        open={confirmSkip && Boolean(refusedHead)}
        onOpenChange={setConfirmSkip}
        title="Discard this action?"
        description={`The server refused “${refusedHeadText ?? "this action"}”${
          refusedHead?.lastError ? ` (${refusedHead.lastError})` : ""
        }. Discarding it lets the changes after it be sent. It is kept under “not saved” until you discard it there too.`}
        confirmLabel="Discard and go on"
        cancelLabel="Keep it"
        destructive
        busy={busy}
        onConfirm={() => {
          setConfirmSkip(false);
          void handleSkipHeadAction();
        }}
      />

      <PotmDialog
        open={showPotmDialog}
        onOpenChange={setShowPotmDialog}
        matchId={matchId}
        currentPotmId={match?.player_of_the_match_id}
        // Named as the Scorecard view has it: a catch credits its fielder
        // by name, as the match page's ranking does.
        match={scorecardMatchOf(match, fixTeams)}
        players={[
          ...(battingTeamPlayers || []).map((p) => ({
            id: p.user_id,
            name: p.user?.full_name ?? "Player",
            avatarUrl: p.user?.avatar_url,
            teamName: battingTeam?.name ?? "Team 1",
          })),
          ...(bowlingTeamPlayers || []).map((p) => ({
            id: p.user_id,
            name: p.user?.full_name ?? "Player",
            avatarUrl: p.user?.avatar_url,
            teamName: bowlingTeam?.name ?? "Team 2",
          })),
        ]}
      />

      <MatchSettingsDialog
        open={showMatchSettingsDialog}
        onOpenChange={setShowMatchSettingsDialog}
        match={match}
        onSave={async (settings) => {
          const res = await callServer(() =>
            updateMatchSettings(match.id, settings),
          );
          if (res.error) {
            toast.error(res.error);
          } else {
            toast.success("Match settings updated");
            setShowMatchSettingsDialog(false);
            await syncFromDb();
          }
        }}
        onOpenAbandon={() => {
          setShowMatchSettingsDialog(false);
          setShowAbandonMatchDialog(true);
        }}
        isProcessing={isProcessing}
      />

      <PenaltyBonusDialog
        open={showPenaltyBonusDialog}
        onOpenChange={setShowPenaltyBonusDialog}
        battingTeam={battingTeam}
        bowlingTeam={bowlingTeam}
        onConfirm={handleAwardPenaltyConfirm}
        isProcessing={isProcessing}
      />

      {showInviteDialog && (
        <InviteDialog
          open={showInviteDialog}
          onOpenChange={setShowInviteDialog}
        />
      )}
      {canDeleteMatch && (
        <DeleteMatchDialog
          open={showDeleteMatchDialog}
          onOpenChange={setShowDeleteMatchDialog}
          match={match}
        />
      )}
      <AbandonMatchDialog
        open={showAbandonMatchDialog}
        onOpenChange={setShowAbandonMatchDialog}
        team1={match.team1}
        team2={match.team2}
        onConfirm={handleAbandonMatchConfirm}
        isProcessing={isProcessing}
      />
      {isTwoInningsMatch(match) && (
        <>
          <PlayBreakDialog
            open={showPlayBreak}
            onOpenChange={setShowPlayBreak}
            playBreak={match.play_break}
            day={match.current_day ?? 1}
            days={daysOf(match)}
            onChoose={(action) => void handlePlayBreak(action)}
            isProcessing={isProcessing}
          />
          <ConfirmDialog
            open={confirmDraw}
            onOpenChange={setConfirmDraw}
            title="Draw the match?"
            description="Time is up and neither side has won. The innings in play closes where it stands, its figures count, and the match ends as a draw."
            confirmLabel="Draw the match"
            cancelLabel="Keep scoring"
            busy={isProcessing}
            onConfirm={() => {
              setConfirmDraw(false);
              void handleDrawMatch();
            }}
          />
        </>
      )}

      <RetirePlayerDialog
        open={Boolean(retireTarget)}
        onOpenChange={(open) => {
          if (!open) setRetireTarget(null);
        }}
        playerId={retireTarget?.playerId ?? ""}
        playerName={retireTarget?.playerName ?? ""}
        onConfirm={handleRetirePlayerConfirm}
        isProcessing={isProcessing}
      />

      <ReviseTargetDialog
        open={showReviseTargetDialog}
        onOpenChange={setShowReviseTargetDialog}
        currentTarget={currentInnings?.target_runs}
        currentOvers={inningsOvers(match, match.current_innings ?? 1)}
        maxOvers={match.overs_per_innings}
        onConfirm={handleReviseTargetConfirm}
        isProcessing={isProcessing}
      />
    </>
  );
}

export default function ScoringPage() {
  const s = useScoringScreen();
  const { authLoading, error, isAuthorized, loading, match, sunlightMode } = s;

  if (loading || authLoading || isAuthorized === null) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-8">
        <Card>
          <CardContent className="p-6 text-center">
            <AlertCircle className="mx-auto mb-2 h-8 w-8 text-destructive" />
            <p>{error ?? "Match not found"}</p>
            <Button asChild className="mt-4">
              <Link href="/matches">Back to matches</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const screen: LoadedScreen = { ...s, match };

  return (
    <Tabs
      // Swiping never switches: the keypad is tapped all match.
      swipeable={false}
      value={s.view}
      onValueChange={(v) => s.setView(scoringViewFrom(v))}
      data-sunlight={sunlightMode ? "true" : "false"}
      className={cn(
        // Exactly the visible height (browser bars included): the top bar
        // stays and the view scrolls under it; on phones the keypad takes
        // what is left, so Wicket / Undo stay on screen.
        "flex h-dvh w-full max-w-full flex-col overflow-x-hidden bg-background",
        sunlightMode && "sunlight-mode",
      )}
    >
      <a
        href="#main-scoring-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:shadow-lg focus:ring-2 focus:ring-ring"
      >
        Skip to scoring console
      </a>

      <ScoringBar s={screen} />

      {/* Positioned, like the views below: drawn over the wash that fades
          out under the top bar. */}
      <div className="relative shrink-0">
        <SyncBanner s={screen} />
      </div>

      {/* Positioned, so the views draw over the wash under the top bar. */}
      <main
        id="main-scoring-content"
        tabIndex={-1}
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto focus:outline-none"
      >
        {/* Kept mounted on the other views, so the keypad comes back as it
            was (an armed extra stays armed); hidden, and its keys off. */}
        <TabsContent
          value="score"
          forceMount
          className="mt-0 flex-1 data-[state=inactive]:!hidden max-sm:flex max-sm:flex-col"
        >
          {/* Phones: fills the height left under the top bar; it scrolls
              only when a banner (choose the bowler, the innings is over)
              needs the room, never between balls. */}
          <div className="container mx-auto grid w-full min-w-0 max-w-6xl content-start gap-2 px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1 max-sm:flex max-sm:flex-1 max-sm:flex-col sm:gap-6 sm:px-4 sm:py-6 lg:grid-cols-3">
            <div className="flex w-full min-w-0 flex-col gap-1 max-sm:flex-1 sm:gap-4 lg:col-span-2">
              {match.status !== "live" && (
                <div className="flex flex-wrap items-center justify-end gap-1.5 empty:hidden">
                  <ScoringStatus s={screen} />
                </div>
              )}

              <MatchNotices s={screen} />

              <Scoreboard s={screen} />

              <ConsoleBanners s={screen} />

              <Console s={screen} />

              <TieActions s={screen} />
            </div>

            <div className="hidden space-y-4 lg:block">
              <BenchCard s={screen} />

              <BowlingAttackCard s={screen} />
            </div>
          </div>
        </TabsContent>

        <MatchViews s={screen} />
      </main>

      <PlayerSearchContext.Provider value={s.findPlayers}>
        <PlayerDescribeContext.Provider value={s.describePlayer}>
          <MyPlayersContext.Provider value={s.myPlayers}>
            <ScoringDialogs s={screen} />
          </MyPlayersContext.Provider>
        </PlayerDescribeContext.Provider>
      </PlayerSearchContext.Provider>
    </Tabs>
  );
}

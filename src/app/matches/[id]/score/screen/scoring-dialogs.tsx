"use client";

import type { DeliveryToEdit } from "../components/EditBallDialog";
import { scorecardMatchOf } from "../scoring-views";
import { ConfirmDialog } from "~/components/ui/confirm-dialog";
import { overBowlingOf } from "~/lib/firebase/scoring/ball-docs";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { daysOf, isTwoInningsMatch } from "~/lib/multi-innings";
import { useMatchClubChoices } from "~/lib/hooks/useMatchQueries";
import { MatchClubDialog } from "~/components/matches/match-club-dialog";
import { updateMatchSettings } from "../../../mutations";
import { toast } from "sonner";
import { chaseLine, inningsOvers, oversFromBalls } from "~/lib/cricket";
import { PickerMatchState } from "../components/PickerMatchState";
import { hapticUndo } from "~/lib/haptics";
import {
  TossDialog,
  BatsmenDialog,
  BowlerDialog,
  WicketDialog,
  EditBallDialog,
  SquadManagerDialog,
  PotmDialog,
  MatchSettingsDialog,
  PenaltyBonusDialog,
  PlayBreakDialog,
  AbandonMatchDialog,
  DeleteMatchDialog,
  RetirePlayerDialog,
  ReviseTargetDialog,
  InviteDialog,
  FixMistakeDialog,
  UnsavedActionsDialog,
} from "./dialogs";
import { callServer } from "./call-server";
import type { LoadedScreen } from "./use-scoring-screen";
import { matchSidesOf } from "./match-sides";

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

export function ScoringDialogs({ s }: { s: LoadedScreen }) {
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
    battingSquad,
    bowlingSquad,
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
    isScorer,
    setRetireTarget,
    handleEndInnings,
    showSelectBowler,
    bowlingTeamPlayers,
    bowlingTeam,
    lastOverBowlerIds,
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
          !s.battersIn && Boolean(strikerId ?? nonStrikerId),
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
        batsAlone={s.batsAlone}
        lastBatsOn={
          isSuperOverInnings(match, match.current_innings ?? 1)
            ? undefined
            : Boolean(match.last_man_stands)
        }
        dismissedPlayerIds={dismissedPlayerIds}
        onConfirm={async (pair) => {
          const res = pair.nonStrikerId
            ? await handleConfirmBatsmen(pair.strikerId, pair.nonStrikerId)
            : await s.handleBatsAlone(pair.strikerId);
          if (!res.error) {
            setShowSelectBatsmen(false);
            setBatsmenFocus(null);
            if (!currentBowlerId && !res.bowlerId) setShowSelectBowler(true);
          }
        }}
        isProcessing={isProcessing}
        onCreatePlayer={createPickedPlayer("batting")}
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
        lastOverBowlerIds={lastOverBowlerIds}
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
      />

      <SquadManagerDialog
        open={showAddPlayerDialog}
        onOpenChange={setShowAddPlayerDialog}
        batting={
          battingTeam
            ? {
                id: battingTeam.id,
                name: battingTeam.name,
                players: battingSquad,
              }
            : null
        }
        bowling={
          bowlingTeam
            ? {
                id: bowlingTeam.id,
                name: bowlingTeam.name,
                players: bowlingSquad,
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
        alone={s.batsAlone}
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

"use client";

import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { ScoringPanel } from "~/components/matches/scoring-panel";
import { ConfirmDialog } from "~/components/ui/confirm-dialog";
import { freeHitsOn } from "~/lib/free-hit";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import {
  followOnOf,
  isTwoInningsMatch,
  playBreakName,
  standingLine,
} from "~/lib/multi-innings";
import { offersSuperOver } from "../after-match";
import { ballBehind } from "../fix-mistake";
import { inningsOverNotice } from "../innings-notice";
import { TAKING_BACK } from "../saving/undo-notice";
import { cn } from "~/lib/utils";
import { Lock, Clock } from "lucide-react";
import { toast } from "sonner";
import { deliveryKind, deliveryLabel, oversFromBalls } from "~/lib/cricket";
import type { LoadedScreen } from "./use-scoring-screen";

/** Innings complete, new over and new batter prompts. */
export function ConsoleBanners({ s }: { s: LoadedScreen }) {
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
                onClick={() => {
                  // The note that asked for this lies over the window's title on a phone.
                  for (const note of toast.getToasts()) {
                    if ("type" in note && note.type === "info") toast.dismiss(note.id);
                  }
                  startNextInnings();
                }}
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 p-3 text-link dark:bg-primary/20 sm:p-4">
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
export function Console({ s }: { s: LoadedScreen }) {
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
    takingBack,
    isInningsComplete,
    isChase,
    setShowFixMistake,
  } = s;
  // Waiting for the server's answer (an undo, a ball that ends the innings,
  // a correction): say why the keypad does not respond.
  const waitingNote = takingBack
    ? TAKING_BACK
    : awaitingServer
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
          <Card className="rounded-xl border border-border bg-card">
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
                                  <span className="capitalize text-link">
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
            const d = ballBehind(lastBalls, rawDeliveries, idx);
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
export function TieActions({ s }: { s: LoadedScreen }) {
  const {
    match,
    isScorer,
    handleStartSuperOver,
    isProcessing,
    confirmSuperOver,
    setConfirmSuperOver,
  } = s;
  return (
    <>
      {offersSuperOver(match) && isScorer && (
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

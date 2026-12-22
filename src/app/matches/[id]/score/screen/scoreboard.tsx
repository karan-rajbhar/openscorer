"use client";

import { LiveMatchHUD } from "~/components/matches/live-match-hud";
import { toast } from "sonner";
import type { LoadedScreen } from "./use-scoring-screen";
import { ScoringStatus } from "./status";

/** The live scoreboard (batters, bowler, this over). */
export function Scoreboard({ s }: { s: LoadedScreen }) {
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

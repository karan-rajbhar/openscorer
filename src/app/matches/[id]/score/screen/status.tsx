"use client";

import { OtherScorerNotice } from "../components/OtherScorerNotice";
import { Chip, chipVariants } from "~/components/ds/chip";
import { useTakingLong } from "~/lib/hooks/useTakingLong";
import { cn } from "~/lib/utils";
import { Check, Loader2, AlertCircle, Sun, WifiOff } from "lucide-react";
import type { LoadedScreen } from "./use-scoring-screen";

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
export function ScoringStatus({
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

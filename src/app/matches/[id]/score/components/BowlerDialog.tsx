"use client";

import { useMemo, useRef, useState } from "react";
import { ChoiceGroup } from "~/components/ds/field";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import type { BowlingPerformance, TeamPlayer } from "~/lib/match-types";
import { useDropMissing } from "~/lib/hooks/useDropMissing";
import { cn } from "~/lib/utils";
import {
  focusPickerRow,
  PICKER_TASK,
  PINNED_ACTION,
  PlayerPicker,
  type PickerAddPlayer,
} from "./PlayerPicker";
import { buildBowlerRows, type SideRules } from "./player-rows";
import { RoleBand } from "./RoleBand";

/** Why a bowler changes once the over has balls in it. */
type ChangeReason = "wrong_bowler" | "cannot_finish";

interface BowlerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bowlingTeamPlayers: TeamPlayer[];
  bowlingTeamName?: string;
  /** This innings' bowling figures. */
  bowlingPerformances?: BowlingPerformance[];
  oversPerInnings?: number | null;
  currentBowlerId: string | null;
  lastOverBowlerId?: string | null;
  strikerId?: string | null;
  nonStrikerId?: string | null;
  battingTeamPlayerIds?: Set<string>;
  /**
   * Who the log has bowling this over (`overBowlingOf`), null before its
   * first delivery. Set, the scorer first says what happened: the two ways
   * of changing a bowler now do different things to those balls.
   */
  overBowling?: { bowlerId: string; balls: number } | null;
  /** The over being bowled (1-based), for the title. */
  overNumber?: number;
  /**
   * Receives the bowler to confirm. Nothing on the screen changes before:
   * the pick stays in the dialog until Confirm.
   */
  onConfirm: (bowlerId: string) => void;
  /** A wrong pick: the `overBowling` bowler's balls go to `bowlerId`. */
  onReassign?: (bowlerId: string) => void;
  isProcessing: boolean;
  /** Adds a player to the bowling side; resolves to their id. */
  onCreatePlayer?: PickerAddPlayer["onAdd"];
  /** Set while adding is impossible (e.g. offline). */
  addPlayerDisabledReason?: string | null;
  /**
   * Who may play for this side today: a player who played for the other
   * side is listed disabled with the reason; one in both squads is noted.
   */
  side?: SideRules;
  /** The score and Undo, over the list (`PickerMatchState`). */
  matchState?: React.ReactNode;
}

export function BowlerDialog({
  open,
  onOpenChange,
  bowlingTeamPlayers,
  bowlingTeamName,
  bowlingPerformances,
  oversPerInnings,
  currentBowlerId,
  lastOverBowlerId,
  strikerId,
  nonStrikerId,
  battingTeamPlayerIds,
  overBowling = null,
  overNumber,
  onConfirm,
  onReassign,
  isProcessing,
  onCreatePlayer,
  addPlayerDisabledReason,
  side,
  matchState,
}: BowlerDialogProps) {
  const { rows } = useMemo(
    () =>
      buildBowlerRows({
        side,
        players: bowlingTeamPlayers,
        performances: bowlingPerformances,
        excludeIds: battingTeamPlayerIds,
        batterIds: [strikerId, nonStrikerId],
        currentBowlerId,
        lastOverBowlerId,
        oversPerInnings,
      }),
    [
      bowlingTeamPlayers,
      bowlingPerformances,
      battingTeamPlayerIds,
      strikerId,
      nonStrikerId,
      currentBowlerId,
      lastOverBowlerId,
      oversPerInnings,
      side,
    ],
  );

  const contentRef = useRef<HTMLDivElement>(null);

  // The scorer's pick, starting from the current bowler (or nobody: a
  // wrong default would put the wrong bowler on). Mid-over nobody: the
  // change is away from the bowler on.
  const [draftBowlerId, setDraftBowlerId] = useState<string | null>(
    overBowling ? null : currentBowlerId,
  );
  const [reason, setReason] = useState<ChangeReason | null>(null);
  const [seen, setSeen] = useState("");
  const key = `${open}:${currentBowlerId}:${overBowling?.bowlerId}`;
  if (key !== seen) {
    setSeen(key);
    if (open) {
      setDraftBowlerId(overBowling ? null : currentBowlerId);
      setReason(null);
    }
  }

  useDropMissing(
    bowlingTeamPlayers.map((p) => p.user_id),
    draftBowlerId,
    // (The bowler on stays the bowler, in the squad or not.)
    (id) => {
      if (id !== currentBowlerId) setDraftBowlerId(null);
    },
  );

  const nameOf = (id: string | null | undefined) =>
    rows.find((r) => r.id === id)?.name ?? "The bowler";

  const blockedReason = (id: string | null): string | null => {
    if (!id) return null;
    if (lastOverBowlerId && id === lastOverBowlerId)
      return "This bowler bowled the last over. Choose someone else.";
    if (
      id === strikerId ||
      id === nonStrikerId ||
      battingTeamPlayerIds?.has(id)
    )
      return "This player is currently batting for the opposing team and cannot bowl.";
    return null;
  };
  const selectedBlocked = blockedReason(draftBowlerId);
  const canConfirm =
    Boolean(draftBowlerId) &&
    (!overBowling || Boolean(reason)) &&
    !selectedBlocked &&
    !isProcessing;

  const confirm = (id: string | null = draftBowlerId) => {
    if (!id || blockedReason(id) || isProcessing) return;
    if (overBowling && !reason) return;
    if (reason === "wrong_bowler") onReassign?.(id);
    else onConfirm(id);
  };

  // The over's bowler is the one being corrected, or the one leaving.
  const pickable = overBowling
    ? rows.filter((r) => r.id !== overBowling.bowlerId)
    : rows;
  // Typed all the same, they show with why, and a new player of their name
  // is asked about.
  const leftOut = rows
    .filter((r) => !pickable.includes(r))
    .map((r) => ({
      id: r.id,
      name: r.name,
      username: r.username ?? null,
      unavailable: "Bowling this over",
    }));
  const overBowlerName = nameOf(overBowling?.bowlerId);
  const ballsBowled = `${overBowling?.balls} ball${overBowling?.balls === 1 ? "" : "s"}`;
  // The task, in the title; the action, on the button.
  const confirmLabel = !overBowling
    ? draftBowlerId
      ? `Confirm: ${nameOf(draftBowlerId)} to bowl`
      : "Confirm bowler"
    : !reason
      ? "Choose what happened"
      : reason === "wrong_bowler"
        ? draftBowlerId
          ? `Give ${ballsBowled} to ${nameOf(draftBowlerId)}`
          : "Choose who bowled"
        : draftBowlerId
          ? `${nameOf(draftBowlerId)} finishes the over`
          : "Choose who finishes the over";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={contentRef}
        className="sm:max-w-md"
        onOpenAutoFocus={(e) => focusPickerRow(e, contentRef.current)}
      >
        <DialogHeader className="space-y-2">
          <RoleBand role="bowling" teamName={bowlingTeamName} />
          <DialogTitle className="text-balance">
            {overBowling
              ? `Change the bowler of over ${overNumber ?? ""}`.trim()
              : overNumber
                ? `Choose the bowler for over ${overNumber}`
                : "Choose the bowler"}
          </DialogTitle>
          <DialogDescription>
            {overBowling
              ? `${overBowlerName} has bowled ${ballsBowled} in this over.`
              : // The key to the figures, once there are figures to read.
                rows.some((r) => r.detail)
                ? "Tap who bowls next. Figures are overs-maidens-runs-wickets."
                : "Tap who bowls this over."}
          </DialogDescription>
        </DialogHeader>
        {matchState}
        <div className={cn("space-y-3", PICKER_TASK)}>
          {overBowling && (
            <ChoiceGroup
              legend="What happened?"
              name="bowler-change-reason"
              layout="cards"
              value={reason}
              onChange={setReason}
              options={[
                {
                  value: "wrong_bowler",
                  label: "Wrong bowler",
                  description: `${overBowlerName} did not bowl. Their ${ballsBowled} go to the right bowler.`,
                },
                {
                  value: "cannot_finish",
                  label: "Can't finish the over",
                  description: `Injured or suspended. ${overBowlerName} keeps ${ballsBowled} and another bowler bowls the rest.`,
                },
              ]}
            />
          )}

          {/* Mid-over the list waits for the answer, so it cannot be skipped */}
          {(!overBowling || reason) && (
            <PlayerPicker
              label={
                reason === "wrong_bowler"
                  ? "Who bowled"
                  : reason === "cannot_finish"
                    ? "Who finishes the over"
                    : "Choose bowler"
              }
              rows={pickable}
              alsoNamed={leftOut}
              selectedId={draftBowlerId}
              onSelect={setDraftBowlerId}
              onSubmit={(id) => confirm(id)}
              addPlayer={
                onCreatePlayer
                  ? {
                      teamName: bowlingTeamName ?? "the bowling side",
                      onAdd: onCreatePlayer,
                      disabledReason: addPlayerDisabledReason,
                    }
                  : undefined
              }
              noun="bowler"
            />
          )}

          {selectedBlocked && (
            <p className="text-xs text-destructive">{selectedBlocked}</p>
          )}

          {/* Pinned on phones: reachable however long the squad is */}
          <div className={PINNED_ACTION}>
            <Button
              className="h-11 w-full text-sm font-semibold"
              onClick={() => confirm()}
              disabled={!canConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

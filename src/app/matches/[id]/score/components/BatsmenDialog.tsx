"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useDropMissing } from "~/lib/hooks/useDropMissing";
import { cn } from "~/lib/utils";
import type {
  BattingPerformance,
  InningsPartnership,
  TeamPlayer,
} from "~/lib/match-types";
import {
  PICKER_TASK,
  PINNED_ACTION,
  PlayerPicker,
  type PickerAddPlayer,
} from "./PlayerPicker";
import { buildBatterRows, type SideRules } from "./player-rows";
import { RoleBand } from "./RoleBand";

type Slot = "striker" | "nonStriker";

interface BatsmenDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  battingTeamPlayers: TeamPlayer[];
  battingTeamName?: string;
  /** This innings' batting figures (runs/balls, out, retired). */
  battingPerformances?: BattingPerformance[];
  /**
   * This innings' stands: a batter in one has shared a logged ball (a wide
   * received, or at the other end), so has batted though their figures
   * may be 0 (0).
   */
  partnerships?: InningsPartnership[];
  bowlingTeamPlayerIds?: Set<string>;
  currentBowlerId?: string | null;
  /**
   * The end to change when both are filled (the scoreboard's Change on one
   * batter); the other batter stays.
   */
  focusEnd?: Slot | null;
  /** The batters at the crease now (null: that end is empty). */
  strikerId: string | null;
  nonStrikerId: string | null;
  dismissedPlayerIds?: Set<string>;
  /**
   * Receives the pair to confirm. Nothing on the screen changes before:
   * picks stay in the dialog until Confirm.
   */
  onConfirm: (pair: { strikerId: string; nonStrikerId: string }) => void;
  isProcessing: boolean;
  /** Adds a player to the batting side; resolves to their id. */
  onCreatePlayer?: PickerAddPlayer["onAdd"];
  /** Set while adding is impossible (e.g. offline). */
  addPlayerDisabledReason?: string | null;
  /**
   * Ends the innings: offered when a wicket leaves nobody to come in (a
   * short squad all out), next to adding a player.
   */
  onEndInnings?: () => void;
  /**
   * Retires a batter at the crease (opens the retire dialog): offered for
   * one who has batted, whom Change cannot take off.
   */
  onRetire?: (playerId: string) => void;
  /**
   * Corrects a wrong pick after balls: everything `fromId` has in this
   * innings (runs, balls, their place) goes to `toId`. Resolves with the
   * server's error, if any.
   */
  onReplace?: (
    fromId: string,
    toId: string,
  ) => Promise<{ error: string | null }>;
  /**
   * Who may play for this side today: a player who played for the other
   * side is listed disabled with the reason; one in both squads is noted.
   */
  side?: SideRules;
  /** The score and Undo, over the list (`PickerMatchState`). */
  matchState?: React.ReactNode;
}

/**
 * Whether the ball log names a batter: a ball faced, a run, a retirement,
 * or a stand (`inStand`: a ball shared at the other end, or only wides
 * received). Change is for a wrong pick before that: taking such a batter
 * off without a record would leave them "not out" off the crease, and the
 * engine refuses it (`batter_has_batted`, the same rule as `hasBattedIn`).
 * They retire instead, or are replaced (as PlayHQ allows a change only
 * before the batter's first ball).
 */
function hasBatted(
  perf: BattingPerformance | undefined,
  inStand: boolean,
): boolean {
  return (
    inStand ||
    Boolean(
      perf &&
        ((perf.balls_faced ?? 0) > 0 ||
          (perf.runs_scored ?? 0) > 0 ||
          perf.dismissal_type),
    )
  );
}

/**
 * Who bats. Three cases:
 * - start of an innings (both ends empty): striker, then non-striker;
 * - after a wicket (one end empty): only the new batter is chosen (the
 *   next in is suggested); the not-out batter stays, and "Swap ends" sets
 *   who faces the next ball;
 * - both at the crease (a batter's Change): either end can be changed, as
 *   long as the batter leaving has not batted yet (otherwise: retire).
 */
export function BatsmenDialog({
  open,
  onOpenChange,
  battingTeamPlayers,
  battingTeamName,
  battingPerformances,
  partnerships,
  bowlingTeamPlayerIds,
  currentBowlerId,
  strikerId,
  nonStrikerId,
  focusEnd = null,
  dismissedPlayerIds,
  onConfirm,
  isProcessing,
  onCreatePlayer,
  addPlayerDisabledReason,
  onEndInnings,
  onRetire,
  onReplace,
  side,
  matchState,
}: BatsmenDialogProps) {
  /** The not-out batter after a wicket (their end is not to be replaced). */
  const survivor =
    Boolean(strikerId) !== Boolean(nonStrikerId)
      ? (strikerId ?? nonStrikerId)
      : null;

  const [draft, setDraft] = useState<{
    striker: string | null;
    nonStriker: string | null;
  }>({ striker: strikerId, nonStriker: nonStrikerId });
  const firstEmpty = (d: typeof draft): Slot =>
    !d.striker ? "striker" : !d.nonStriker ? "nonStriker" : "striker";
  const [activeSlot, setActiveSlot] = useState<Slot>(firstEmpty(draft));
  /** Correcting a wrong pick: who was really batting (null: not chosen). */
  const [correcting, setCorrecting] = useState(false);
  const [rightId, setRightId] = useState<string | null>(null);
  const { rows } = useMemo(
    () =>
      buildBatterRows({
        side,
        players: battingTeamPlayers,
        performances: battingPerformances,
        dismissedIds: dismissedPlayerIds,
        excludeIds: bowlingTeamPlayerIds,
        bowlerId: currentBowlerId,
        strikerId,
        nonStrikerId,
      }),
    [
      battingTeamPlayers,
      battingPerformances,
      dismissedPlayerIds,
      bowlingTeamPlayerIds,
      side,
      currentBowlerId,
      strikerId,
      nonStrikerId,
    ],
  );

  // Start from the crease each time the dialog opens (or the crease
  // changes meanwhile, e.g. a co-scorer's change). Nobody is picked for
  // the scorer: a wrong default would be a wrong scorecard, so the empty
  // end stays empty until they tap a batter.
  const crease = `${open}:${strikerId}:${nonStrikerId}:${focusEnd}`;
  const [seen, setSeen] = useState("");
  if (crease !== seen) {
    setSeen(crease);
    if (open) {
      const fresh = { striker: strikerId, nonStriker: nonStrikerId };
      const empty = firstEmpty(fresh);
      setDraft(fresh);
      setActiveSlot(strikerId && nonStrikerId && focusEnd ? focusEnd : empty);
      setCorrecting(false);
      setRightId(null);
    }
  }

  // Whoever the server would not add after all is no pick either; those at
  // the crease stay, in the squad or not.
  const squadIds = battingTeamPlayers.map((p) => p.user_id);
  const vacate = (id: string) => {
    if (id === strikerId || id === nonStrikerId) return;
    setDraft((d) => ({
      striker: d.striker === id ? null : d.striker,
      nonStriker: d.nonStriker === id ? null : d.nonStriker,
    }));
    setActiveSlot(draft.striker === id ? "striker" : "nonStriker");
  };
  // (The striker last: with both gone, that end is asked for first.)
  useDropMissing(squadIds, draft.nonStriker, vacate);
  useDropMissing(squadIds, draft.striker, vacate);
  useDropMissing(squadIds, rightId, () => setRightId(null));

  const nameOf = (id: string | null) =>
    id ? (rows.find((r) => r.id === id)?.name ?? "Unknown") : null;
  const perfOf = (id: string | null) =>
    id ? battingPerformances?.find((p) => p.user_id === id) : undefined;
  const batted = (id: string | null) =>
    Boolean(id) &&
    hasBatted(
      perfOf(id),
      (partnerships ?? []).some(
        (p) => p.batsman1_id === id || p.batsman2_id === id,
      ),
    );

  const isOpponent = (id: string | null) =>
    Boolean(
      id &&
        ((currentBowlerId && id === currentBowlerId) ||
          bowlingTeamPlayerIds?.has(id)),
    );

  const slotOf = (id: string | null): Slot | null =>
    id === null
      ? null
      : draft.striker === id
        ? "striker"
        : draft.nonStriker === id
          ? "nonStriker"
          : null;

  /** The end being filled after a wicket: the one without the survivor. */
  const newBatterSlot: Slot | null = survivor
    ? slotOf(survivor) === "striker"
      ? "nonStriker"
      : "striker"
    : null;

  const select = (id: string) => {
    const slot = newBatterSlot ?? activeSlot;
    const key = slot === "striker" ? "striker" : "nonStriker";
    const otherKey = key === "striker" ? "nonStriker" : "striker";
    const current = draft[key];
    if (id === current) return;
    if (id === draft[otherKey]) {
      // Picking the batter at the other end swaps the two (not after a
      // wicket: the not-out batter is not the one being chosen).
      if (newBatterSlot) return;
      setDraft({ ...draft, [key]: id, [otherKey]: current });
      return;
    }
    const next = { ...draft, [key]: id };
    setDraft(next);
    if (!newBatterSlot && !next[otherKey]) setActiveSlot(otherKey);
  };

  const swapEnds = () => {
    setDraft({ striker: draft.nonStriker, nonStriker: draft.striker });
  };

  /** Batters at the crease now whom the draft would take off. */
  const leaving = [strikerId, nonStrikerId].filter(
    (id): id is string =>
      Boolean(id) && id !== draft.striker && id !== draft.nonStriker,
  );

  const canConfirm =
    Boolean(draft.striker && draft.nonStriker) &&
    draft.striker !== draft.nonStriker &&
    !isOpponent(draft.striker) &&
    !isOpponent(draft.nonStriker) &&
    !leaving.some(batted) &&
    !isProcessing;

  const confirm = () => {
    if (!canConfirm || !draft.striker || !draft.nonStriker) return;
    onConfirm({ strikerId: draft.striker, nonStrikerId: draft.nonStriker });
  };

  // Each end as a card: its name in a pill (the pill the list marks its
  // batter with), who is there, the one being filled outlined.
  const slotButton = (slot: Slot, label: string, id: string | null) => {
    const locked = Boolean(newBatterSlot) && slot !== newBatterSlot;
    const active = newBatterSlot ? slot === newBatterSlot : activeSlot === slot;
    const note = locked ? "Not out" : null;
    return (
      <button
        type="button"
        aria-pressed={active}
        disabled={locked}
        onClick={() => setActiveSlot(slot)}
        className={cn(
          "flex min-h-16 min-w-0 flex-col items-start justify-center gap-1 rounded-xl border-2 px-3 py-2 text-left transition-colors disabled:cursor-default",
          active
            ? "border-primary bg-card"
            : locked
              ? "border-transparent bg-muted/50"
              : "border-transparent bg-card shadow-soft hover:bg-muted",
        )}
      >
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs font-semibold",
            slot === "striker"
              ? "bg-primary text-primary-foreground"
              : "bg-primary-soft text-primary-soft-foreground",
          )}
        >
          {label}
        </span>
        <span
          className={cn(
            "w-full truncate text-sm",
            id ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {nameOf(id) ?? (active ? "Choosing…" : "Choose")}
        </span>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </button>
    );
  };

  const pickingFor = newBatterSlot ?? activeSlot;
  const changing = Boolean(strikerId && nonStrikerId && focusEnd);
  // Both in: the batter at the end being changed, when they have batted
  // (they retire instead of being replaced).
  const occupant =
    strikerId && nonStrikerId
      ? pickingFor === "striker"
        ? strikerId
        : nonStrikerId
      : null;
  const battedOccupant = occupant && batted(occupant) ? occupant : null;
  const fixing = Boolean(battedOccupant && correcting && onReplace);
  // Who can have been batting instead: not at the crease, not batted yet.
  const correctionRows = rows.filter(
    (r) => !r.disabledReason && !r.tag && !batted(r.id),
  );
  // Everyone else in the squad, with why they are not offered: a new name
  // that sounds like one of them ("Sandip Sir" for "Sandeep sir") is caught
  // and pointed at Fix a mistake rather than added as a second person.
  const notOffered = rows
    .filter((r) => !correctionRows.includes(r))
    .map((r) => ({
      id: r.id,
      name: r.name,
      username: r.username ?? null,
      unavailable:
        r.disabledReason ??
        (r.tag || batted(r.id) ? "Has batted in this innings" : null),
    }));
  const canReplace = fixing && Boolean(rightId) && !isProcessing;
  const replace = () => {
    if (!canReplace || !battedOccupant || !rightId || !onReplace) return;
    void onReplace(battedOccupant, rightId);
  };
  // The task, in the title; the action, on the button.
  const title = survivor
    ? "Choose the new batter"
    : !strikerId && !nonStrikerId
      ? "Choose the opening batters"
      : changing
        ? `Change ${nameOf(focusEnd === "striker" ? strikerId : nonStrikerId) ?? "batter"}`
        : "Batters at the crease";
  const openers = !strikerId && !nonStrikerId;
  const confirmLabel = fixing
    ? rightId
      ? `Replace with ${nameOf(rightId)}`
      : "Choose who was batting"
    : survivor
      ? newBatterSlot && draft[newBatterSlot]
        ? `Confirm: ${nameOf(draft[newBatterSlot])} comes in`
        : "Confirm new batter"
      : openers
        ? draft.striker && draft.nonStriker
          ? `Start with ${nameOf(draft.striker)} on strike and ${nameOf(draft.nonStriker)}`
          : "Choose both batters"
        : changing
          ? "Confirm change"
          : "Confirm batters";
  // The openers: what to tap next, and that the other end's pick stays.
  const openersHint =
    draft.striker && draft.nonStriker
      ? "Both ends are chosen. Tap an end to change it, or swap ends."
      : activeSlot === "striker"
        ? draft.nonStriker
          ? `Tap the striker. ${nameOf(draft.nonStriker)} stays marked as non-striker.`
          : "Tap the striker (who faces the first ball), then the non-striker."
        : draft.striker
          ? `Now tap the non-striker. ${nameOf(draft.striker)} stays marked as striker.`
          : "Tap the non-striker.";
  /** The end a row's player is chosen for in the dialog, marked in place. */
  const markOf = (id: string) =>
    id === draft.striker
      ? { label: "Striker", strong: true }
      : id === draft.nonStriker
        ? { label: "Non-striker" }
        : null;
  // Only who can be picked: those out never are; after a wicket, the pair
  // at the crease is not being chosen either.
  const pickable = rows.filter(
    (r) =>
      !r.disabledReason &&
      !(survivor && (r.id === strikerId || r.id === nonStrikerId)),
  );
  // The rest of the squad: found by name, with why they are not offered.
  const notPickable = rows
    .filter((r) => !pickable.includes(r))
    .map((r) => ({
      id: r.id,
      name: r.name,
      username: r.username ?? null,
      unavailable: r.disabledReason ?? "Batting now",
    }));
  // After a wicket with nobody left to come in: all out, unless a player
  // is added (local matches often add the next batter as he walks in).
  const nobodyLeft = Boolean(survivor) && pickable.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="space-y-2">
          <RoleBand role="batting" teamName={battingTeamName} />
          <DialogTitle className="text-balance">{title}</DialogTitle>
          <DialogDescription>
            {survivor
              ? newBatterSlot === "striker"
                ? `The new batter faces the next ball, with ${nameOf(survivor) ?? "the not-out batter"} at the other end. Swap ends if ${nameOf(survivor) ?? "the not-out batter"} faces it instead.`
                : `${nameOf(survivor) ?? "The not-out batter"} faces the next ball. Swap ends if the new batter faces it instead.`
              : fixing
                ? `Pick who was batting instead of ${nameOf(battedOccupant)}.`
                : battedOccupant
                  ? "Swap ends, correct a wrong pick, or retire them."
                  : changing
                    ? "Tap who replaces them. The other batter stays."
                    : openers
                      ? openersHint
                      : "Tap a player to fill the highlighted end."}
          </DialogDescription>
        </DialogHeader>
        {matchState}
        <div className={cn("space-y-3", PICKER_TASK)}>
          <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
            {slotButton("striker", "Striker", draft.striker)}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              // As tall as the end cards; 44 px wide to tap (the grid's
              // gaps take the rest).
              className="h-auto w-11 self-stretch"
              onClick={swapEnds}
              disabled={!draft.striker && !draft.nonStriker}
              aria-label="Swap ends"
              title="Swap ends"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {slotButton("nonStriker", "Non-striker", draft.nonStriker)}
          </div>

          {nobodyLeft && (
            <div
              role="status"
              className="space-y-2 rounded-lg border border-border bg-muted/50 p-3 text-sm"
            >
              <p>
                Everyone in the squad has batted. Add the next batter below, or
                end the innings if the side is all out.
              </p>
              {onEndInnings && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-full font-semibold"
                  onClick={onEndInnings}
                  disabled={isProcessing}
                >
                  End innings (all out)
                </Button>
              )}
            </div>
          )}

          {fixing && battedOccupant ? (
            <>
              <p
                role="status"
                className="rounded-lg border border-border bg-muted/50 p-3 text-sm"
              >
                {nameOf(battedOccupant)}&apos;s{" "}
                {perfOf(battedOccupant)?.runs_scored ?? 0} runs off{" "}
                {perfOf(battedOccupant)?.balls_faced ?? 0} balls in this
                innings, and their place in the order, go to the player you
                pick. {nameOf(battedOccupant)} is left as not batted.
              </p>
              <PlayerPicker
                label="Who was batting"
                rows={correctionRows}
                selectedId={rightId}
                onSelect={setRightId}
                addPlayer={
                  onCreatePlayer
                    ? {
                        teamName: battingTeamName ?? "the batting side",
                        onAdd: onCreatePlayer,
                        disabledReason: addPlayerDisabledReason,
                      }
                    : undefined
                }
                emptyMessage="Everyone else in the squad has batted."
                noun="batter"
                alsoNamed={notOffered}
              />
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => {
                  setCorrecting(false);
                  setRightId(null);
                }}
              >
                Back
              </Button>
            </>
          ) : battedOccupant ? (
            <div
              role="status"
              className="space-y-3 rounded-lg border border-border bg-muted/50 p-3 text-sm"
            >
              <p>
                {hasBatted(perfOf(battedOccupant), false)
                  ? `${nameOf(battedOccupant)} has batted (${perfOf(battedOccupant)?.runs_scored ?? 0} off ${perfOf(battedOccupant)?.balls_faced ?? 0}).`
                  : `${nameOf(battedOccupant)} has been at the crease for a ball.`}
              </p>
              {onReplace && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full font-semibold"
                  onClick={() => setCorrecting(true)}
                  disabled={isProcessing}
                >
                  Wrong player: replace {nameOf(battedOccupant)}
                </Button>
              )}
              {onRetire && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full font-semibold"
                  onClick={() => onRetire(battedOccupant)}
                  disabled={isProcessing}
                >
                  Retire {nameOf(battedOccupant)}
                </Button>
              )}
              <p className="text-xs text-muted-foreground">
                Wrong player recorded: replace them, and their runs and balls go
                to the right player. Leaving the field: retire them (hurt, not
                out; or out).
              </p>
            </div>
          ) : (
            <PlayerPicker
              label={
                survivor
                  ? "Choose the new batter"
                  : pickingFor === "striker"
                    ? "Choose striker"
                    : "Choose non-striker"
              }
              // Both ends' choices are marked in place with their end's
              // pill, so the striker picked first stays in sight while the
              // non-striker is chosen (S13). The crease's own tags give way:
              // the marks say where each batter will be.
              rows={pickable.map((r) => ({
                ...r,
                tag:
                  r.tag === "Striker" || r.tag === "Non-striker" ? null : r.tag,
                mark: markOf(r.id),
              }))}
              selectedId={
                pickingFor === "striker" ? draft.striker : draft.nonStriker
              }
              onSelect={select}
              addPlayer={
                onCreatePlayer
                  ? {
                      teamName: battingTeamName ?? "the batting side",
                      onAdd: onCreatePlayer,
                      disabledReason: addPlayerDisabledReason,
                    }
                  : undefined
              }
              emptyMessage={survivor ? "Nobody left to come in." : undefined}
              noun="batter"
              alsoNamed={notPickable}
            />
          )}

          {/* Pinned on phones: reachable however long the squad is */}
          <div className={PINNED_ACTION}>
            <Button
              className="h-auto min-h-11 w-full whitespace-normal text-balance py-2 text-sm font-semibold"
              onClick={fixing ? replace : confirm}
              disabled={fixing ? !canReplace : !canConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

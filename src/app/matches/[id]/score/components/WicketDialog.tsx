"use client";

import { useEffect, useMemo, useRef } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { AlertTriangle } from "lucide-react";
import { dismissesEitherBatter, formatHowOut, isCaughtAndBowled } from "~/lib/cricket";
import { useDropMissing } from "~/lib/hooks/useDropMissing";
import { cn } from "~/lib/utils";
import {
  PICKER_TASK,
  PINNED_ACTION,
  PlayerPicker,
  type PickerAddPlayer,
} from "./PlayerPicker";
import { buildFielderRows, type SideRules } from "./player-rows";

export const ALL_DISMISSAL_TYPES = [
  {
    value: "bowled",
    label: "Bowled",
    needsFielder: false,
    allowedOnWide: false,
    allowedOnNoBall: false,
  },
  {
    value: "caught",
    label: "Caught",
    needsFielder: true,
    allowedOnWide: false,
    allowedOnNoBall: false,
  },
  {
    value: "lbw",
    label: "LBW",
    needsFielder: false,
    allowedOnWide: false,
    allowedOnNoBall: false,
  },
  {
    value: "stumped",
    label: "Stumped",
    needsFielder: true,
    allowedOnWide: true,
    allowedOnNoBall: false,
  },
  {
    value: "run_out",
    label: "Run out",
    needsFielder: true,
    allowedOnWide: true,
    allowedOnNoBall: true,
  },
  {
    value: "hit_wicket",
    label: "Hit wicket",
    needsFielder: false,
    allowedOnWide: true,
    allowedOnNoBall: false,
  },
  {
    value: "obstructing",
    label: "Obstructing the field",
    needsFielder: false,
    allowedOnWide: true,
    allowedOnNoBall: true,
  },
];

/**
 * Retirements (Law 25.4): recorded between deliveries, never as a ball, by
 * the retire action. Offered next to the dismissals, where scorers look for
 * them, but only for a plain wicket (not on an extra).
 */
export const RETIREMENT_TYPES = [
  { value: "retired_hurt", label: "Retired hurt" },
  { value: "retired_out", label: "Retired out" },
] as const;

export type RetirementType = (typeof RETIREMENT_TYPES)[number]["value"];

/** What a run out's completed runs were (the ball's extra type, if any). */
export type RunsKind = "bat" | "bye" | "leg_bye";

/**
 * Picked when the scorer does not know who took the catch, or the throw:
 * the wicket is recorded with no fielder ("caught b Jones") instead of
 * with a guess, or a made-up player. Edit ball can name them later.
 */
export const UNKNOWN_FIELDER = "unknown-fielder";

/** The fielder a pick stands for, as the ball stores it. */
export function fielderIdOf(picked: string): string | null {
  return !picked || picked === UNKNOWN_FIELDER ? null : picked;
}

/** Dismissals that may take either batter (the rest: the striker). */
export { dismissesEitherBatter };

/**
 * Why the wicket cannot be confirmed yet, in the words shown under the
 * button (null: it can).
 */
export function wicketMissing(
  dismissalType: string,
  fielderId: string,
): string | null {
  if (!dismissalType) return "Choose how the batter was out";
  const d = ALL_DISMISSAL_TYPES.find((x) => x.value === dismissalType);
  if (d?.needsFielder && !fielderId) {
    return dismissalType === "stumped"
      ? "Choose the keeper"
      : dismissalType === "caught"
        ? "Choose the catcher"
        : "Choose the fielder";
  }
  return null;
}

export function isRetirementType(
  v: string | null | undefined,
): v is RetirementType {
  return RETIREMENT_TYPES.some((r) => r.value === v);
}

interface WicketDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dismissalType: string;
  onDismissalTypeChange: (v: string) => void;
  fielderId: string;
  onFielderChange: (v: string) => void;
  bowlingTeamPlayers: Array<{
    user_id: string;
    role_in_team?: string | null;
    user?: { full_name: string } | null;
  }>;
  bowlingTeamName?: string;
  /** Marks the bowler in the fielder list (caught and bowled). */
  bowlerId?: string | null;
  /** Adds a (substitute) fielder to the bowling side; resolves to their id. */
  onCreateFielder?: PickerAddPlayer["onAdd"];
  /** Set while adding is impossible (e.g. offline). */
  addPlayerDisabledReason?: string | null;
  strikerId?: string | null;
  nonStrikerId?: string | null;
  strikerName?: string | null;
  nonStrikerName?: string | null;
  dismissedPlayerId?: string | null;
  onDismissedPlayerChange?: (id: string) => void;
  extraType?: string | null;
  runsCompleted?: number;
  onRunsCompletedChange?: (runs: number) => void;
  /**
   * What the runs completed before a run out were: off the bat, byes or
   * leg byes (on a no-ball too). Not asked on a wide: those are wides.
   */
  runsKind?: RunsKind;
  onRunsKindChange?: (kind: RunsKind) => void;
  onConfirm: () => void;
  isProcessing: boolean;
  isFreeHit?: boolean;
  /** Who may field for this side today (see `SideRules`). */
  side?: SideRules;
}

export function WicketDialog({
  open,
  onOpenChange,
  dismissalType,
  onDismissalTypeChange,
  fielderId,
  onFielderChange,
  bowlingTeamPlayers,
  bowlingTeamName,
  bowlerId,
  onCreateFielder,
  addPlayerDisabledReason,
  strikerId,
  nonStrikerId,
  strikerName,
  nonStrikerName,
  dismissedPlayerId,
  onDismissedPlayerChange,
  extraType,
  runsCompleted = 0,
  onRunsCompletedChange,
  runsKind = "bat",
  onRunsKindChange,
  onConfirm,
  isProcessing,
  isFreeHit = false,
  side,
}: WicketDialogProps) {
  // The dismissals the armed extra (or a free hit) allows.
  const availableDismissals = ALL_DISMISSAL_TYPES.filter((d) => {
    if (isFreeHit) {
      return d.value === "run_out" || d.value === "obstructing";
    }
    if (extraType === "no_ball") return d.allowedOnNoBall;
    if (extraType === "wide") return d.allowedOnWide;
    return true;
  });
  const retirements = extraType ? [] : RETIREMENT_TYPES;
  const retiring = isRetirementType(dismissalType);

  // A dismissal the armed extra / free hit rules out is dropped (nothing
  // is picked for the scorer: a wrong default would be a wrong scorecard).
  useEffect(() => {
    if (!open || !dismissalType) return;
    const valid =
      availableDismissals.some((d) => d.value === dismissalType) ||
      (!extraType && isRetirementType(dismissalType));
    if (!valid) onDismissalTypeChange("");
  }, [
    open,
    extraType,
    isFreeHit,
    dismissalType,
    availableDismissals,
    onDismissalTypeChange,
  ]);

  useDropMissing(
    bowlingTeamPlayers.map((p) => p.user_id),
    fielderId,
    () => onFielderChange(""),
  );

  const batterRef = useRef<HTMLDivElement>(null);
  const fielderRef = useRef<HTMLDivElement>(null);
  const pickType = (type: string) => {
    onDismissalTypeChange(type);
    // On a phone the next question is below the fold: who was out and the
    // runs for a run out, the catcher or keeper otherwise.
    if (ALL_DISMISSAL_TYPES.find((d) => d.value === type)?.needsFielder) {
      requestAnimationFrame(() =>
        (type === "run_out" ? batterRef : fielderRef).current?.scrollIntoView?.(
          { block: "start", behavior: "smooth" },
        ),
      );
    }
    if (
      !dismissesEitherBatter(type) &&
      strikerId &&
      dismissedPlayerId !== strikerId
    ) {
      onDismissedPlayerChange?.(strikerId);
    }
    // Byes go with a run out only: any other dismissal ends the ball.
    if (type !== "run_out" && runsKind !== "bat") onRunsKindChange?.("bat");
  };
  const chipClass = (selected: boolean) =>
    cn(
      "touch-target flex h-11 min-h-[44px] items-center justify-center rounded-xl border text-xs font-semibold transition-colors",
      selected
        ? // The scoring dialogs' one selected look: tint and border (S8);
          // black is not a colour of the design system.
          "border-primary bg-primary/10 text-foreground"
        : "border-border/80 bg-background text-foreground hover:bg-muted",
    );
  const missing = wicketMissing(dismissalType, fielderId);
  const retireeName =
    (dismissedPlayerId || strikerId) === nonStrikerId
      ? nonStrikerName || "Non-striker"
      : strikerName || "Striker";
  // The button says what it records ("Confirm: Raju c Ram b Avhad"): on a
  // phone the type and the batter have scrolled away by the time the
  // fielder is picked.
  const playerName = (id: string | null | undefined) =>
    (id && bowlingTeamPlayers.find((p) => p.user_id === id)?.user?.full_name) ||
    null;
  const outcome =
    dismissalType && !missing
      ? `${retireeName} ${formatHowOut(
          true,
          dismissalType,
          playerName(bowlerId),
          playerName(fielderId),
          isCaughtAndBowled(dismissalType, fielderId, bowlerId),
        )}`
      : null;

  // Ensure dismissed player is initialized to striker if not selected
  useEffect(() => {
    if (open && strikerId && !dismissedPlayerId && onDismissedPlayerChange) {
      onDismissedPlayerChange(strikerId);
    }
  }, [open, strikerId, dismissedPlayerId, onDismissedPlayerChange]);

  const selectedDismissal = ALL_DISMISSAL_TYPES.find(
    (d) => d.value === dismissalType,
  );

  const fielderRows = useMemo(
    () => [
      ...buildFielderRows({
        players: bowlingTeamPlayers,
        bowlerId,
        side,
      }),
      { id: UNKNOWN_FIELDER, name: "Not sure who", nobody: true },
    ],
    [bowlingTeamPlayers, bowlerId, side],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record wicket</DialogTitle>
          <DialogDescription>
            How the batter was out, and who was involved.
          </DialogDescription>
        </DialogHeader>
        <div className={cn("space-y-4 pt-2", PICKER_TASK)}>
          {(extraType === "no_ball" || extraType === "wide" || isFreeHit) && (
            <div
              role="note"
              className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-xs text-warning"
            >
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span>
                {extraType === "no_ball"
                  ? "No ball: the batter can be out only run out or obstructing the field."
                  : isFreeHit
                    ? "Free hit: the batter can be out only run out or obstructing the field."
                    : "Wide: the batter cannot be out bowled, caught or LBW."}
              </span>
            </div>
          )}

          <div>
            <p
              className="text-sm font-semibold text-foreground"
              id="dismissal-label"
            >
              How was the batter out?
            </p>
            {/* Rapid 1-Tap Dismissal Chips for outdoor scoring */}
            <div
              className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4"
              role="group"
              aria-labelledby="dismissal-label"
            >
              {availableDismissals.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  aria-pressed={dismissalType === d.value}
                  onClick={() => pickType(d.value)}
                  className={chipClass(dismissalType === d.value)}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {retirements.length > 0 && (
            <div>
              <p
                className="text-sm font-semibold text-foreground"
                id="retirement-label"
              >
                Or a retirement (not a ball)
              </p>
              <div
                className="mt-2 grid grid-cols-2 gap-1.5"
                role="group"
                aria-labelledby="retirement-label"
              >
                {retirements.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    aria-pressed={dismissalType === r.value}
                    onClick={() => pickType(r.value)}
                    className={chipClass(dismissalType === r.value)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {retiring && (
                <p className="mt-2 text-xs text-muted-foreground" role="note">
                  {dismissalType === "retired_hurt"
                    ? "Not out: they can bat again later in the innings."
                    : "Out: counts as a wicket, not the bowler's."}{" "}
                  The over and the bowler's figures stay as they are. Next,
                  choose who comes in.
                </p>
              )}
            </div>
          )}

          {/* Who was dismissed: a run out or a retirement can take the non-striker */}
          {strikerId && nonStrikerId && onDismissedPlayerChange && (
            <div ref={batterRef} className="scroll-mt-3">
              <p className="text-sm font-medium" id="dismissed-batter-label">
                {retiring ? "Who retires" : "Batter out"}
              </p>
              <div
                className="mt-1.5 grid grid-cols-2 gap-2"
                role="radiogroup"
                aria-labelledby="dismissed-batter-label"
              >
                {[
                  { id: strikerId, name: strikerName || "Striker", end: "Striker" },
                  {
                    id: nonStrikerId,
                    name: nonStrikerName || "Non-striker",
                    end: "Non-striker",
                  },
                ].map((b) => {
                  const selected = (dismissedPlayerId || strikerId) === b.id;
                  const disabled =
                    !dismissesEitherBatter(dismissalType) && b.id !== strikerId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={disabled}
                      onClick={() => onDismissedPlayerChange(b.id)}
                      className={cn(
                        "flex min-h-11 min-w-0 flex-col items-start justify-center rounded-lg border px-3 py-1.5 text-left transition-colors disabled:opacity-50",
                        selected
                          ? "border-primary bg-primary/10"
                          : "border-border/70 bg-background hover:bg-muted",
                      )}
                    >
                      <span className="w-full truncate text-sm font-medium">
                        {b.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {b.end}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Runs completed before run out, and what they were */}
          {dismissalType === "run_out" && onRunsCompletedChange && (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium" id="runs-completed-label">
                  Runs completed before the run out
                </p>
                <div
                  className="mt-1.5 flex gap-2"
                  role="group"
                  aria-labelledby="runs-completed-label"
                >
                  {[0, 1, 2, 3].map((r) => (
                    <Button
                      key={r}
                      type="button"
                      variant={runsCompleted === r ? "default" : "outline"}
                      size="sm"
                      aria-pressed={runsCompleted === r}
                      className="min-h-11 flex-1 text-sm font-bold"
                      onClick={() => onRunsCompletedChange(r)}
                    >
                      {r}
                    </Button>
                  ))}
                </div>
              </div>
              {onRunsKindChange &&
                runsCompleted > 0 &&
                extraType !== "wide" && (
                  <div>
                    <p className="text-sm font-medium" id="runs-kind-label">
                      The runs were
                    </p>
                    <div
                      className="mt-1.5 grid grid-cols-3 gap-2"
                      role="radiogroup"
                      aria-labelledby="runs-kind-label"
                    >
                      {(
                        [
                          ["bat", "Off the bat"],
                          ["bye", "Byes"],
                          ["leg_bye", "Leg byes"],
                        ] as const
                      ).map(([kind, label]) => {
                        const checked = runsKind === kind;
                        return (
                          <button
                            key={kind}
                            type="button"
                            role="radio"
                            aria-checked={checked}
                            onClick={() => onRunsKindChange(kind)}
                            className={chipClass(checked)}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
            </div>
          )}

          {selectedDismissal?.needsFielder && (
            <div ref={fielderRef} className="scroll-mt-3">
              <p className="mb-1.5 text-sm font-medium">
                {dismissalType === "run_out"
                  ? "Fielder"
                  : dismissalType === "stumped"
                    ? "Keeper"
                    : "Catcher"}
              </p>
              <PlayerPicker
                label="Choose fielder"
                rows={fielderRows}
                selectedId={fielderId || null}
                onSelect={onFielderChange}
                addPlayer={
                  onCreateFielder
                    ? {
                        teamName: bowlingTeamName ?? "the fielding side",
                        onAdd: onCreateFielder,
                        disabledReason: addPlayerDisabledReason,
                      }
                    : undefined
                }
                noun="fielder"
              />
            </div>
          )}

          {/* Pinned on phones: reachable however long the fielder list is */}
          <div className={PINNED_ACTION}>
            <Button
              className="h-auto min-h-11 w-full whitespace-normal text-balance py-2 text-sm font-semibold"
              onClick={onConfirm}
              disabled={isProcessing || Boolean(missing)}
              aria-describedby={missing ? "wicket-missing" : undefined}
            >
              {retiring
                ? `${dismissalType === "retired_hurt" ? "Retire hurt" : "Retire out"}: ${retireeName}`
                : outcome
                  ? `Confirm: ${outcome}`
                  : "Confirm wicket"}
            </Button>
            {missing && (
              <p
                id="wicket-missing"
                className="mt-1.5 text-center text-xs text-muted-foreground"
              >
                {missing}
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

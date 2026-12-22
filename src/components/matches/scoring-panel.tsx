"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import {
  X,
  RotateCcw,
  AlertTriangle,
  Compass,
  Keyboard,
  Loader2,
} from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/utils";
import { WagonWheelSelector } from "./wagon-wheel-selector";
import { deliveryLabel } from "~/lib/cricket";
import {
  hapticBall,
  hapticBoundary,
  hapticWicket,
  hapticUndo,
} from "~/lib/haptics";

type BallKind = "wicket" | "retired" | "four" | "six" | "extra" | "runs";

/**
 * What a "This over" label (`deliveryLabel` in ~/lib/cricket) stands for:
 * spoken text, the runs it adds and whether a wicket fell. A retirement
 * ("rh" / "ro") is not a ball.
 */
export function readBallLabel(ball: string): {
  kind: BallKind;
  spoken: string;
  runs: number;
  wicket: boolean;
} {
  const plural = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  if (ball === "W") return { kind: "wicket", spoken: "Wicket", runs: 0, wicket: true };
  // A wicket and what else the ball brought ("W+3", "W+wd").
  if (ball.startsWith("W+")) {
    const rest = readBallLabel(ball.slice(2));
    return {
      kind: "wicket",
      spoken: `Wicket + ${rest.spoken.toLowerCase()}`,
      runs: rest.runs,
      wicket: true,
    };
  }
  if (ball === "rh")
    return { kind: "retired", spoken: "Retired hurt", runs: 0, wicket: false };
  if (ball === "ro")
    return { kind: "retired", spoken: "Retired out", runs: 0, wicket: true };
  const extra = /^(wd|nb)(?:\+(\d+)(b|lb)?)?$/.exec(ball);
  if (extra) {
    const more = Number(extra[2] ?? 0);
    const name = extra[1] === "wd" ? "Wide" : "No ball";
    const what =
      extra[3] === "b"
        ? plural(more, "bye", "byes")
        : extra[3] === "lb"
          ? plural(more, "leg bye", "leg byes")
          : plural(more, "run", "runs");
    return {
      kind: "extra",
      spoken: more ? `${name} + ${what}` : name,
      runs: 1 + more,
      wicket: false,
    };
  }
  const other = /^(b|lb|p|bon)(\d+)$/.exec(ball);
  if (other) {
    const n = Number(other[2]);
    const spoken =
      other[1] === "b"
        ? plural(n, "bye", "byes")
        : other[1] === "lb"
          ? plural(n, "leg bye", "leg byes")
          : `${plural(n, "run", "runs")} ${other[1] === "p" ? "penalty" : "bonus"}`;
    return { kind: "extra", spoken, runs: n, wicket: false };
  }
  const runs = ball === "•" ? 0 : Number(ball);
  if (!Number.isFinite(runs))
    return { kind: "runs", spoken: ball, runs: 0, wicket: false };
  return {
    kind: runs === 4 ? "four" : runs === 6 ? "six" : "runs",
    spoken:
      runs === 4
        ? "Four"
        : runs === 6
          ? "Six"
          : runs === 0
            ? "Dot ball"
            : plural(runs, "run", "runs"),
    runs,
    wicket: false,
  };
}
import { announceDelivery, announceUndo } from "~/lib/speech";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";

/** What a no-ball's completed runs were (absent: off the bat). */
export type NoBallRunsKind = "bat" | "bye" | "leg_bye";

/** The extra a delivery carries, as the keypad sends it. */
export interface KeypadExtra {
  type: string;
  runs: number;
  /** On a no-ball: byes / leg byes rather than runs off the bat. */
  noBallRuns?: NoBallRunsKind;
}

interface ScoringPanelProps {
  onScore: (runs: number, extras?: KeypadExtra, shotZone?: string) => void;
  onWicket: (extraType?: string | null) => void;
  onUndo?: () => void;
  onEditLastBall?: () => void;
  onSwapStriker?: () => void;
  onSelectBall?: (index: number) => void;
  /** Opens the list of this innings' balls to correct one (any over). */
  onEditBalls?: () => void;
  /**
   * Shown while scoring waits for the server (a ball that ends the
   * innings, an edit): why the keypad does not respond.
   */
  waitingNote?: string | null;
  currentOver: number;
  currentBall: number;
  lastBalls: string[];
  disabled?: boolean;
  /** Overrides `disabled` for the Undo action only (undo stays useful while a bowler is pending). */
  undoDisabled?: boolean;
  /**
   * What the last undo took back: said in a line under the over strip
   * ("Ball removed: Four, 3.6, Starc to Kohli") with "Restore ball", until
   * the next scoring action.
   */
  undoNotice?: {
    /** An undone event: "Retirement", "Penalty" or "Bonus". */
    heading?: string | null;
    label: string;
    /** "3.6" (over.ball). */
    position: string | null;
    /** "Starc to Kohli". */
    players: string | null;
    /** What else the undo took back. */
    note: string | null;
    pending: boolean;
    canRedo: boolean;
  } | null;
  onRedo?: () => void;
  /** Ignore scoring hotkeys while a dialog/menu owns the keyboard. */
  keyboardSuppressed?: boolean;
  isFreeHit?: boolean;
  /** The match plays free hits (the no-ball prompt mentions the next one). */
  freeHitsOn?: boolean;
  sunlightMode?: boolean;
  wagonWheelPrompt?: boolean;
  /** Controlled visibility of the keyboard shortcuts sheet (the `?` key toggles it too). */
  shortcutsOpen?: boolean;
  onShortcutsOpenChange?: (open: boolean) => void;
}

const EXTRA_TYPES = [
  {
    type: "wide",
    label: "Wide",
    activeClass: "bg-primary text-primary-foreground",
  },
  {
    type: "no_ball",
    label: "No ball",
    activeClass: "bg-primary text-primary-foreground",
  },
  {
    type: "bye",
    label: "Bye",
    activeClass: "bg-primary text-primary-foreground",
  },
  {
    type: "leg_bye",
    label: "Leg bye",
    activeClass: "bg-primary text-primary-foreground",
  },
];

const RUN_BUTTONS = [0, 1, 2, 3, 4, 6, 5];

export function ScoringPanel({
  onScore,
  onWicket,
  onUndo,
  onEditLastBall,
  onSwapStriker,
  onSelectBall,
  currentOver,
  currentBall,
  lastBalls,
  disabled = false,
  undoDisabled,
  undoNotice = null,
  onRedo,
  keyboardSuppressed = false,
  isFreeHit = false,
  freeHitsOn = true,
  onEditBalls,
  waitingNote = null,
  sunlightMode: propSunlightMode,
  wagonWheelPrompt: propWagonWheelPrompt,
  shortcutsOpen,
  onShortcutsOpenChange,
}: ScoringPanelProps) {
  const storeSunlightMode = usePreferencesStore((s) => s.sunlightMode);
  const wagonWheelMode = usePreferencesStore((s) => s.wagonWheelMode);

  const sunlightMode = propSunlightMode ?? storeSunlightMode;
  const wagonWheelPrompt = propWagonWheelPrompt ?? true;

  const [internalShortcuts, setInternalShortcuts] = useState(false);
  const showShortcutsHelp = shortcutsOpen ?? internalShortcuts;
  const setShowShortcutsHelp = useCallback(
    (open: boolean) => {
      setInternalShortcuts(open);
      onShortcutsOpenChange?.(open);
    },
    [onShortcutsOpenChange],
  );

  // This over's strip scrolls sideways once extras make it long: keep the
  // ball just scored in view (the scorer checks it after every tap).
  const overStripRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const strip = overStripRef.current;
    if (strip) strip.scrollLeft = strip.scrollWidth;
  }, [lastBalls]);
  const [selectedExtra, setSelectedExtraState] = useState<string | null>(null);
  /** Under an armed no-ball: what the runs the scorer taps will be. */
  const [noBallRuns, setNoBallRuns] = useState<NoBallRunsKind>("bat");
  // Arming or clearing an extra starts the no-ball's runs as off the bat.
  const setSelectedExtra = useCallback(
    (next: string | null | ((prev: string | null) => string | null)) => {
      setSelectedExtraState(next);
      setNoBallRuns("bat");
    },
    [],
  );
  const noBallByes = selectedExtra === "no_ball" && noBallRuns !== "bat";
  const [selectedZone, setSelectedZone] = useState<string | null>(null);
  const [isWagonWheelModalOpen, setIsWagonWheelModalOpen] = useState(false);
  const [pendingScore, setPendingScore] = useState<{
    runs: number;
    extra?: { type: string; runs: number };
    rawRuns: number;
    extraType: string | null;
  } | null>(null);

  const [showMoreRuns, setShowMoreRuns] = useState(false);
  const [customRunsInput, setCustomRunsInput] = useState("");

  const overSummary = useMemo(() => {
    let runs = 0;
    let wickets = 0;
    for (const b of lastBalls) {
      const read = readBallLabel(b);
      runs += read.runs;
      if (read.wicket) wickets++;
    }
    return { runs, wickets };
  }, [lastBalls]);

  // With an extra armed, each key is captioned with the ball it records in
  // the app's one spelling (`deliveryLabel`: "wd+1", "nb+2", "nb+2b",
  // "lb1"), as the over strip will show it: not a spelling of its own.
  const getRunSubLabel = (runs: number) => {
    if (selectedExtra === "wide") {
      return deliveryLabel({ extra_type: "wide", extras: 1 + runs, runs_scored: 0 });
    }
    if (selectedExtra === "no_ball") {
      return noBallRuns === "bye" || noBallRuns === "leg_bye"
        ? deliveryLabel({ extra_type: "no_ball", no_ball_runs: noBallRuns, extras: 1 + runs, runs_scored: 0 })
        : deliveryLabel({ extra_type: "no_ball", extras: 1, runs_scored: runs });
    }
    // A bye needs a run: 0 is not offered (the key is off, uncaptioned).
    if (selectedExtra === "bye" || selectedExtra === "leg_bye") {
      return runs === 0
        ? null
        : deliveryLabel({ extra_type: selectedExtra, extras: runs, runs_scored: 0 });
    }
    if (runs === 0) return "Dot";
    if (runs === 4) return "Four";
    if (runs === 5) return "Five";
    if (runs === 6) return "Six";
    return "";
  };

  const getStagedDeliveryDescription = () => {
    if (!selectedExtra) return null;
    // Short: the scorer reads it at a glance, mid-over.
    if (selectedExtra === "wide") {
      return "Wide selected: tap the runs (0 for just the wide)";
    }
    if (selectedExtra === "no_ball") {
      const next = freeHitsOn ? ". Free hit next" : "";
      if (noBallRuns === "bye") return `No ball: tap the byes they ran${next}`;
      if (noBallRuns === "leg_bye") {
        return `No ball: tap the leg byes they ran${next}`;
      }
      return `No ball: tap the runs off the bat${next}`;
    }
    if (selectedExtra === "bye") {
      return "Byes selected: tap the runs taken";
    }
    if (selectedExtra === "leg_bye") {
      return "Leg byes selected: tap the runs taken";
    }
    return "Tap the runs to record the ball";
  };

  // A shot has a direction only when the batter scored off the bat: not a
  // dot ball, and not wides, byes or leg byes (runs off a no-ball count).
  const shouldPromptWagonWheel = useCallback(
    (runs: number, extraType: string | null) => {
      if (!wagonWheelPrompt || wagonWheelMode === "off") return false;
      const offTheBat =
        extraType !== "wide" &&
        extraType !== "bye" &&
        extraType !== "leg_bye" &&
        !(extraType === "no_ball" && noBallByes);
      if (!offTheBat || runs <= 0) return false;
      if (wagonWheelMode === "boundaries") return runs === 4 || runs === 6;
      return true;
    },
    [wagonWheelPrompt, wagonWheelMode, noBallByes],
  );

  const calculateScorePayload = useCallback(
    (runs: number, extraType: string | null) => {
      let effectiveRuns = runs;
      let extra: KeypadExtra | undefined = undefined;

      if (extraType) {
        if (extraType === "wide") {
          effectiveRuns = 0;
          extra = { type: "wide", runs: 1 + runs };
        } else if (extraType === "no_ball" && noBallByes && runs > 0) {
          // Not hit: the runs they completed are byes (or leg byes), held
          // with the penalty in the extras.
          effectiveRuns = 0;
          extra = { type: "no_ball", runs: 1 + runs, noBallRuns };
        } else if (extraType === "no_ball") {
          effectiveRuns = runs;
          extra = { type: "no_ball", runs: 1 };
        } else if (extraType === "bye" || extraType === "leg_bye") {
          effectiveRuns = 0;
          extra = { type: extraType, runs: runs === 0 ? 1 : runs };
        } else {
          effectiveRuns = runs === 0 ? 0 : runs;
          extra = { type: extraType, runs: runs === 0 ? 1 : runs };
        }
      }

      return { effectiveRuns, extra };
    },
    [noBallByes, noBallRuns],
  );

  const handleRunClick = useCallback(
    (runs: number) => {
      // Byes and leg byes need at least one run.
      if (
        runs === 0 &&
        (selectedExtra === "bye" || selectedExtra === "leg_bye")
      ) {
        return;
      }
      if (runs === 4 || runs === 6) {
        hapticBoundary();
      } else {
        hapticBall();
      }

      const { effectiveRuns, extra } = calculateScorePayload(
        runs,
        selectedExtra,
      );

      if (shouldPromptWagonWheel(runs, selectedExtra)) {
        setPendingScore({
          runs: effectiveRuns,
          extra,
          rawRuns: runs,
          extraType: selectedExtra,
        });
        setIsWagonWheelModalOpen(true);
      } else {
        onScore(effectiveRuns, extra, selectedZone ?? undefined);
        announceDelivery({
          runs: effectiveRuns,
          extraType: selectedExtra,
        });
        setSelectedExtra(null);
        setSelectedZone(null);
      }
    },
    [
      selectedExtra,
      shouldPromptWagonWheel,
      selectedZone,
      onScore,
      calculateScorePayload,
      setSelectedExtra,
    ],
  );

  // Keyboard-first scoring: 0-6 score, . dot, W wicket, U undo, E edit, S swap strike, D wide, N noball, B bye, L legbye, ? help.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isWagonWheelModalOpen || showShortcutsHelp || keyboardSuppressed)
        return;
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      // Undo stays available while run buttons are disabled (e.g. over
      // complete with bowler pending) as long as undo itself isn't disabled.
      if (key === "u") {
        if (selectedExtra) {
          e.preventDefault();
          setSelectedExtra(null);
          return;
        }
        if (undoDisabled ?? disabled) return;
        e.preventDefault();
        hapticUndo();
        announceUndo();
        onUndo?.();
        return;
      }
      if (key === "escape") {
        e.preventDefault();
        setSelectedExtra(null);
        return;
      }
      if (key === "?") {
        e.preventDefault();
        setShowShortcutsHelp(!showShortcutsHelp);
        return;
      }
      if (disabled) return;
      if (["0", "1", "2", "3", "4", "5", "6"].includes(key) || key === ".") {
        e.preventDefault();
        handleRunClick(key === "." ? 0 : Number(key));
      } else if (key === "w") {
        e.preventDefault();
        hapticWicket();
        // Wicket dialog may still be cancelled — no voice announcement yet.
        onWicket(selectedExtra);
        setSelectedExtra(null);
        setSelectedZone(null);
      } else if (key === "e") {
        e.preventDefault();
        onEditLastBall?.();
      } else if (key === "s") {
        e.preventDefault();
        onSwapStriker?.();
      } else if (key === "d") {
        e.preventDefault();
        setSelectedExtra((prev) => (prev === "wide" ? null : "wide"));
      } else if (key === "n") {
        e.preventDefault();
        setSelectedExtra((prev) => (prev === "no_ball" ? null : "no_ball"));
      } else if (key === "b") {
        e.preventDefault();
        setSelectedExtra((prev) => (prev === "bye" ? null : "bye"));
      } else if (key === "l") {
        e.preventDefault();
        setSelectedExtra((prev) => (prev === "leg_bye" ? null : "leg_bye"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    setSelectedExtra,
    isWagonWheelModalOpen,
    showShortcutsHelp,
    setShowShortcutsHelp,
    disabled,
    keyboardSuppressed,
    undoDisabled,
    selectedExtra,
    handleRunClick,
    onWicket,
    onUndo,
    onEditLastBall,
    onSwapStriker,
  ]);

  const handleConfirmScoreWithZone = (zone?: string | null) => {
    if (!pendingScore) return;
    onScore(pendingScore.runs, pendingScore.extra, zone ?? undefined);
    announceDelivery({
      runs: pendingScore.runs,
      extraType: pendingScore.extraType,
    });
    setPendingScore(null);
    setIsWagonWheelModalOpen(false);
    setSelectedExtra(null);
    setSelectedZone(null);
  };

  const handleSkipZone = () => {
    handleConfirmScoreWithZone(undefined);
  };

  const handleCancelModal = () => {
    setPendingScore(null);
    setIsWagonWheelModalOpen(false);
  };

  const handleExtraClick = (extraType: string) => {
    setSelectedExtra((prev) => (prev === extraType ? null : extraType));
  };

  const getBallDisplay = (ball: string) => {
    const { kind } = readBallLabel(ball);
    if (sunlightMode) {
      if (kind === "wicket")
        return "bg-red-600 text-white border-2 border-black font-bold rounded-md shadow-none";
      if (kind === "four")
        return "bg-emerald-600 text-white border-2 border-black font-bold rounded-full shadow-none";
      if (kind === "six")
        return "bg-purple-700 text-white border-2 border-black font-bold rounded-full shadow-none";
      if (kind === "extra")
        return "bg-amber-300 text-black border-2 border-black font-bold rounded-full shadow-none";
      if (kind === "retired")
        return "bg-white text-black border-2 border-dashed border-black font-bold rounded-md shadow-none";
      return "bg-white text-black border-2 border-black font-bold rounded-full shadow-none";
    }

    // Shape + text carry meaning, not color alone (color-blind safe).
    if (kind === "wicket")
      return "bg-wicket text-wicket-foreground border-wicket font-bold rounded-md";
    if (kind === "four")
      return "bg-four text-four-foreground border-four font-bold rounded-full";
    if (kind === "six")
      return "bg-six text-six-foreground border-six font-bold rounded-full";
    if (kind === "extra")
      return "bg-extra/15 text-extra border-extra/60 border-dashed font-bold rounded-full";
    // A retirement is not a ball: square, dashed, quiet.
    if (kind === "retired")
      return "bg-background text-foreground border-border border-dashed font-semibold rounded-md";
    return "bg-muted/60 text-muted-foreground border-border/80 font-medium rounded-full";
  };

  const getBallLabel = (ball: string) => readBallLabel(ball).spoken;

  return (
    <Card
      data-sunlight={sunlightMode ? "true" : "false"}
      className={cn(
        "max-sm:flex max-sm:flex-1 max-sm:flex-col",
        sunlightMode && "sunlight-mode border-2 border-black",
      )}
    >
      <CardContent className="space-y-1.5 p-2 max-sm:flex max-sm:flex-1 max-sm:flex-col sm:space-y-3.5 sm:p-5">
        {/* Screen-reader live summary of over state */}
        <p aria-live="polite" className="sr-only">
          {undoNotice
            ? `${undoNotice.pending ? "Removing" : "Removed"} ${
                undoNotice.position ? `ball ${undoNotice.position}` : "the last ball"
              }${undoNotice.label ? `, ${getBallLabel(undoNotice.label)}` : ""}. ${
                undoNotice.note ? `${undoNotice.note}. ` : ""
              }${undoNotice.canRedo && !undoNotice.pending ? "Restore ball is available. " : ""}`
            : ""}
          {currentOver}.{currentBall} overs
          {lastBalls.length > 0
            ? `, this over: ${lastBalls.map(getBallLabel).join(", ")}`
            : ", no balls yet this over"}
          {selectedExtra ? `. ${getStagedDeliveryDescription()}` : ""}
        </p>

        {/* Over position + this-over ball trail (tap a ball to edit it) */}
        <div className="flex items-center gap-2">
          {/* Overs bowled, as cricket writes a position ("2.0 ov"): "Over
              2.0" read as the 2nd over while the bowler is picked for the
              3rd and Balls calls it "Over 3". */}
          <span className="tabular-nums shrink-0 rounded-full bg-primary-soft px-2.5 py-1 font-score text-sm font-bold leading-none text-primary-soft-foreground">
            {currentOver}.{currentBall} ov
          </span>
          {lastBalls.length > 0 ? (
            <>
              <div
                ref={overStripRef}
                // 6 px of padding inside, taken back outside: the strip
                // keeps its height while each chip's 44 px tap area fits
                // in it (the scroller clips anything beyond its box).
                className="no-scrollbar -my-1 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1.5"
                role="group"
                aria-label="Balls this over"
              >
                {lastBalls.map((ball, idx) => {
                  const chip =
                    "flex h-8 min-w-8 shrink-0 items-center justify-center border px-0.5 text-xs sm:h-9 sm:min-w-9";
                  // A retirement sits between balls: shown, not numbered
                  // or edited (undo removes it).
                  if (readBallLabel(ball).kind === "retired") {
                    return (
                      <span
                        key={idx}
                        className={cn(chip, getBallDisplay(ball))}
                        title={`${getBallLabel(ball)} (not a ball)`}
                      >
                        <span aria-hidden="true">{ball}</span>
                        <span className="sr-only">
                          {getBallLabel(ball)}, not a ball
                        </span>
                      </span>
                    );
                  }
                  const number =
                    lastBalls
                      .slice(0, idx)
                      .filter((b) => readBallLabel(b).kind !== "retired")
                      .length + 1;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onSelectBall?.(idx)}
                      className={cn(
                        chip,
                        // 44 px tall to tap, and wider into half the gaps.
                        "relative transition-colors before:absolute before:inset-x-[-3px] before:-inset-y-1.5 before:content-[''] hover:brightness-95 active:scale-95",
                        getBallDisplay(ball),
                      )}
                      title={`Ball ${number}: ${getBallLabel(ball)} (tap to edit)`}
                    >
                      {/* The name starts with what the chip shows ("4"),
                          for voice control (S12). */}
                      {ball}
                      <span className="sr-only">
                        , ball {number}: {getBallLabel(ball)}, edit
                      </span>
                    </button>
                  );
                })}
              </div>
              <span className="shrink-0 rounded-full bg-muted/80 px-2 py-0.5 text-xs font-bold tabular-nums text-foreground">
                {overSummary.runs}r
                {overSummary.wickets > 0 ? ` · ${overSummary.wickets}w` : ""}
              </span>
            </>
          ) : (
            <span className="min-w-0 flex-1" />
          )}
          {onEditBalls && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onEditBalls}
              aria-label="Fix a mistake"
              title="Fix a mistake (any ball, any over)"
              // A word, not the pencil the Change buttons above use; a 44 px
              // hit area without growing the row (the column must fit).
              className="relative shrink-0 gap-1 px-2 font-semibold text-muted-foreground before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] hover:text-foreground"
            >
              <span className="sm:hidden">Fix</span>
              <span className="hidden sm:inline">Fix a mistake</span>
            </Button>
          )}
        </div>

        {/* One fixed row for whatever changes between taps (the server
            being waited for, an armed extra and its choice, what Undo took
            back, a free hit), so the keys under it never move. */}
        <div
          className="flex h-10 shrink-0 items-center sm:h-11"
          data-testid="keypad-status"
        >
          {waitingNote ? (
            <p
              role="status"
              className="flex w-full items-center gap-2 rounded-xl border border-border bg-muted/60 px-3 py-1.5 text-xs font-medium text-foreground"
            >
              <Loader2
                className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
              <span className="line-clamp-2">{waitingNote}</span>
            </p>
          ) : selectedExtra ? (
            <div
              className={cn(
                "flex h-full w-full items-center gap-1.5 rounded-xl border px-2",
                sunlightMode
                  ? "border-2 border-black bg-amber-300 font-bold text-black"
                  : "border-warning/40 bg-warning/10 dark:border-warning/50 dark:bg-warning/20",
              )}
            >
              {selectedExtra === "no_ball" ? (
                <>
                  <span
                    className={cn(
                      "shrink-0 text-xs font-bold",
                      sunlightMode ? "text-black" : "text-warning",
                    )}
                  >
                    No ball
                  </span>
                  {/* Were the runs the scorer taps off the bat, or byes? */}
                  <div
                    role="radiogroup"
                    aria-label="The runs off this no-ball were"
                    className="grid min-w-0 flex-1 grid-cols-3 gap-1"
                  >
                    {(
                      [
                        ["bat", "Off the bat"],
                        ["bye", "Byes"],
                        ["leg_bye", "Leg byes"],
                      ] as const
                    ).map(([kind, label]) => {
                      const checked = noBallRuns === kind;
                      return (
                        <button
                          key={kind}
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          onClick={() => setNoBallRuns(kind)}
                          className={cn(
                            // 36 px in the fixed 40 px row, 44 px to tap
                            // (into the gaps, not over the keys).
                            "relative h-9 truncate rounded-lg border px-0.5 text-xs font-semibold transition-colors before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']",
                            sunlightMode
                              ? checked
                                ? "border-2 border-black bg-black text-white"
                                : "border-2 border-black bg-white text-black"
                              : checked
                                ? "border-transparent bg-primary text-primary-foreground"
                                : "border-border bg-background text-foreground hover:bg-muted",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <AlertTriangle
                    className={cn(
                      "h-4 w-4 shrink-0",
                      sunlightMode ? "text-black" : "text-warning",
                    )}
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      "line-clamp-2 min-w-0 flex-1 text-xs font-bold",
                      sunlightMode ? "text-black" : "text-warning",
                    )}
                  >
                    {getStagedDeliveryDescription()}
                  </span>
                </>
              )}
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "h-8 shrink-0 rounded-lg px-2 text-xs font-bold",
                  sunlightMode
                    ? "text-black hover:bg-black/10"
                    : "text-warning hover:bg-warning/20",
                )}
                onClick={() => setSelectedExtra(null)}
              >
                Cancel
              </Button>
            </div>
          ) : undoNotice ? (
            <div
              data-testid="undo-notice"
              className={cn(
                "flex h-full w-full items-center justify-between gap-2 rounded-xl border px-3",
                sunlightMode
                  ? "border-2 border-black bg-white text-black"
                  : "border-border bg-muted/60 text-foreground",
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                <RotateCcw
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <p
                  className="line-clamp-2 min-w-0 text-xs leading-snug"
                  title={[
                    undoNotice.position,
                    undoNotice.players,
                    undoNotice.note,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  <span className="font-semibold">
                    {undoNotice.heading
                      ? `${undoNotice.heading} ${undoNotice.pending ? "being removed" : "removed"}: ${undoNotice.label}`
                      : `${undoNotice.pending ? "Removing ball" : "Ball removed"}${undoNotice.label ? `: ${getBallLabel(undoNotice.label)}` : ""}`}
                  </span>
                  {(undoNotice.position ||
                    undoNotice.players ||
                    undoNotice.note) && (
                    <span className="text-muted-foreground">
                      {" · "}
                      {[
                        undoNotice.position,
                        undoNotice.players,
                        undoNotice.note,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  )}
                </p>
              </div>
              {undoNotice.canRedo && !undoNotice.pending && onRedo && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onRedo}
                  disabled={disabled}
                  className="relative h-9 shrink-0 before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']"
                >
                  Restore ball
                </Button>
              )}
            </div>
          ) : isFreeHit ? (
            <p
              className={cn(
                "flex h-full w-full items-center rounded-xl border px-3 text-xs font-semibold",
                sunlightMode
                  ? "border-2 border-black bg-amber-400 font-bold text-black"
                  : "border-warning/50 bg-warning/15 text-warning dark:bg-warning/20",
              )}
            >
              Free hit: the batter can be out only run out or obstructing the
              field
            </p>
          ) : (
            <p className="px-1 text-xs text-muted-foreground">
              {lastBalls.length === 0
                ? "New over: waiting for the first ball"
                : "Tap a ball in the over above to correct it"}
            </p>
          )}
        </div>

        {/* The keys and the extras; More runs opens over them, so nothing
            below moves. */}
        <div className="relative flex flex-col gap-2 max-sm:flex-1 sm:gap-3.5">
          {/* Run keypad: 4 columns on phones (two rows that grow to fill the screen), one row from sm up */}
          <div
            className="grid grid-cols-4 gap-1.5 max-sm:flex-1 max-sm:auto-rows-fr sm:grid-cols-8 sm:gap-2.5"
            role="group"
            aria-label="Runs scored"
          >
            {RUN_BUTTONS.map((runs) => {
              const isFour = runs === 4;
              const isSix = runs === 6;
              const isFive = runs === 5;
              const isDot = runs === 0;
              const subLabel = getRunSubLabel(runs);
              // Byes need a run: 0 is not a bye.
              const noRun =
                isDot &&
                (selectedExtra === "bye" || selectedExtra === "leg_bye");
              return (
                <button
                  key={runs}
                  type="button"
                  disabled={disabled || noRun}
                  // Named by what the key shows ("4, Four"; with an extra
                  // armed, "1, 2 Wd"), so voice control can say it (S12).
                  aria-label={
                    subLabel
                      ? `${runs}, ${subLabel}`
                      : `${runs} run${runs === 1 ? "" : "s"}`
                  }
                  title={
                    isDot
                      ? "Dot ball (0)"
                      : isFour
                        ? "Four (4)"
                        : isSix
                          ? "Six (6)"
                          : `${runs} runs (${runs})`
                  }
                  className={cn(
                    "score-display flex min-h-11 select-none flex-col items-center justify-center overflow-hidden rounded-xl border-2 px-1 text-2xl max-sm:[@media(max-height:655px)]:text-xl max-sm:[@media(max-height:655px)]:leading-7 font-bold tabular-nums leading-none transition-colors active:opacity-80 disabled:opacity-50 sm:h-16 sm:min-h-14 sm:rounded-2xl sm:text-3xl sm:leading-9",
                    // An armed extra changes what every run button records.
                    selectedExtra &&
                      "ring-2 ring-extra/70 ring-offset-1 ring-offset-background",
                    sunlightMode
                      ? cn(
                          "border-2 font-bold shadow-none",
                          (isDot ||
                            runs === 1 ||
                            runs === 2 ||
                            runs === 3 ||
                            isFive) &&
                            "border-black bg-white text-black hover:bg-neutral-100",
                          isFour &&
                            "border-black bg-emerald-600 text-white hover:bg-emerald-700",
                          isSix &&
                            "border-black bg-purple-700 text-white hover:bg-purple-800",
                        )
                      : cn(
                          isDot &&
                            "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                          runs === 1 &&
                            "border-border bg-background text-foreground hover:bg-muted",
                          runs === 2 &&
                            "border-border bg-background text-foreground hover:bg-muted",
                          runs === 3 &&
                            "border-border bg-background text-foreground hover:bg-muted",
                          isFive &&
                            "border-border bg-background text-foreground hover:bg-muted",
                          isFour &&
                            "border-four bg-four text-four-foreground hover:bg-four/90",
                          isSix &&
                            "border-six bg-six text-six-foreground hover:bg-six/90",
                        ),
                  )}
                  onClick={() => handleRunClick(runs)}
                >
                  <span className="leading-none">{runs}</span>{" "}
                  {subLabel && (
                    <span
                      className={cn(
                        "mt-1 font-sans text-xs font-semibold leading-none max-sm:[@media(max-height:655px)]:mt-0.5",
                        sunlightMode
                          ? isFour || isSix
                            ? "text-white"
                            : "text-black"
                          : runs === 4
                            ? "text-four-foreground"
                            : runs === 6
                              ? "text-six-foreground"
                              : selectedExtra
                                ? "text-extra"
                                : "text-muted-foreground",
                      )}
                    >
                      {subLabel}
                    </span>
                  )}
                </button>
              );
            })}

            {/* More runs button */}
            <button
              type="button"
              disabled={disabled}
              aria-label="More, 7 to 13 runs"
              title="More run options (7, 8, 9, 10, 11, 12, 13, custom)"
              onClick={() => setShowMoreRuns((prev) => !prev)}
              className={cn(
                "score-display flex min-h-11 select-none flex-col items-center justify-center overflow-hidden rounded-xl border-2 px-1 tabular-nums leading-none transition-colors active:opacity-80 disabled:opacity-50 sm:h-16 sm:min-h-14 sm:rounded-2xl",
                sunlightMode
                  ? showMoreRuns
                    ? "border-2 border-black bg-black text-white shadow-none"
                    : "border-2 border-black bg-white text-black shadow-none hover:bg-neutral-100"
                  : showMoreRuns
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <span className="text-base font-semibold leading-none sm:text-lg sm:leading-7">
                More
              </span>{" "}
              <span className="mt-1 font-sans text-xs font-bold leading-none text-muted-foreground">
                7 to 13
              </span>
            </button>
          </div>

          {/* High runs (7 to 13+), over the keys and extras */}
          {showMoreRuns && (
            <div className="absolute inset-0 z-10 space-y-2.5 overflow-y-auto rounded-2xl border border-border bg-card p-3 shadow-float">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground">
                  More runs
                </span>
                <button
                  type="button"
                  onClick={() => setShowMoreRuns(false)}
                  className="-m-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                  title="Close more runs"
                  aria-label="Close more runs"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {[7, 8, 9, 10, 11, 12, 13].map((r) => (
                  <Button
                    key={r}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11 min-w-11 rounded-xl text-sm font-bold"
                    onClick={() => {
                      handleRunClick(r);
                      setShowMoreRuns(false);
                    }}
                  >
                    {r}
                  </Button>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const val = Number(customRunsInput);
                    if (!isNaN(val) && val >= 0) {
                      handleRunClick(val);
                      setCustomRunsInput("");
                      setShowMoreRuns(false);
                    }
                  }}
                  className="flex items-center gap-1.5"
                >
                  <Input
                    type="number"
                    min="0"
                    max="50"
                    value={customRunsInput}
                    onChange={(e) => setCustomRunsInput(e.target.value)}
                    placeholder="Custom..."
                    aria-label="Custom runs"
                    inputMode="numeric"
                    className="h-11 w-24 text-base font-bold"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    className="h-11 px-3 text-sm font-bold"
                    disabled={!customRunsInput}
                  >
                    Score
                  </Button>
                </form>
              </div>
            </div>
          )}

          {/* Extras: single row of toggles */}
          <div
            className="grid grid-cols-4 gap-1.5 sm:gap-2"
            role="group"
            aria-label="Extras"
          >
            {EXTRA_TYPES.map(({ type, label, activeClass }) => (
              <button
                key={type}
                type="button"
                onClick={() => handleExtraClick(type)}
                disabled={disabled}
                aria-pressed={selectedExtra === type}
                aria-label={label}
                className={cn(
                  "h-11 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 sm:rounded-xl",
                  sunlightMode
                    ? selectedExtra === type
                      ? "border-2 border-black bg-black font-bold text-white shadow-none"
                      : "border-2 border-black bg-white font-bold text-black shadow-none hover:bg-neutral-100"
                    : selectedExtra === type
                      ? `${activeClass} border-transparent font-bold`
                      : "border border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                <span aria-hidden="true">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Primary actions: Wicket + Undo, set apart from the extras above so
            a hurried tap does not land on Wide / No ball instead. On phones
            they stay at the bottom of the screen: a banner over the keypad
            (choose the bowler, the new batter, the result) pushed Undo off
            it, just when the last ball is looked at again. The negative
            margins take the card's padding, so nothing moves when there is
            room (`!`: the column's `space-y` sets a margin too). */}
        <div
          className={cn(
            "grid gap-2 border-t border-border/70 pt-2 sm:mt-1 sm:gap-3 sm:pt-3",
            "max-sm:sticky max-sm:bottom-[env(safe-area-inset-bottom)] max-sm:z-20 max-sm:-mx-2 max-sm:-mb-2! max-sm:rounded-b-xl max-sm:bg-card max-sm:px-2 max-sm:pb-2",
            onUndo ? "grid-cols-2" : "grid-cols-1",
          )}
          role="group"
          aria-label="Ball actions"
        >
          <Button
            variant="destructive"
            size="lg"
            className={cn(
              "h-11 gap-1.5 rounded-xl text-sm font-semibold sm:h-12 sm:gap-2 sm:rounded-2xl sm:text-sm",
              sunlightMode
                ? "border-2 border-black bg-red-600 font-bold text-white shadow-none hover:bg-red-700"
                : "",
            )}
            onClick={() => {
              hapticWicket();
              onWicket(selectedExtra);
              setSelectedExtra(null);
              setSelectedZone(null);
            }}
            disabled={disabled}
            aria-label="Wicket dismissal"
            title={
              isFreeHit
                ? "Wicket (W): free hit, run out or obstructing only"
                : "Wicket dismissal (W)"
            }
          >
            <span aria-hidden="true">
              Wicket<span className="hidden sm:inline"> (W)</span>
              {isFreeHit && (
                <span className="ml-1 text-xs font-bold tracking-normal text-destructive-foreground/85">
                  (free hit)
                </span>
              )}
            </span>
          </Button>

          {onUndo && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => {
                hapticUndo();
                // An armed extra (often a mis-tap) is taken back first.
                if (selectedExtra) {
                  setSelectedExtra(null);
                  return;
                }
                onUndo();
              }}
              disabled={selectedExtra ? false : (undoDisabled ?? disabled)}
              title={selectedExtra ? "Cancel the extra (Esc)" : "Undo last ball (U)"}
              aria-label={
                selectedExtra
                  ? `Cancel ${selectedExtra.replace("_", " ")}`
                  : "Undo last ball"
              }
              className={cn(
                "h-11 gap-1.5 rounded-xl border-2 px-2 text-sm font-semibold sm:h-12 sm:gap-2 sm:rounded-2xl sm:px-4 sm:text-sm",
                sunlightMode
                  ? "border-black bg-white text-black hover:bg-neutral-100"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span aria-hidden="true">
                {selectedExtra ? (
                  `Cancel ${EXTRA_TYPES.find((x) => x.type === selectedExtra)?.label.toLowerCase() ?? "extra"}`
                ) : (
                  <>
                    Undo<span className="hidden sm:inline"> (U)</span>
                  </>
                )}
              </span>
            </Button>
          )}
        </div>

        <p className="hidden text-center text-xs text-muted-foreground sm:block">
          Keys 0–6 score · . dot · W wicket · U undo · S swap · D/N/B/L extras ·
          ? help
        </p>

        {/* Wagon wheel shot-direction prompt */}
        <Dialog
          open={isWagonWheelModalOpen}
          onOpenChange={(open) => {
            // Closing via Esc/backdrop discards the pending delivery instead
            // of silently recording it — mis-taps must not corrupt the score.
            if (!open) handleCancelModal();
          }}
        >
          <DialogContent
            className="max-w-md rounded-3xl p-4 sm:p-6"
            // Focus the dialog, not its first sector (long off): a focused
            // sector looks picked, and nothing is picked until a tap.
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement | null)?.focus();
            }}
          >
            <DialogHeader>
              <div className="mx-auto flex items-center gap-2">
                <Compass className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <DialogTitle className="text-lg font-semibold">
                  Select shot direction
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs text-muted-foreground">
                Tap where the shot went. The delivery is recorded as soon as you
                tap.
              </DialogDescription>
            </DialogHeader>

            {/* Pending Delivery Badge */}
            {pendingScore && (
              <div className="flex items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 font-score text-sm font-semibold tabular-nums text-foreground">
                  {pendingScore.extraType && (
                    <span className="capitalize text-warning">
                      {pendingScore.extraType.replace("_", " ")} +
                    </span>
                  )}
                  <span>
                    {pendingScore.rawRuns === 0 && !pendingScore.extraType
                      ? "Dot Ball (0)"
                      : `${pendingScore.rawRuns} ${pendingScore.rawRuns === 1 ? "Run" : "Runs"}`}
                  </span>
                  {pendingScore.rawRuns === 4 && (
                    <span className="font-semibold text-success">
                      · Four
                    </span>
                  )}
                  {pendingScore.rawRuns === 6 && (
                    <span className="font-semibold text-six">
                      · Six
                    </span>
                  )}
                </span>
              </div>
            )}

            <div className="py-1">
              <WagonWheelSelector
                selectedZone={selectedZone}
                onSelectZone={(zone) => {
                  if (zone) {
                    setSelectedZone(zone);
                    handleConfirmScoreWithZone(zone);
                  }
                }}
              />
            </div>

            <DialogFooter className="flex flex-col-reverse items-center justify-between gap-2 sm:flex-row">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleCancelModal}
                className="text-muted-foreground hover:text-destructive"
              >
                Discard delivery
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleSkipZone}
                className="w-full sm:w-auto"
              >
                Skip (score without zone)
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Keyboard shortcuts sheet */}
        <Dialog open={showShortcutsHelp} onOpenChange={setShowShortcutsHelp}>
          <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6">
            <DialogHeader>
              <div className="flex items-center gap-2">
                <Keyboard className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                <DialogTitle className="text-lg font-semibold">
                  Keyboard shortcuts
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs text-muted-foreground">
                Score from the keyboard on desktop.
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-2 gap-2 py-2 text-xs">
              {[
                ["0 – 6 / .", "Score (Dot)", "outline"],
                ["W", "Wicket", "destructive"],
                ["D", "Wide Ball", "outline"],
                ["N", "No Ball", "outline"],
                ["B", "Bye", "outline"],
                ["L", "Leg Bye", "outline"],
                ["S", "Swap Strike", "outline"],
                ["E", "Edit Last Ball", "outline"],
                ["U", "Undo Ball", "outline"],
                ["Esc", "Clear Extra", "outline"],
              ].map(([key, label, variant]) => (
                <div
                  key={key}
                  className="flex items-center justify-between rounded-xl bg-muted/60 p-2.5 font-mono"
                >
                  <span className="font-bold">{key}</span>
                  <Badge
                    variant={variant as "outline" | "destructive"}
                    size="sm"
                    className="font-sans"
                  >
                    {label}
                  </Badge>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => setShowShortcutsHelp(false)}
                className="w-full"
              >
                Got it (press ? anytime)
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

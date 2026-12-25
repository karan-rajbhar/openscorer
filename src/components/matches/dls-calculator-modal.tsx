"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { CloudRain, Check } from "lucide-react";
import { targetAfterStop } from "~/lib/dls";
import { dlsRevisionFor, oversFromBalls, overWord } from "~/lib/cricket";
import { ASK_END, NOT_ENDED, parWords, type ParWords } from "~/lib/end-by-par";
import type { Match } from "~/lib/match-types";
import { getPendingCount } from "~/lib/offline-queue";
import { endMatchByPar, updateDlsTarget } from "~/app/matches/mutations";
import { toast } from "sonner";

interface DlsCalculatorModalProps {
  match: Match;
  canEdit?: boolean;
  triggerButton?: React.ReactNode;
  /** Opened from elsewhere (a menu): no trigger of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function DlsCalculatorModal({
  match,
  canEdit = false,
  triggerButton,
  open: openProp,
  onOpenChange,
}: DlsCalculatorModalProps) {
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : ownOpen;
  const setOpen = (next: boolean) => {
    if (controlled) onOpenChange?.(next);
    else setOwnOpen(next);
  };
  const [isApplying, setIsApplying] = useState(false);
  const [ask, confirmDialog] = useConfirm();

  // Pre-fill values from current match state
  const inn1 = match.innings?.find((i) => i.innings_number === 1);
  const inn2 = match.innings?.find((i) => i.innings_number === 2);
  const bpo =
    match.balls_per_over && match.balls_per_over > 0 ? match.balls_per_over : 6;
  const defaultOvers = match.overs_per_innings ?? 20;

  const [t1Runs, setT1Runs] = useState<number>(inn1?.total_runs ?? 150);
  const [t1Overs, setT1Overs] = useState<number>(defaultOvers);
  const [oversBowled, setOversBowled] = useState<string>(
    oversFromBalls(inn2?.total_balls ?? 0, bpo),
  );
  const [wicketsLost, setWicketsLost] = useState<number>(
    inn2?.total_wickets ?? 0,
  );
  const [t2Choice, setT2Overs] = useState<number>(
    Math.max(1, defaultOvers - 5),
  );

  const earlierRevision = dlsRevisionFor(match, 2);
  const {
    par: parScore,
    minOvers,
    overs: t2Overs,
    ...calculation
  } = targetAfterStop({
    team1Runs: t1Runs,
    oversPerSide: t1Overs,
    oversBowled,
    wicketsDown: wicketsLost,
    overs: t2Choice,
    ballsPerOver: bpo,
  });

  const handleApplyTarget = async () => {
    if (!inn2) {
      toast.error("The second innings has not started yet");
      return;
    }
    setIsApplying(true);
    try {
      const res = await updateDlsTarget(
        match.id,
        inn2.id,
        calculation.targetRuns,
        t2Overs,
      );
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(
          `Target revised to ${calculation.targetRuns} runs in ${t2Overs} ${overWord(t2Overs)}`,
        );
        setOpen(false);
      }
    } catch {
      toast.error("Could not revise the target");
    } finally {
      setIsApplying(false);
    }
  };

  // From the score, never from the fields: with another par typed in, none.
  const words = canEdit ? parWords(match) : null;
  const ending = words?.par === parScore ? words : null;

  const handleEndMatch = async ({ par, basis, result }: ParWords) => {
    const sure = await ask({
      title: ASK_END.title,
      description: `${result}. ${ASK_END.note}`,
      confirmLabel: ASK_END.yes,
      cancelLabel: "Not now",
    });
    if (!sure) return;
    // One of them may change who wins.
    if (getPendingCount(match.id) > 0) {
      toast.error(NOT_ENDED.waiting);
      return;
    }
    setIsApplying(true);
    try {
      const { error } = await endMatchByPar(match.id, par, basis);
      if (error) {
        toast.error(error);
      } else {
        toast.success(`Match ended: ${result}`);
        setOpen(false);
      }
    } catch {
      toast.error(NOT_ENDED.lost);
    } finally {
      setIsApplying(false);
    }
  };

  // DLS calculation only applies to in-progress (live), limited-overs matches
  if (match.status !== "live" || (match.overs_per_innings ?? 0) <= 0) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>
          {triggerButton ?? (
            <Button
              variant="outline"
              size="sm"
            >
              <CloudRain className="h-4 w-4 shrink-0 text-link" />
              <span className="hidden sm:inline">DLS calculator</span>
              <span className="sm:hidden">DLS</span>
            </Button>
          )}
        </DialogTrigger>
      )}
      {confirmDialog}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>DLS calculator</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Uses the DLS Standard Edition, the published table for matches
            without the DLS software, whose targets can differ. It covers one
            stoppage in the second innings, before the chase starts or during
            it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="dls-t1-runs" className="text-xs font-semibold">
                First innings runs
              </Label>
              <Input
                id="dls-t1-runs"
                name="t1Runs"
                type="number"
                inputMode="numeric"
                min={1}
                value={t1Runs}
                onChange={(e) => setT1Runs(Number(e.target.value) || 0)}
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="dls-t1-overs" className="text-xs font-semibold">
                Overs per side
              </Label>
              <Input
                id="dls-t1-overs"
                name="t1Overs"
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                value={t1Overs}
                onChange={(e) => setT1Overs(Number(e.target.value) || 20)}
                aria-describedby="dls-t1-overs-hint"
              />
            </div>
          </div>
          <p
            id="dls-t1-overs-hint"
            className="-mt-2 text-xs text-muted-foreground"
          >
            As scheduled at the start, even if the first innings was all out.
          </p>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold">
              When play stopped in the chase
            </legend>
            <div className="grid grid-cols-2 gap-4">
              <div className="min-w-0 space-y-1.5">
                <Label
                  htmlFor="dls-overs-bowled"
                  className="text-xs text-muted-foreground"
                >
                  Overs bowled
                </Label>
                <Input
                  id="dls-overs-bowled"
                  name="oversBowled"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.1}
                  value={oversBowled}
                  onChange={(e) => setOversBowled(e.target.value)}
                  aria-describedby="dls-stop-hint"
                  className="h-10 text-base sm:h-9 sm:text-xs"
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label
                  htmlFor="dls-wickets-lost"
                  className="text-xs text-muted-foreground"
                >
                  Wickets down
                </Label>
                <Input
                  id="dls-wickets-lost"
                  name="wicketsLost"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={9}
                  value={wicketsLost}
                  onChange={(e) => setWicketsLost(Number(e.target.value) || 0)}
                  className="h-10 text-base sm:h-9 sm:text-xs"
                />
              </div>
            </div>
            <p id="dls-stop-hint" className="text-xs text-muted-foreground">
              Leave both at 0 if the chase had not started.
            </p>
          </fieldset>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="dls-t2-overs" className="text-xs font-semibold">
                Second innings overs
              </Label>
              <span className="text-xs font-medium tabular-nums text-link">
                {t2Overs} {overWord(t2Overs)}
              </span>
            </div>
            <input
              id="dls-t2-overs"
              type="range"
              min={minOvers}
              max={t1Overs}
              value={t2Overs}
              onChange={(e) => setT2Overs(Number(e.target.value))}
              className="w-full accent-primary"
            />
          </div>

          <div className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-center">
            <p className="text-xs font-medium text-link">Revised target</p>
            <div className="mt-1 flex items-baseline justify-center gap-2">
              <span className="font-score text-4xl font-semibold tabular-nums text-foreground">
                {calculation.targetRuns}
              </span>
              <span className="text-sm text-muted-foreground">
                runs in {t2Overs} {overWord(t2Overs)}
              </span>
            </div>
            <p className="mt-3 border-t border-border/40 pt-2 text-xs tabular-nums text-muted-foreground">
              Resources: first innings {calculation.team1Resource}%, second
              innings {calculation.team2Resource}%
            </p>
          </div>

          {parScore !== null && !earlierRevision && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold">
                    Par score if play does not resume
                  </p>
                  <p className="text-xs text-muted-foreground">
                    The chasing side wins above par and ties on it.
                  </p>
                </div>
                <span className="font-score text-lg font-semibold tabular-nums text-foreground">
                  {parScore}
                </span>
              </div>
              {ending && (
                <>
                  <div className="space-y-1 wrap-anywhere">
                    <p className="text-sm font-semibold">{ending.result}</p>
                    <p className="text-xs text-muted-foreground">
                      {ending.why}
                    </p>
                    {ending.notes.map((note) => (
                      <p key={note} className="text-xs text-warning">
                        {note}
                      </p>
                    ))}
                  </div>
                  <Button
                    variant="outline"
                    className="min-h-11 w-full"
                    onClick={() => void handleEndMatch(ending)}
                    disabled={isApplying}
                  >
                    {ending.yes}
                  </Button>
                </>
              )}
            </div>
          )}

          {earlierRevision && (
            <p className="text-xs text-muted-foreground">
              This chase already has a revised target. The calculator covers a
              single stoppage, so a second revision has to be worked out by
              hand.
            </p>
          )}

          {canEdit && inn2 && (
            <Button
              className="h-11 min-h-[44px] w-full gap-2 text-sm font-semibold"
              onClick={() => void handleApplyTarget()}
              disabled={isApplying}
            >
              <Check className="h-4 w-4" />
              {isApplying
                ? "Revising the target…"
                : `Set target: ${calculation.targetRuns} runs in ${t2Overs} ${overWord(t2Overs)}`}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

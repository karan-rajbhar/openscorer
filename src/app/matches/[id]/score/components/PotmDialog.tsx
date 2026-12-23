"use client";

import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "~/components/ui/dialog";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Award, Check } from "lucide-react";
import { toast } from "sonner";
import { setPlayerOfTheMatch } from "~/app/matches/mutations";
import type { Match } from "~/lib/match-types";
import { potmChoices, type PotmOption } from "../after-match";

interface PotmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  matchId: string;
  players: PotmOption[];
  currentPotmId?: string | null;
  onSuccess?: (potmId: string) => void;
  match?: Match | null;
}

export function PotmDialog({
  open,
  onOpenChange,
  matchId,
  players,
  currentPotmId,
  onSuccess,
  match,
}: PotmDialogProps) {
  // The suggestion first, then by what they did in the match.
  const choices = useMemo(() => potmChoices(match, players), [match, players]);
  const topPerformer = choices.find((c) => c.suggested) ?? null;

  const [overridePlayerId, setOverridePlayerId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const selectedPlayerId =
    overridePlayerId ?? currentPotmId ?? topPerformer?.id ?? "";

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setOverridePlayerId(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSave = async () => {
    if (!selectedPlayerId) {
      toast.error("Please select a player");
      return;
    }

    setIsSaving(true);
    try {
      const res = await setPlayerOfTheMatch(matchId, selectedPlayerId);
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success("Player of the match saved");
        handleOpenChange(false);
        onSuccess?.(selectedPlayerId);
      }
    } catch (err) {
      console.error("Failed to save POTM:", err);
      toast.error("An unexpected error occurred");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAutoAward = async () => {
    const targetId = topPerformer?.id || choices[0]?.id;
    if (!targetId) {
      toast.error("No player performance data available to auto-award");
      return;
    }

    setOverridePlayerId(targetId);
    setIsSaving(true);
    try {
      const res = await setPlayerOfTheMatch(matchId, targetId);
      if (res.error) {
        toast.error(res.error);
      } else {
        const winnerName =
          topPerformer?.name || choices[0]?.name || "Player";
        toast.success(`Player of the match: ${winnerName}`);
        handleOpenChange(false);
        onSuccess?.(targetId);
      }
    } catch (err) {
      console.error("Failed to auto-award POTM:", err);
      toast.error("An unexpected error occurred");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-1.5 text-warning">
            <Award className="h-4 w-4" />
            <span className="text-xs font-semibold text-warning">
              Match honors
            </span>
          </div>
          <DialogTitle className="text-xl">
            Award player of the match
          </DialogTitle>
          <DialogDescription>
            {topPerformer
              ? `Standout performer calculated based on match impact. Confirm the automated recommendation or select another player.`
              : `Select the standout player of this fixture to be featured on scorecards and broadcast graphics.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-2 sm:max-h-[320px] sm:overflow-y-auto sm:pr-1">
          {choices.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No players available to award.
            </p>
          ) : (
            choices.map((p) => {
              const isSelected = selectedPlayerId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setOverridePlayerId(p.id)}
                  className={`flex w-full items-center justify-between rounded-lg border p-3 text-left transition-all ${
                    isSelected
                      ? "border-warning/80 bg-warning/10 text-foreground ring-1 ring-warning/50"
                      : "border-border text-foreground hover:bg-muted/50"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {/* The design system's avatar: a photo that does not load
                        shows the initials, not a broken image and its alt. */}
                    <Avatar name={p.name} src={p.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="truncate text-sm font-medium">{p.name}</p>
                        {p.suggested && (
                          <Badge variant="outline" size="sm">
                            Suggested
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="truncate">{p.teamName}</span>
                        {p.stats && (
                          <>
                            <span>•</span>
                            <span className="font-score tabular-nums text-foreground/80">
                              {p.stats}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {p.impactPoints > 0 && (
                      <span className="text-xs font-semibold tabular-nums text-warning">
                        {p.impactPoints} pts
                      </span>
                    )}
                    {isSelected && (
                      <Check className="h-5 w-5 shrink-0 text-warning" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between sm:items-center w-full">
          {topPerformer && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAutoAward}
              disabled={isSaving}
              className="text-xs"
            >
              Auto-award top performer
            </Button>
          )}
          <div className="flex gap-2 ml-auto">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={!selectedPlayerId || isSaving}
              className="bg-warning text-warning-foreground hover:bg-warning"
            >
              {isSaving ? "Awarding..." : "Confirm Award"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

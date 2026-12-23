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
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
} from "lucide-react";
import { evaluateQualification } from "~/lib/tournament-standings";

interface StandingsTeam {
  teamId: string;
  teamName: string;
  matchesPlayed: number;
  points: number;
  netRunRate: number;
  qualificationStatus?: string | null;
  /** Fixtures still to play (scheduled or live). */
  remainingMatches: number;
}

interface QualificationCalculatorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tournamentName: string;
  teams: StandingsTeam[];
}

export function QualificationCalculator({
  open,
  onOpenChange,
  tournamentName,
  teams,
}: QualificationCalculatorProps) {
  const [qualSpots, setQualSpots] = useState<number>(2);

  const teamScenarios = useMemo(() => {
    const data = teams.map((t) => ({
      ...t,
      maxPoints: t.points + t.remainingMatches * 2,
      /** What the organisers set, if they did. */
      set:
        t.qualificationStatus && t.qualificationStatus !== "in_contention"
          ? t.qualificationStatus
          : null,
    }));
    // A team they put out takes no place. The others play for those that are
    // left beside the ones they put through.
    const inIt = data.filter((t) => t.set !== "eliminated");
    const rest = inIt.filter((t) => t.set !== "qualified");
    const free = qualSpots - (inIt.length - rest.length);
    const cutoff = rest.map((t) => t.points).sort((a, b) => b - a)[free - 1];

    // Evaluate mathematical status
    const evalMap = evaluateQualification(
      inIt.map((d) => ({
        teamId: d.teamId,
        points: d.points,
        remainingMatches: d.remainingMatches,
        through: d.set === "qualified",
      })),
      qualSpots,
    );

    return data.map((t) => {
      const status = t.set ?? evalMap.get(t.teamId) ?? "in_contention";

      // What it needs, from the games it has left: never something it
      // cannot do (T4: a side with none left was told it "needs 1 win").
      const games = (n: number) => `${n} game${n === 1 ? "" : "s"}`;
      const wins = (n: number) => `${n} win${n === 1 ? "" : "s"}`;
      const left = t.remainingMatches;
      let conditionText = "";
      if (t.set) {
        conditionText = "Set by the organiser.";
      } else if (status === "qualified") {
        conditionText = `Top ${qualSpots} is certain.`;
      } else if (status === "eliminated") {
        conditionText = `Cannot reach the top ${qualSpots}.`;
      } else if (cutoff === undefined || cutoff > t.maxPoints) {
        // Only a place that the organisers have given could still be free.
        conditionText = left === 0 ? "No games left." : `${games(left)} left.`;
      } else {
        // In the top N only when every team on its points fits there: three
        // sides on 0 points are not all "in the top 2".
        const others = rest.filter((o) => o.teamId !== t.teamId);
        const above = others.filter((o) => o.points > t.points).length;
        const level = others.filter((o) => o.points === t.points).length;
        const clearlyIn = above + level < free;
        const levelAtCut = !clearlyIn && above < free;
        const winsNeeded = Math.ceil(Math.max(0, cutoff - t.points) / 2);
        conditionText =
          left === 0
            ? clearlyIn
              ? `No games left: in the top ${qualSpots} now, unless others catch up.`
              : "No games left and level on points with the cut: net run rate decides, unless others drop points."
            : clearlyIn
              ? `In the top ${qualSpots} now, with ${games(left)} left to stay there; net run rate may decide.`
              : levelAtCut
                ? `Level on points with others for the top ${qualSpots}, with ${games(left)} left; net run rate may decide.`
                : `Needs ${wins(winsNeeded)} from ${games(left)}; net run rate may decide.`;
      }

      return {
        ...t,
        status,
        conditionText,
      };
    });
  }, [teams, qualSpots]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl">Qualification calculator</DialogTitle>
          <DialogDescription>
            Qualification scenarios for{" "}
            {tournamentName}.
          </DialogDescription>
        </DialogHeader>

        {/* Qualification Spots Selector */}
        <div className="flex items-center justify-between rounded-lg border bg-muted/50 p-3">
          <span className="text-sm font-medium">
            Playoff spots
          </span>
          <div className="flex gap-2">
            {[2, 4].map((spots) => (
              <Button
                key={spots}
                variant={qualSpots === spots ? "default" : "outline"}
                size="sm"
                onClick={() => setQualSpots(spots)}
              >
                Top {spots}
              </Button>
            ))}
          </div>
        </div>

        {/* Team Scenarios Table */}
        <div className="space-y-2.5 py-1 sm:max-h-[380px] sm:overflow-y-auto sm:pr-1">
          {teamScenarios.map((team, idx) => {
            const isQ = team.status === "qualified";
            const isE = team.status === "eliminated";

            return (
              <div
                key={team.teamId}
                className={`rounded-lg border p-3.5 transition-all ${
                  isQ
                    ? "border-success/50 bg-success/5"
                    : isE
                      ? "border-destructive/40 bg-destructive/5 opacity-75"
                      : "border-border bg-card"
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-4 text-center text-xs font-semibold text-muted-foreground">
                      {idx + 1}
                    </span>
                    <span className="truncate text-sm font-semibold">
                      {team.teamName}
                    </span>
                  </div>
                  <div>
                    {isQ && (
                      <Badge variant="success">
                        <CheckCircle2 className="h-3 w-3" /> Qualified (Q)
                      </Badge>
                    )}
                    {isE && (
                      <Badge
                        variant="destructive"
                      >
                        <XCircle className="mr-1 h-3 w-3" /> Eliminated (E)
                      </Badge>
                    )}
                    {!isQ && !isE && (
                      <Badge
                        variant="secondary"
                      >
                        <HelpCircle className="mr-1 h-3 w-3" /> In contention
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Words in full (T4): "Played 2 · 2 games left · Most it
                    can reach: 8 points". */}
                <p className="my-2 rounded bg-muted/40 px-2.5 py-1.5 text-xs tabular-nums text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {team.points} points
                  </span>{" "}
                  · Played {team.matchesPlayed} ·{" "}
                  {team.remainingMatches === 1
                    ? "1 game left"
                    : `${team.remainingMatches} games left`}{" "}
                  · Most it can reach: {team.maxPoints} points
                </p>

                <p className="text-sm text-foreground">{team.conditionText}</p>
              </div>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

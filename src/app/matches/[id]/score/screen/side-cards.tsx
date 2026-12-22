"use client";

import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/utils";
import { UserPlus } from "lucide-react";
import type { LoadedScreen } from "./use-scoring-screen";

/** The batting side's bench and batting order (wide screens). */
export function BenchCard({ s }: { s: LoadedScreen }) {
  const { battingTeam, match, battingBench, isScorer, setShowAddPlayerDialog } =
    s;
  return (
    <>
      {/* Bench & Batting Order */}
      <Card className="rounded-xl border border-border bg-card shadow-sm">
        <CardContent className="space-y-3.5 p-4">
          <div className="flex items-center justify-between border-b border-border/50 pb-2">
            <h3 className="text-sm font-semibold">
              <span>{battingTeam?.name ?? "Batting team"} bench</span>
            </h3>
            <Badge variant="outline" size="sm">
              Inns {match.current_innings}
            </Badge>
          </div>

          {/* 2. Yet To Bat */}
          {battingBench.yetToBat.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Yet to bat ({battingBench.yetToBat.length})
              </p>
              <div className="flex flex-wrap gap-1">
                {battingBench.yetToBat.map((p) => (
                  <Badge
                    key={p.playerId}
                    variant="secondary"
                    size="sm"
                  >
                    {p.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* 3. Dismissed Batters */}
          {battingBench.dismissed.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Dismissed ({battingBench.dismissed.length})
              </p>
              <div className="space-y-1">
                {battingBench.dismissed.map((d) => (
                  <div
                    key={d.playerId}
                    className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-medium text-foreground">
                        {d.name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {d.dismissalType
                          ? d.dismissalType.replace("_", " ")
                          : "out"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="font-score text-xs font-bold tabular-nums">
                        {d.runs}
                      </span>
                      <span className="ml-1 text-xs text-muted-foreground">
                        ({d.balls})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isScorer && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 w-full"
              onClick={() => setShowAddPlayerDialog(true)}
            >
              <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Manage players
            </Button>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** This innings' bowling figures (wide screens). */
export function BowlingAttackCard({ s }: { s: LoadedScreen }) {
  const { bowlingSpells, bowlingTeam } = s;
  return (
    <>
      {/* Bowling Attack Spell Table */}
      {bowlingSpells.length > 0 && (
        <Card className="rounded-xl border border-border bg-card shadow-sm">
          <CardContent className="space-y-2.5 p-3.5 sm:p-4">
            <div className="flex items-center justify-between border-b border-border/50 pb-2">
              <h3 className="text-sm font-semibold">
                <span>{bowlingTeam?.name ?? "Bowling"} attack</span>
              </h3>
              <span className="text-xs font-semibold text-muted-foreground">
                O · M · R · W · Econ
              </span>
            </div>
            <div className="space-y-1.5">
              {bowlingSpells.map((sp) => (
                <div
                  key={sp.playerId}
                  className={cn(
                    "flex items-center justify-between rounded-xl border p-2 text-xs transition-colors",
                    sp.isCurrent
                      ? "border-foreground/30 bg-muted font-medium"
                      : "border-border/40 bg-muted/30",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium text-foreground">
                      {sp.name}
                      {sp.isCurrent && (
                        <span className="ml-1 text-muted-foreground">*</span>
                      )}
                    </span>
                  </div>
                  <div className="shrink-0 space-x-1.5 text-right font-score text-xs font-semibold tabular-nums text-foreground">
                    <span>{sp.overs}ov</span>
                    <span className="text-muted-foreground">{sp.maidens}m</span>
                    <span>{sp.runs}r</span>
                    <span className="font-bold text-destructive">
                      {sp.wickets}w
                    </span>
                    <span className="text-xs text-muted-foreground">
                      ({sp.econ})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}

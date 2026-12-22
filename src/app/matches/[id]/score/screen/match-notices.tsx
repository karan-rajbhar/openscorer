"use client";

import Link from "next/link";
import { Button } from "~/components/ui/button";
import { ClubSuggestionCard } from "~/components/matches/club-suggestion";
import { Loader2, Award, Play, Eye, Share2, Pencil } from "lucide-react";
import { oversFromBalls } from "~/lib/cricket";
import { LiveIndicator } from "~/components/matches/live-indicator";
import type { LoadedScreen } from "./use-scoring-screen";

/** Notices for a match not started, finished, or watched. */
export function MatchNotices({ s }: { s: LoadedScreen }) {
  const {
    match,
    setTossDialogDismissed,
    setShowPotmDialog,
    setShowFixMistake,
    isScorer,
    user,
    matchId,
    syncFromDb,
    matchShare,
    battingTeamPlayers,
    bowlingTeamPlayers,
  } = s;
  // The finished card's line: each side's total, then who was named best.
  const bpo = match.balls_per_over ?? 6;
  const totals = [...(match.innings ?? [])]
    .sort((a, b) => a.innings_number - b.innings_number)
    .map((inn) => {
      const team = inn.team_id === match.team2_id ? match.team2 : match.team1;
      return `${team.short_name || team.name} ${inn.total_runs ?? 0}/${inn.total_wickets ?? 0}${inn.declared ? "d" : ""} (${oversFromBalls(inn.total_balls ?? 0, bpo)})`;
    })
    .join(" · ");
  const potmName = match.player_of_the_match_id
    ? [...battingTeamPlayers, ...bowlingTeamPlayers].find(
        (p) => p.user_id === match.player_of_the_match_id,
      )?.user?.full_name ?? null
    : null;
  return (
    <>
      {match.status === "scheduled" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              Match scheduled: toss required
            </p>
            <p className="text-xs text-muted-foreground">
              Record the toss winner and their decision to start the match and
              enable scoring.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => setTossDialogDismissed(false)}
            className="font-medium"
          >
            <Play className="mr-1.5 h-4 w-4" /> Record toss & start
          </Button>
        </div>
      )}

      {match.status === "completed" && (
        // The result, the totals and the player of the match, then what a
        // scorer does next: share it (to WhatsApp, the moment it ends).
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="min-w-0">
            <p className="text-balance text-sm font-semibold">
              {match.result_description || "Match completed"}
            </p>
            {totals && (
              <p className="font-score text-xs tabular-nums text-muted-foreground">
                {totals}
              </p>
            )}
            {potmName && (
              <p className="text-xs text-muted-foreground">
                Player of the match: {potmName}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onPointerDown={matchShare.prepare}
              onClick={() => void matchShare.share()}
              disabled={matchShare.busy}
              className="font-medium max-sm:min-h-11"
            >
              {matchShare.busy ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Share2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
              )}
              Share result
            </Button>
            {isScorer && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowFixMistake(true)}
                className="font-medium max-sm:min-h-11"
              >
                <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Fix a mistake
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowPotmDialog(true)}
              className="font-medium max-sm:min-h-11"
            >
              <Award className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {match.player_of_the_match_id
                ? "Change player of the match"
                : "Choose player of the match"}
            </Button>
          </div>
        </div>
      )}
      {/* A finished match whose players play for the scorer's club. */}
      <ClubSuggestionCard
        match={match}
        isScorer={isScorer}
        onAdded={() => void syncFromDb()}
      />

      {!isScorer && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 sm:p-4">
          <div className="flex min-w-0 items-center gap-3">
            <Eye
              className="h-5 w-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold text-foreground sm:text-sm">
                  Spectator view
                </p>
                {match.status === "live" && <LiveIndicator />}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {user
                  ? "Only this match's scorers can score it."
                  : "Scorers invited to this match can sign in to score."}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!user ? (
              <Button size="sm" asChild>
                <Link href={`/auth/login?redirect=/matches/${matchId}/score`}>
                  Sign in to score
                </Link>
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              asChild
            >
              <Link href={`/matches/${matchId}`}>Match page</Link>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              asChild
            >
              <Link href={`/overlay/${matchId}`} target="_blank">
                Overlay
              </Link>
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { ListCard, ListRow } from "~/components/ds/list";
import { Button } from "~/components/ui/button";
import { ClubSuggestionCard } from "~/components/matches/club-suggestion";
import {
  Loader2,
  Award,
  CirclePlay,
  ListOrdered,
  Play,
  Eye,
  RotateCcw,
  Share2,
  Pencil,
} from "lucide-react";
import { LiveIndicator } from "~/components/matches/live-indicator";
import { formatMatchResult, rankPlayersByImpact } from "~/lib/cricket";
import { cn } from "~/lib/utils";
import { totalsLine } from "../after-match";
import { scorecardMatchOf } from "../scoring-views";
import { matchSidesOf } from "./match-sides";
import { useNextStep, type NextStep } from "./use-next-step";
import type { LoadedScreen } from "./use-scoring-screen";

const STEP_ICON = { match: CirclePlay, table: ListOrdered, again: RotateCcw };

/** What a scorer goes on to: a link, unless its note says what it waits for. */
function NextStepCard({ step }: { step: NextStep }) {
  const Icon = step.busy ? Loader2 : STEP_ICON[step.kind];
  return (
    <ListCard>
      <ListRow
        leading={
          <Icon
            className={cn(
              "h-5 w-5 shrink-0 text-muted-foreground",
              step.busy && "animate-spin",
            )}
            aria-hidden="true"
          />
        }
        title={
          <span className="whitespace-normal wrap-anywhere">{step.title}</span>
        }
        subtitle={
          step.note && (
            <span className="block whitespace-normal wrap-anywhere">
              {step.note}
            </span>
          )
        }
        href={step.path ?? undefined}
        onClick={step.retry}
      />
    </ListCard>
  );
}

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
  const step = useNextStep(s);
  // The finished card's line: each side's total, then who was named best.
  const totals = totalsLine(match);
  const potm = match.player_of_the_match_id;
  const potmName = potm
    ? ([...battingTeamPlayers, ...bowlingTeamPlayers].find((p) => p.user_id === potm)?.user?.full_name ??
      // A new id the squads here do not have yet (`potmChoices`).
      rankPlayersByImpact(match).find((p) => p.playerId === potm)?.playerName)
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
              {formatMatchResult(match)}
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
      {step && <NextStepCard step={step} />}
      {/* A finished match whose players play for the scorer's club: told by
          the squads, which this screen's match comes without. */}
      <ClubSuggestionCard
        match={scorecardMatchOf(match, matchSidesOf(s).sides)}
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

"use client";

import Link from "next/link";
import { Button } from "~/components/ui/button";
import { buttonVariants as dsButtonVariants } from "~/components/ds/button";
import { ScreenWash } from "~/components/ds/screen";
import { ScoringViewSwitch } from "../components/ScoringViews";
import { cn } from "~/lib/utils";
import { ChevronLeft, AlertCircle, RefreshCw } from "lucide-react";
import type { LoadedScreen } from "./use-scoring-screen";
import { MatchToolsMenu } from "./match-tools-menu";

/**
 * The top bar, as on the other detail screens (`ScreenBar`): the round back
 * button, Score / Scorecard / Balls where the title was, and Match tools.
 * Who bats, the innings and the save status are on the score card's top
 * line (docs/scoring-screen-ux.md). The screen's one h1 is for screen
 * readers; Match tools is titled with the match.
 */
export function ScoringBar({ s }: { s: LoadedScreen }) {
  const { sunlightMode, match } = s;
  const title = `${match.team1.short_name || match.team1.name} vs ${
    match.team2.short_name || match.team2.name
  }`;
  const bar = (
    <div className="mx-auto flex w-full max-w-6xl items-center gap-2 px-2.5 pb-1 pt-[max(0.25rem,env(safe-area-inset-top))] sm:px-4 sm:pb-1.5 sm:pt-2">
      <h1 className="sr-only">Scoring {title}</h1>
      <Link
        href={`/matches/${match.id}`}
        aria-label="Exit scoring and return to match details"
        title="Exit scoring"
        className={cn(
          dsButtonVariants({ variant: "surface", size: "icon" }),
          "shrink-0",
          sunlightMode && "border-2 border-black bg-white text-black",
        )}
      >
        <ChevronLeft />
      </Link>
      <ScoringViewSwitch
        sunlight={sunlightMode}
        className="min-w-0 flex-1 sm:mx-auto sm:max-w-md"
      />
      <MatchToolsMenu s={s} />
    </div>
  );
  return (
    <header
      className={cn(
        "shrink-0",
        sunlightMode && "border-b-2 border-black bg-white",
      )}
    >
      {sunlightMode ? bar : <ScreenWash>{bar}</ScreenWash>}
    </header>
  );
}

/** Offline / unsynced actions banner, and the actions the server refused. */
export function SyncBanner({ s }: { s: LoadedScreen }) {
  const {
    isOffline,
    pendingCount,
    syncStuck,
    deadLetterCount,
    isProcessing,
    flushOfflineQueue,
    refusedHead,
    refusedHeadText,
    setConfirmSkip,
    setShowUnsaved,
  } = s;
  const changes = (n: number) => `${n} change${n === 1 ? "" : "s"}`;
  return (
    <>
      {/* Offline Alert & Sync Banner (not for instant saves in progress) */}
      {(isOffline || (pendingCount > 0 && syncStuck)) && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs font-medium sm:px-6",
            isOffline
              ? "border-warning/40 bg-warning/10 text-warning dark:bg-warning/20"
              : "border-primary/40 bg-primary/10 text-primary dark:bg-primary/20",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                "h-2 w-2 shrink-0 rounded-full",
                isOffline ? "bg-warning" : "bg-primary",
              )}
              aria-hidden="true"
            />
            <span>
              {isOffline ? (
                <>
                  <strong className="font-semibold">Offline:</strong> keep
                  scoring.{" "}
                  {pendingCount > 0
                    ? `${changes(pendingCount)} kept on this device, sent when you are back online.`
                    : "Changes are kept on this device."}
                </>
              ) : refusedHead ? (
                <>
                  <strong className="font-semibold">Not saved:</strong> the
                  server refused “{refusedHeadText}”
                  {refusedHead.lastError ? ` (${refusedHead.lastError})` : ""}.
                  {pendingCount > 1
                    ? ` ${changes(pendingCount - 1)} after it wait${pendingCount - 1 === 1 ? "s" : ""}.`
                    : ""}
                </>
              ) : (
                <>
                  <strong className="font-semibold">Not saved yet:</strong>{" "}
                  {changes(pendingCount)} kept on this device. No answer from
                  the server; they are sent again shortly.
                </>
              )}
            </span>
          </div>
          {!isOffline && pendingCount > 0 && (
            <div className="flex items-center gap-2">
              {/* Only an action the server refused may be dropped: one that
                  went unanswered may yet be saved. */}
              {refusedHead && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={isProcessing}
                  onClick={() => setConfirmSkip(true)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  Discard it
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={isProcessing}
                onClick={() => flushOfflineQueue()}
                className="gap-1"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", isProcessing && "animate-spin")}
                  aria-hidden="true"
                />
                {isProcessing ? "Sending…" : "Send now"}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Lasting until reviewed: what the server refused */}
      {deadLetterCount > 0 && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive sm:px-6"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {deadLetterCount === 1
                ? "1 action not saved"
                : `${deadLetterCount} actions not saved`}
              : not on the scorecard.
            </span>
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowUnsaved(true)}
            className="shrink-0"
          >
            Review
          </Button>
        </div>
      )}
    </>
  );
}

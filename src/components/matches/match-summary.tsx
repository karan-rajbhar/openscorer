"use client";

import { useMemo, useState } from "react";
import type * as React from "react";
import {
  ChevronRight,
  Coins,
  Flag,
  Target,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { TeamCrest } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { Columns } from "~/components/ds/columns";
import { PlayerAwardRow } from "~/components/ds/player-award";
import { Chip } from "~/components/ds/chip";
import { ListCard, ListRow } from "~/components/ds/list";
import { Abbr, BestFigures } from "~/components/ds/scorecard";
import type { MatchCreator } from "~/lib/match-share-server";
import type { Match } from "~/lib/match-types";
import {
  formatDecimalOvers,
  formatFowOvers,
  formatHowOut,
  inningsInPlay,
  isCaughtAndBowled,
  tossSentence,
} from "~/lib/cricket";
import { inningsBestOf, type InningsBest } from "~/lib/innings-best";
import type { ReportInnings } from "~/lib/match-report";
import { playerHrefOf } from "~/lib/player-href";
import { playerAwardOf } from "~/lib/player-award";
import { bestStandOf } from "~/lib/stands";
import { cn } from "~/lib/utils";
import { MatchDetails } from "./match-details";
import { MatchLivePanel } from "./match-live-panel";
import { teamRef } from "./match-hero";

interface MatchSummaryProps {
  match: Match;
  /** Who made it, for the match's details. */
  creator?: MatchCreator | null;
  /** The sides' past meetings, before the start. */
  headToHead?: React.ReactNode;
  /** Opens the Scorecard at an innings. */
  onInnings?: (id: string) => void;
}

type Moment = {
  id: string;
  label: string;
  title: string;
  description?: string;
  icon: React.ReactNode;
};

/** Toss, fifties and hundreds, three-wicket hauls, wickets, innings ends. */
function keyMomentsOf(match: Match): Moment[] {
  const moments: Moment[] = [];
  const teamOf = (id: string) =>
    id === match.team1_id ? match.team1 : match.team2;

  if (match.toss_winner_team_id) {
    const winner =
      match.toss_winner_team_id === match.team1_id
        ? match.team1
        : match.toss_winner_team_id === match.team2_id
          ? match.team2
          : null;
    if (winner) {
      moments.push({
        id: "toss",
        label: "Toss",
        title: tossSentence(winner.name, match.toss_decision),
        icon: <Coins className="h-4 w-4 text-warning" />,
      });
    }
  }

  [...(match.innings ?? [])]
    .sort((a, b) => a.innings_number - b.innings_number)
    .forEach((inn) => {
      const team = teamOf(inn.team_id);
      [...(inn.fall_of_wickets ?? [])]
        .sort((x, y) => x.overs_at_fall - y.overs_at_fall)
        .forEach((fow) => {
          const howOut = formatHowOut(
            true,
            fow.dismissal_type,
            fow.bowler?.full_name,
            fow.fielder?.full_name,
            isCaughtAndBowled(
              fow.dismissal_type,
              fow.fielder_id,
              fow.bowler_id,
            ),
          );
          moments.push({
            id: `fow-${fow.id}`,
            label: `Over ${formatFowOvers(fow.overs_at_fall, match.balls_per_over ?? 6)}`,
            title: `${fow.batsman?.full_name ?? "Batter"} ${howOut}`,
            description: `${fow.runs_at_fall}/${fow.wicket_number}`,
            icon: <XCircle className="h-4 w-4 text-wicket" />,
          });
        });
      inn.batting_performances?.forEach((bp) => {
        if (bp.runs_scored >= 50) {
          moments.push({
            id: `milestone-${bp.id}`,
            label: bp.runs_scored >= 100 ? "Hundred" : "Fifty",
            title: `${bp.user?.full_name ?? "Batter"} ${bp.runs_scored}${bp.is_out ? "" : "*"} (${bp.balls_faced})`,
            description: `${bp.fours} fours, ${bp.sixes} sixes for ${team.name}`,
            icon: <TrendingUp className="h-4 w-4 text-success" />,
          });
        }
      });
      inn.bowling_performances?.forEach((bp) => {
        if (bp.wickets_taken >= 3) {
          moments.push({
            id: `bowl-${bp.id}`,
            label: `${bp.wickets_taken} wickets`,
            title: `${bp.user?.full_name ?? "Bowler"} ${bp.wickets_taken}/${bp.runs_conceded}`,
            description: `in ${formatDecimalOvers(bp.overs_bowled)} overs`,
            icon: <Target className="h-4 w-4 text-link" />,
          });
        }
      });
      if (inn.is_completed) {
        moments.push({
          id: `inn-end-${inn.id}`,
          label: `Innings ${inn.innings_number}`,
          title: `${team.name} ${inn.total_runs}/${inn.total_wickets}`,
          description: `${formatDecimalOvers(inn.total_overs)} overs`,
          icon: <Flag className="h-4 w-4 text-muted-foreground" />,
        });
      }
    });
  return moments;
}

/**
 * An innings by those who did most in it: its side and score, the best
 * batters and bowlers with every figure the Scorecard has of them, in its
 * columns, and the way there. A super over is only its score.
 */
export function InningsSummaryCard({
  best,
  stand,
  onFull,
}: {
  best: Omit<InningsBest, "inn"> & {
    inn: Pick<ReportInnings, "score" | "overs" | "runRate" | "extras">;
  };
  /** Its best partnership. */
  stand?: { runs: number; balls: number };
  onFull?: () => void;
}) {
  const { inn, team, which, won, extra } = best;
  const linked = <T extends { userId: string | null }>(row: T) => ({
    ...row,
    href: playerHrefOf(row.userId),
  });
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <TeamCrest {...teamRef(team)} size="sm" />
        <div className="min-w-0 flex-1">
          {/* The side's name heads its card (h3 under the tab's h2, M11). */}
          <h3 className="line-clamp-2 text-base font-semibold leading-snug text-foreground">
            {team.name}
          </h3>
          {(which || won) && (
            <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              {which}
              {won && (
                <Chip tone="success" size="sm">
                  Won
                </Chip>
              )}
            </p>
          )}
        </div>
        <p className="shrink-0 text-right font-score tabular-nums">
          <span className="block text-xl font-semibold leading-none text-foreground">
            {inn.score}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {inn.overs} ov
            {/* Below 360px the side's name has its room. */}
            {!extra && (
              <span className="max-[359px]:hidden">
                {" · "}
                <Abbr short="RR" full="Run rate" /> {inn.runRate}
              </span>
            )}
          </span>
        </p>
      </div>
      {!extra && (
        <>
          <BestFigures
            batters={best.batters.map((b) => ({
              ...linked(b),
              dismissal: b.dismissalShort,
            }))}
            bowlers={best.bowlers.map(linked)}
            className="border-t border-border"
          />
          <div className="flex min-h-11 items-center justify-between gap-3 border-t border-border px-4">
            <p className="flex min-w-0 flex-wrap gap-x-3 font-score text-xs tabular-nums text-muted-foreground">
              <span>Extras {inn.extras.total}</span>
              {stand && (
                <span>
                  Best stand {stand.runs} ({stand.balls})
                </span>
              )}
            </p>
            {onFull && (
              <Button
                variant="link"
                size="sm"
                className="min-h-11 shrink-0 gap-1"
                aria-label={["Full scorecard", team.name, which]
                  .filter(Boolean)
                  .join(", ")}
                onClick={onFull}
              >
                Full scorecard
                <ChevronRight aria-hidden="true" />
              </Button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

/** Key moments a phone shows before "Show all". */
const PHONE_MOMENTS = 5;

function KeyMoments({
  moments,
  finished,
  showAll,
  onShowAll,
}: {
  moments: Moment[];
  /** Over (a result, or abandoned): nothing more is coming. */
  finished: boolean;
  /**
   * Kept by the tab: the list moves to another place in it when an innings
   * ends or the window gets wider, and would fold up again.
   */
  showAll: boolean;
  onShowAll: () => void;
}) {
  const cut = !showAll && moments.length > PHONE_MOMENTS;
  return (
    <section aria-labelledby="key-moments" className="space-y-3">
      <h3 id="key-moments" className="text-base font-semibold text-foreground">
        Key moments
      </h3>
      {moments.length === 0 ? (
        <p className="rounded-xl bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
          {finished
            ? "No toss, wickets or milestones were recorded for this match."
            : "The toss, wickets and milestones appear here as the match goes on."}
        </p>
      ) : (
        <ListCard>
          {moments.map((m, i) => (
            <ListRow
              key={m.id}
              className={cn(
                "[contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]",
                cut && i >= PHONE_MOMENTS && "max-md:hidden",
              )}
              leading={
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                  {m.icon}
                </span>
              }
              title={<span className="whitespace-normal">{m.title}</span>}
              subtitle={m.description}
              trailing={
                <span className="text-xs text-muted-foreground">{m.label}</span>
              }
            />
          ))}
        </ListCard>
      )}
      {cut && (
        <Button
          variant="soft"
          size="sm"
          className="min-h-11 w-full md:hidden"
          onClick={onShowAll}
        >
          Show all {moments.length} moments
        </Button>
      )}
    </section>
  );
}

/**
 * The Summary tab. A finished match opens on the player of the match, one in
 * play on the live panel (crease, bowler, this over, rates). Then each
 * innings that is over, by those who did most in it. Key moments follow,
 * once there can be any, then the match's details. The result is in the
 * hero above.
 */
export function MatchSummary({
  match,
  creator,
  headToHead,
  onInnings,
}: MatchSummaryProps) {
  const moments = useMemo(() => keyMomentsOf(match), [match]);
  const [showAll, setShowAll] = useState(false);
  // An innings in play (not a break between innings).
  const live =
    match.status === "live" &&
    (match.innings ?? []).some((i) => !i.is_completed);
  // The one in play is the live panel's.
  const innings = inningsBestOf(match).flatMap((best) => {
    const { id } = best.inn;
    const stored = match.innings!.find((i) => i.id === id)!;
    if (inningsInPlay(match, stored)) return [];
    return {
      id,
      node: (
        <InningsSummaryCard
          best={best}
          stand={bestStandOf(stored, false)}
          onFull={onInnings && (() => onInnings(id))}
        />
      ),
    };
  });
  const award = match.status === "completed" ? playerAwardOf(match) : null;

  const over = ["completed", "abandoned", "cancelled"].includes(match.status);
  // The latest first, live or over: a phone shows five, and they are the
  // ones that decided it (oldest first, a finished match showed the toss and
  // the first innings, the chase behind "Show all"). Before the start,
  // nothing to say.
  const keyMoments = (match.status !== "scheduled" || moments.length > 0) && {
    id: "moments",
    node: (
      <KeyMoments
        moments={[...moments].reverse()}
        finished={over}
        showAll={showAll}
        onShowAll={() => setShowAll(true)}
      />
    ),
  };
  // Before the start they are what the page is for.
  const details = {
    id: "details",
    aside: match.status !== "scheduled",
    node: <MatchDetails match={match} creator={creator} />,
  };

  if (live)
    return (
      <MatchLivePanel
        match={match}
        below={[...innings, keyMoments, details]}
      />
    );
  return (
    <Columns
      items={[
        award && {
          id: "award",
          aside: true,
          node: (
            // Not the page's width: the figures stay beside the name (M19).
            <PlayerAwardRow
              award={award}
              href={playerHrefOf(award.userId)}
              className="md:max-w-md"
            />
          ),
        },
        ...innings,
        keyMoments,
        details,
        headToHead ? { id: "h2h", aside: true, node: headToHead } : null,
      ]}
    />
  );
}

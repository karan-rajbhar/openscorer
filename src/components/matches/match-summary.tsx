"use client";

import { lastMainInningsOf } from "~/lib/multi-innings";
import { useMemo, useState } from "react";
import type * as React from "react";
import { Coins, Flag, Target, TrendingUp, XCircle } from "lucide-react";
import { TeamCrest } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { Columns } from "~/components/ds/columns";
import { PlayerAwardRow } from "~/components/ds/player-award";
import { PlayerLink } from "~/components/ds/player-link";
import { Chip } from "~/components/ds/chip";
import { ListCard, ListRow } from "~/components/ds/list";
import { RankList } from "~/components/ds/standings";
import type { MatchCreator } from "~/lib/match-share-server";
import type { Match } from "~/lib/match-types";
import {
  formatBowlerOvers,
  formatDecimalOvers,
  formatFowOvers,
  formatHowOut,
  isCaughtAndBowled,
  sidesInBattingOrder,
  tossSentence,
} from "~/lib/cricket";
import { playerHrefOf } from "~/lib/player-href";
import { playerAwardOf } from "~/lib/player-award";
import { buildExportSummary, type ExportTeamStats } from "~/lib/match-report";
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

type Figure = {
  name: string;
  href?: string;
  fig: string;
  sub: string;
  strong: boolean;
};

/**
 * One column of an innings' card. Its title is for screen readers: on the
 * card, a batter's "36* (11)" and a bowler's "2/21 (3.0)" say which is which,
 * and the row saves the space.
 */
function FigureColumn({ title, rows }: { title: string; rows: Figure[] }) {
  return (
    <div className="min-w-0">
      <h4 className="sr-only">{title}</h4>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No figures yet</p>
      ) : (
        <ol>
          {rows.map((r) => (
            <li
              key={r.name}
              className="relative flex items-baseline gap-2 border-t border-border py-2 first:border-t-0 max-md:flex-wrap max-md:gap-x-1.5 max-md:gap-y-0 max-md:py-1.5"
            >
              {/* Half a phone's width: the name on its own line, not cut. */}
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground max-md:basis-full">
                <PlayerLink name={r.name} href={r.href} stretch />
              </span>
              <span
                className={cn(
                  "font-score text-base font-semibold tabular-nums",
                  r.strong ? "text-link" : "text-foreground",
                )}
              >
                {r.fig}
              </span>
              <span className="w-12 shrink-0 text-right font-score text-xs tabular-nums text-muted-foreground max-md:w-auto">
                {r.sub}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * One innings as on the share-summary image and a scorecard: the batting
 * side's crest, name and score, then its top three batters beside the
 * bowlers who bowled at them, named as the other side's. Before a side bats
 * it is just the header.
 */
export function InningsSummaryCard({
  team,
  stats,
  won,
}: {
  team: Parameters<typeof teamRef>[0];
  stats: ExportTeamStats;
  won: boolean;
}) {
  // "178/5 (20.0)": the score large, the overs under it.
  const [score, overs] = stats.scoreLine.replace(")", "").split(" (");
  const played = stats.batters.length > 0 || stats.bowlers.length > 0;
  return (
    <Card className="@container overflow-hidden">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <TeamCrest {...teamRef(team)} size="sm" />
        <div className="min-w-0 flex-1">
          {/* The side's name heads its card (h3 under the tab's h2, M11). */}
          <h3 className="line-clamp-2 text-base font-semibold leading-snug text-foreground">
            {team.name}
          </h3>
          {won && (
            <Chip tone="success" size="sm" className="mt-1">
              Won
            </Chip>
          )}
        </div>
        <span className="shrink-0 text-right font-score tabular-nums">
          <span
            className={cn(
              "block leading-none",
              overs
                ? "text-xl font-semibold text-foreground"
                : "font-sans text-sm text-muted-foreground",
            )}
          >
            {score}
          </span>
          {overs && (
            <span className="mt-1 block text-xs text-muted-foreground">
              {overs} ov
            </span>
          )}
        </span>
      </div>
      {played && (
        <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-1 md:gap-4 md:@md:grid-cols-2">
          <FigureColumn
            title="Top batters"
            rows={stats.batters.map((b) => ({
              name: b.name,
              href: playerHrefOf(b.userId),
              fig: `${b.runs}${b.notOut ? "*" : ""}`,
              sub: `(${b.balls})`,
              strong: b.runs >= 50,
            }))}
          />
          <FigureColumn
            title={`Bowling for ${stats.bowlingSide}`}
            rows={stats.bowlers.map((b) => ({
              name: b.name,
              href: playerHrefOf(b.userId),
              fig: `${b.wickets}/${b.runs}`,
              sub: `(${b.overs})`,
              strong: b.wickets >= 3,
            }))}
          />
        </div>
      )}
    </Card>
  );
}

/** Both innings in batting order, as on the share-summary image. */
function InningsSummaries({ match }: { match: Match }) {
  const summary = buildExportSummary(match, "");
  const [first, second] = sidesInBattingOrder(match);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <InningsSummaryCard
        team={first.team}
        stats={summary.team1}
        won={match.winning_team_id === first.team.id}
      />
      <InningsSummaryCard
        team={second.team}
        stats={summary.team2}
        won={match.winning_team_id === second.team.id}
      />
    </div>
  );
}

/** A filter keeping each player's first row (rows sorted best first). */
function firstOfEachPlayer() {
  const seen = new Set<string>();
  return ({ b }: { b: { user_id: string } }) => {
    if (seen.has(b.user_id)) return false;
    seen.add(b.user_id);
    return true;
  };
}

/** The match's three best batters and bowlers across the main innings. */
function BestPerformers({ match }: { match: Match }) {
  const bpo =
    match.balls_per_over && match.balls_per_over > 0 ? match.balls_per_over : 6;
  const main = (match.innings ?? []).filter(
    (i) => i.innings_number <= lastMainInningsOf(match),
  );
  const teamName = (id: string) =>
    id === match.team1_id ? match.team1.name : match.team2.name;
  const other = (id: string) =>
    id === match.team1_id ? match.team2_id : match.team1_id;

  const batters = main
    .flatMap((inn) =>
      (inn.batting_performances ?? []).map((b) => ({ b, team: inn.team_id })),
    )
    .filter(({ b }) => b.runs_scored > 0)
    .sort((x, y) => y.b.runs_scored - x.b.runs_scored)
    // A Test's player once, with their best innings.
    .filter(firstOfEachPlayer())
    .slice(0, 3)
    .map(({ b, team }) => ({
      name: b.user?.full_name ?? "Batter",
      href: playerHrefOf(b.user_id),
      avatarUrl: b.user?.avatar_url,
      team: teamName(team),
      value: `${b.runs_scored}${b.is_out ? "" : "*"}`,
      detail: `${b.balls_faced} balls`,
    }));
  const bowlers = main
    .flatMap((inn) =>
      (inn.bowling_performances ?? []).map((b) => ({
        b,
        team: other(inn.team_id),
      })),
    )
    .filter(({ b }) => b.wickets_taken > 0)
    .sort(
      (x, y) =>
        y.b.wickets_taken - x.b.wickets_taken ||
        x.b.runs_conceded - y.b.runs_conceded,
    )
    .filter(firstOfEachPlayer())
    .slice(0, 3)
    .map(({ b, team }) => ({
      name: b.user?.full_name ?? "Bowler",
      href: playerHrefOf(b.user_id),
      avatarUrl: b.user?.avatar_url,
      team: teamName(team),
      value: `${b.wickets_taken}/${b.runs_conceded}`,
      detail: `${formatBowlerOvers(b, bpo)} ov`,
    }));

  if (batters.length === 0 && bowlers.length === 0) return null;
  // Not on phones: each side's card above already names them.
  return (
    <div className="@container max-md:hidden">
      <div className="grid gap-4 @lg:grid-cols-2">
        {batters.length > 0 && (
          <RankList title="Top batters" unit="Runs" rows={batters} />
        )}
        {bowlers.length > 0 && (
          <RankList title="Top bowlers" unit="Wickets" rows={bowlers} />
        )}
      </div>
    </div>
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
 * The Summary tab. A finished match opens on the player of the match. While
 * an innings is in play it is the live panel (crease, bowler, this over,
 * rates); otherwise each innings as on the share-summary image (its batters
 * with the bowlers who bowled at them), then the match's best batters and
 * bowlers. Key moments follow, once there can be any, then the match's
 * details. The result is in the hero above.
 */
export function MatchSummary({
  match,
  creator,
  headToHead,
}: MatchSummaryProps) {
  const moments = useMemo(() => keyMomentsOf(match), [match]);
  const [showAll, setShowAll] = useState(false);
  // An innings in play (not a break between innings).
  const live =
    match.status === "live" &&
    (match.innings ?? []).some((i) => !i.is_completed);
  const innings = [...(match.innings ?? [])]
    .filter((i) => i.innings_number <= lastMainInningsOf(match))
    .sort((a, b) => a.innings_number - b.innings_number);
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
    return <MatchLivePanel match={match} below={[keyMoments, details]} />;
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
        innings.length > 0 && {
          id: "innings",
          node: <InningsSummaries match={match} />,
        },
        innings.length > 0 && {
          id: "best",
          aside: true,
          node: <BestPerformers match={match} />,
        },
        keyMoments,
        details,
        headToHead ? { id: "h2h", aside: true, node: headToHead } : null,
      ]}
    />
  );
}

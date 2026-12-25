"use client";

import type * as React from "react";
import { wicketsOfInnings } from "~/app/matches/[id]/score/innings-notice";
import { Card } from "~/components/ds/card";
import { Columns } from "~/components/ds/columns";
import { OverStrip, type BallKind } from "~/components/ds/ball";
import {
  CreaseTable,
  type BatterFigures,
  type BowlerFigures,
} from "~/components/ds/scorecard";
import {
  bowlerEconomy,
  deliveryLabelKind,
  dismissalText,
  dlsRevisionFor,
  formatBowlerOvers,
  formatFowOvers,
  inningsBalls,
  inningsOvers,
  overWord,
  runRate,
  requiredRunRate,
  strikeRate,
  teamName,
} from "~/lib/cricket";
import { creaseOrder } from "~/lib/crease-order";
import { playerHrefOf } from "~/lib/player-href";
import { useLiveState } from "~/lib/hooks/useLiveState";
import { winPredictorFromLive } from "~/lib/win-predictor";
import { isTwoInningsMatch, leadOf } from "~/lib/multi-innings";
import type { Innings, Match } from "~/lib/match-types";
import { cn } from "~/lib/utils";

/** A ball of `live_state.this_over_balls` ("1", "W+3", "wd", "rh") as a chip. */
export function overBallChip(token: string): { kind: BallKind; label: string } {
  const kind = deliveryLabelKind(token);
  return { kind: kind === "event" ? "dot" : kind, label: token };
}

function Figure({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-score text-xl font-semibold tabular-nums leading-none text-foreground">
        {value}
        {detail && (
          <span className="ml-1 text-xs font-normal text-muted-foreground">
            {detail}
          </span>
        )}
      </dd>
    </div>
  );
}

/** The innings in progress: the open one, else the latest. */
function currentInningsOf(match: Match): Innings | undefined {
  const all = [...(match.innings ?? [])].sort(
    (a, b) => a.innings_number - b.innings_number,
  );
  return all.find((i) => !i.is_completed) ?? all.at(-1);
}

/** "Dev Rao c Shah b Khan 23 (18), 84/3 in 9.4 ov": who went last. */
function lastWicketOf(inn: Innings, bpo: number): string | null {
  const wickets = [...(inn.fall_of_wickets ?? [])];
  const fell = wickets.sort((a, b) => a.wicket_number - b.wicket_number).at(-1);
  const batter = inn.batting_performances?.find(
    (b) => b.user_id === fell?.batsman_out_id,
  );
  if (!fell || !batter) return null;
  return `${fell.batsman?.full_name ?? batter.user?.full_name ?? "Batter"} ${dismissalText(batter, [fell])} ${batter.runs_scored} (${batter.balls_faced}), ${fell.runs_at_fall}/${fell.wicket_number} in ${formatFowOvers(fell.overs_at_fall, bpo)} ov`;
}

/**
 * The live match at a glance, after the match screen in /design: the
 * batters at the crease and the bowler with this over under them and who
 * went last, then the rates and the stand. Figures come from the live
 * scorecard and `live_state` the page already follows (no reads of its own).
 */
export function MatchLivePanel({
  match,
  below = [],
}: {
  match: Match;
  /** What follows it on the tab, in the same columns. */
  below?: React.ComponentProps<typeof Columns>["items"];
}) {
  const { state } = useLiveState(match.id);
  const inn = currentInningsOf(match);
  if (!inn || inn.is_completed) return <Columns items={below} />;
  const bpo =
    match.balls_per_over && match.balls_per_over > 0 ? match.balls_per_over : 6;

  const atTheCrease = (inn.batting_performances ?? []).filter(
    (b) => b.is_current_batsman && !b.is_out,
  );
  const atCrease = creaseOrder(
    inn,
    atTheCrease.find((b) => b.is_striker)?.user_id,
    atTheCrease.find((b) => !b.is_striker)?.user_id,
  ).flatMap((id) => atTheCrease.find((b) => b.user_id === id) ?? []);
  const batters: BatterFigures[] = atCrease.map((b) => ({
    name: b.user?.full_name ?? "Batter",
    href: playerHrefOf(b.user_id),
    runs: b.runs_scored,
    balls: b.balls_faced,
    fours: b.fours,
    sixes: b.sixes,
    strikeRate: strikeRate(b.runs_scored, b.balls_faced),
  }));
  const striker = atCrease.find((b) => b.is_striker)?.user?.full_name;
  // live_state describes the same innings only once it has caught up.
  const live =
    state && state.innings_number === inn.innings_number ? state : null;
  const bowling = (inn.bowling_performances ?? []).find(
    (b) => b.is_current_bowler,
  );
  const bowler: BowlerFigures | undefined = bowling && {
    name: bowling.user?.full_name ?? live?.current_bowler_name ?? "Bowler",
    href: playerHrefOf(bowling.user_id),
    overs: formatBowlerOvers(bowling, bpo),
    maidens: bowling.maidens,
    runs: bowling.runs_conceded,
    wickets: bowling.wickets_taken,
    economy: bowlerEconomy(bowling, bpo),
  };

  const thisOver = (live?.this_over_balls ?? "")
    .split(" ")
    .filter(Boolean)
    .map(overBallChip);

  const balls = inningsBalls(inn, bpo);
  const runs = inn.total_runs ?? 0;
  const stand = inn.partnerships?.find((p) => p.is_current);
  const standRuns = stand?.runs ?? live?.partnership_runs;
  const standBalls = stand?.balls ?? live?.partnership_balls;
  // The overs this innings has: a DLS revision's when there is one.
  const overs = inningsOvers(match, inn.innings_number);
  const dls = dlsRevisionFor(match, inn.innings_number);
  const maxBalls = overs ? overs * bpo : 0;
  const left = Math.max(0, maxBalls - balls);
  const target = inn.target_runs;
  const need = target ? Math.max(0, target - runs) : 0;
  const batting = teamName(match, inn.team_id);
  // Nobody out yet and no ball bowled: before the start, or between innings.
  const waiting = balls === 0 && runs === 0 && batters.length === 0 && !bowler;
  // A Test's second and third innings: the batting side's lead or deficit.
  const lead =
    isTwoInningsMatch(match) && !target && inn.innings_number > 1
      ? leadOf(
          (match.innings ?? []).map((i) =>
            i.innings_number === inn.innings_number ? { ...i, total_runs: runs } : i,
          ),
          inn.team_id,
          inn.innings_number,
        )
      : null;

  const lastBall = live?.last_ball_commentary;
  const lastWicket = lastWicketOf(inn, bpo);
  // From the live row already followed: no reads. Always an estimate.
  const estimate = live
    ? winPredictorFromLive(live, {
        ballsPerOver: bpo,
        wicketsPerInnings: inn.total_wickets + wicketsOfInnings(match, inn).inHand,
      })
    : null;
  const estimateLine = !estimate
    ? null
    : estimate.kind === "chase"
      ? `${batting} ${estimate.battingPct}% to win`
      : `${batting} to finish on ${estimate.low} to ${estimate.high}`;

  const figures = [
    balls > 0 && (
      <Figure key="rr" label="Run rate" value={runRate(runs, balls, bpo)} />
    ),
    target && <Figure key="target" label="Target" value={target} />,
    target && maxBalls > 0 && (
      <Figure
        key="rrr"
        label="Required rate"
        value={requiredRunRate(need, left, bpo)}
      />
    ),
    target && maxBalls === 0 && (
      <Figure key="need" label="To win" value={need} />
    ),
    lead !== null && (
      <Figure
        key="lead"
        label={lead > 0 ? "Lead" : lead < 0 ? "Trail" : "Scores level"}
        value={Math.abs(lead)}
      />
    ),
    !target && maxBalls > 0 && balls > 0 && (
      <Figure
        key="proj"
        label="Projected score"
        value={Math.round(runs + (runs / balls) * left)}
      />
    ),
    standRuns != null && balls > 0 && (
      <Figure
        key="stand"
        label="Partnership"
        value={standRuns}
        detail={standBalls != null ? `(${standBalls})` : undefined}
      />
    ),
  ].filter(Boolean);

  const strip =
    // Only what is known: "yet to start" when the live doc says so, or the
    // innings stands on a whole over; nothing while it has not arrived (M18).
    thisOver.length > 0 ? (
      <OverStrip balls={thisOver} total={live?.this_over_runs ?? undefined} />
    ) : live && balls % bpo === 0 ? (
      <p className="text-xs text-muted-foreground">This over: yet to start</p>
    ) : null;

  const crease = (
    <>
      {waiting && (
        <Card className="p-4 text-sm text-foreground">
          {inn.innings_number > 1 && target ? (
            <p>
              <span className="font-semibold">Innings break.</span> {batting}{" "}
              need {target} {target === 1 ? "run" : "runs"} to win
              {dls ? ` in ${dls.overs} ${overWord(dls.overs)}` : ""}.
            </p>
          ) : inn.innings_number > 1 ? (
            <p>
              <span className="font-semibold">Innings break.</span> {batting}{" "}
              bat next
              {inn.follow_on ? ", following on" : ""}
              {lead !== null && lead !== 0
                ? `, ${lead > 0 ? "ahead" : "behind"} by ${Math.abs(lead)} ${Math.abs(lead) === 1 ? "run" : "runs"}`
                : ""}
              .
            </p>
          ) : (
            <p>
              <span className="font-semibold">Yet to start.</span> {batting}{" "}
              bat first.
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            The batters, bowler and this over appear here from the first ball.
          </p>
        </Card>
      )}
      {(batters.length > 0 || bowler) && (
        <Card className="overflow-hidden">
          <CreaseTable
            batters={batters}
            strikerName={striker}
            bowler={bowler}
            footer={strip}
          />
          {(lastBall || lastWicket) && (
            <div className="space-y-1 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              {lastBall && <p>{lastBall}</p>}
              {lastWicket && (
                <p>
                  <span className="font-medium">Last wicket:</span> {lastWicket}
                </p>
              )}
            </div>
          )}
        </Card>
      )}
    </>
  );

  return (
    <Columns
      items={[
        { id: "crease", node: crease },
        figures.length > 0 && {
          id: "figures",
          aside: true,
          node: (
        <Card className="@container p-4">
          <dl
            className={cn(
              "grid gap-x-3 gap-y-4 @xl:grid-cols-4",
              figures.length === 3 ? "grid-cols-2 @xs:grid-cols-3" : "grid-cols-2",
            )}
          >
            {figures}
          </dl>
          {dls && (
            <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
              {dls.by_hand
                ? "Target revised:"
                : "Target revised by the DLS method:"}{" "}
              {dls.target_runs}{" "}
              {dls.target_runs === 1 ? "run" : "runs"} in {dls.overs}{" "}
              {overWord(dls.overs)}.
            </p>
          )}
          {estimateLine && (
            <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
              <span className="font-medium">Estimate:</span> {estimateLine}
            </p>
          )}
        </Card>
          ),
        },
        ...below,
      ]}
    />
  );
}

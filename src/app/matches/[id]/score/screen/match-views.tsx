"use client";

import type { FixStart } from "../components/FixMistakeDialog";
import { TabsContent } from "~/components/ui/tabs";
import {
  ScoringBalls,
  ScoringScoreLine,
  ScoringScorecard,
} from "../components/ScoringViews";
import { matchSidesOf } from "./match-sides";
import type { LoadedScreen } from "./use-scoring-screen";

/** Scorecard and Balls: the match while scoring, without leaving it. */
export function MatchViews({ s }: { s: LoadedScreen }) {
  const {
    match,
    currentInnings,
    battingTeam,
    view,
    isScorer,
    isOffline,
    pendingCount,
    ballLogKey,
    fetchBallLog,
    setFixStart,
    setShowFixMistake,
  } = s;
  const { sides, innings } = matchSidesOf(s);
  const shown =
    currentInnings ??
    [...(match.innings ?? [])].sort((a, b) => b.innings_number - a.innings_number)[0];
  const side =
    shown?.team_id === match.team2_id ? match.team2 : match.team1;
  const scoreLine = (
    <ScoringScoreLine
      match={match}
      innings={shown}
      battingName={
        (shown?.team_id === battingTeam?.id ? battingTeam?.short_name : null) ||
        side?.short_name ||
        side?.name ||
        "Batting"
      }
    />
  );
  const fix = (start: FixStart) => {
    setFixStart(start);
    setShowFixMistake(true);
  };
  const page =
    "container mx-auto w-full max-w-3xl space-y-3 px-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-1.5 sm:px-4 sm:py-6";
  return (
    <>
      <TabsContent value="scorecard" className="mt-0">
        <div className={page}>
          {scoreLine}
          {view === "scorecard" && <ScoringScorecard match={match} sides={sides} />}
        </div>
      </TabsContent>
      <TabsContent value="balls" className="mt-0">
        <div className={page}>
          {scoreLine}
          <ScoringBalls
            active={view === "balls"}
            ballLogKey={ballLogKey}
            fetchBallLog={fetchBallLog}
            offline={isOffline}
            innings={innings}
            defaultInningsId={currentInnings?.id ?? innings.at(-1)?.id ?? null}
            sides={sides}
            unsaved={pendingCount}
            onBall={
              isScorer
                ? (inningsId, ballId) => fix({ inningsId, ballId, mode: "ball" })
                : undefined
            }
            onBowler={
              isScorer
                ? (inningsId, over) => fix({ inningsId, over, mode: "bowler" })
                : undefined
            }
          />
        </div>
      </TabsContent>
    </>
  );
}

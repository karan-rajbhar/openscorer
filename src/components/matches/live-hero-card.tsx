"use client";

import Link from "next/link";
import { CardBoundary } from "~/components/ds/card-boundary";
import { Button } from "~/components/ui/button";
import { sidesInBattingOrder } from "~/lib/cricket";
import { useLiveListMatch } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";
import { MatchHero } from "./match-hero";

/**
 * A live match as the home screen's big card (the match header on its own
 * card), opened by a tap anywhere on it, with "Watch live", and "Score" for its scorers. Follows the
 * match's live_state like the list cards.
 */
export function LiveHeroCard(props: LiveHeroCardProps) {
  return (
    <CardBoundary resetKey={props.match}>
      <LiveMatch {...props} />
    </CardBoundary>
  );
}

interface LiveHeroCardProps {
  match: Match;
  canScore?: boolean;
  /** The only one in its row: one low row across it, given the width. */
  alone?: boolean;
}

function LiveMatch({
  match: fetched,
  canScore = false,
  alone = false,
}: LiveHeroCardProps) {
  const match = useLiveListMatch(fetched);
  const sides = sidesInBattingOrder({
    ...match,
    team1_id: match.team1_id ?? match.team1.id,
    team2_id: match.team2_id ?? match.team2.id,
  });
  const href = `/matches/${match.id}`;
  return (
    // The whole card opens the match, like every other match card (N9): a
    // link stretched over it, under the buttons. The hero's container is out
    // here, with the link inside it (`ScoreHero wide`).
    <div className="@container/hero relative h-full">
      <Link
        href={href}
        aria-label={`${match.team1.name} versus ${match.team2.name}, live: open the match`}
        className="absolute inset-0 z-1 rounded-panel focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      />
      <MatchHero
        match={match}
        sides={sides}
        plain={false}
        performers={false}
        wide={alone}
        className="h-full"
      >
        <div className="relative z-2 flex gap-2">
          <Button
            asChild
            className="flex-1"
            variant={canScore ? "outline" : "default"}
          >
            {/* "Watch": "Follow" elsewhere means subscribing. */}
            <Link href={href}>Watch live</Link>
          </Button>
          {canScore && (
            <Button asChild className="flex-1">
              <Link href={`${href}/score`}>Score</Link>
            </Button>
          )}
        </div>
      </MatchHero>
    </div>
  );
}

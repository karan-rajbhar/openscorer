"use client";

import { useState } from "react";
import { Card } from "~/components/ds/card";
import { Columns } from "~/components/ds/columns";
import { Disclosure } from "~/components/ds/disclosure";
import { PartnershipList, type StandData } from "~/components/ds/partnership";
import {
  BattingCard,
  BowlingCard,
  FallOfWickets,
} from "~/components/ds/scorecard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import type { Match } from "~/lib/match-types";
import {
  allInnings,
  openInnings,
  type ReportInnings,
} from "~/lib/match-report";
import { inningsInPlay } from "~/lib/cricket";
import { playerHrefOf } from "~/lib/player-href";
import { standDataOf } from "~/lib/stands";

interface MatchScorecardProps {
  match: Match;
  /**
   * Names open the players' pages (default). Off on the scoring screen,
   * where a stray tap must not leave the scoring.
   */
  links?: boolean;
  /** The innings to open at; else it goes along with play. */
  opens?: string;
}

/** What the folded Partnerships hold: the best stand. */
function BestStand({ stands }: { stands: readonly StandData[] }) {
  const best = stands.find((s) => s.best);
  if (!best) return null;
  return (
    <span className="font-score text-sm tabular-nums text-muted-foreground">
      Best {best.runs}
    </span>
  );
}

/**
 * The scorecard of each innings, one tab per side (score in the tab): the
 * batting card, bowling and fall of wickets open, as on a printed scorecard,
 * and partnerships folded on phones, in the design system's tables.
 */
export function MatchScorecard({
  match,
  links = true,
  opens,
}: MatchScorecardProps) {
  // Chosen by hand, it stays; else the innings that matters now.
  const [picked, setPicked] = useState(opens);
  const [watched] = useState(
    match.status !== "completed" && match.status !== "abandoned",
  );
  const innings = allInnings(match);
  const hrefOf = (id: string | null) => (links ? playerHrefOf(id) : undefined);

  if (innings.length === 0) {
    return (
      <Card className="py-12 text-center text-sm text-muted-foreground">
        No innings data available yet
      </Card>
    );
  }

  const current =
    innings.find((i) => i.id === picked) ?? openInnings(match, watched)!;
  const sideName = (inn: ReportInnings) => inn.team.name;

  return (
    <Tabs value={current.id} onValueChange={setPicked} className="w-full">
      {/* The selected side is filled in the primary colour; the other stays
          a plain, readable button (a muted one looks disabled). */}
      <TabsList
        aria-label="Innings"
        className="mb-4 grid h-auto w-full max-w-md grid-cols-2 gap-2"
      >
        {innings.map((inn) => (
          <TabsTrigger
            key={inn.id}
            value={inn.id}
            className="h-auto min-w-0 flex-col items-start gap-0.5 rounded-2xl px-4 py-2.5 text-left text-foreground hover:bg-accent data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            <span className="w-full truncate text-sm font-semibold">
              {sideName(inn)}
            </span>
            <span className="w-full truncate font-score text-xs tabular-nums opacity-90">
              {innings.length > 2 && `${inn.heading} · `}
              {inn.score} ({inn.overs} ov)
            </span>
          </TabsTrigger>
        ))}
      </TabsList>

      {innings.map((inn) => {
        const source = match.innings?.find((i) => i.id === inn.id);
        const stands = source
          ? standDataOf(source, inningsInPlay(match, source))
          : [];
        return (
          <TabsContent key={inn.id} value={inn.id}>
            <Columns
              items={[
                {
                  id: "batting",
                  node: (
                    <BattingCard
                      title="Batting"
                      rows={inn.batters.map((b) => ({
                        ...b,
                        href: hrefOf(b.userId),
                      }))}
                      extras={inn.extras}
                      total={{
                        label: `${inn.score} (${inn.overs} ov)`,
                        runRate: inn.runRate,
                      }}
                      didNotBat={inn.didNotBat}
                      didNotBatLabel={
                        inn.inProgress ? "Yet to bat" : "Did not bat"
                      }
                      milestones
                      expandable
                      dense
                      className="[contain-intrinsic-size:auto_30rem] [content-visibility:auto]"
                    />
                  ),
                },
                {
                  id: "bowling",
                  node: (
                    <BowlingCard
                      title="Bowling"
                      rows={inn.bowlers.map((b) => ({
                        ...b,
                        href: hrefOf(b.userId),
                      }))}
                      dense
                    />
                  ),
                },
                inn.fallOfWickets.length > 0 && {
                  id: "wickets",
                  aside: true,
                  node: (
                    <Card className="p-4 sm:p-5">
                      <h3 className="mb-1.5 text-sm font-semibold text-foreground md:mb-3">
                        Fall of wickets
                      </h3>
                      <FallOfWickets wickets={inn.fallOfWickets} dense />
                    </Card>
                  ),
                },
                stands.length > 0 && {
                  id: "stands",
                  aside: true,
                  node: (
                    <Disclosure
                      title="Partnerships"
                      aside={<BestStand stands={stands} />}
                    >
                      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
                        <PartnershipList
                          stands={stands}
                          inningsTotal={source?.total_runs ?? undefined}
                          aria-label="Partnerships"
                        />
                      </div>
                    </Disclosure>
                  ),
                },
              ]}
            />
          </TabsContent>
        );
      })}
    </Tabs>
  );
}

import { notFound } from "next/navigation";
import { LeaderboardView } from "~/components/leaderboard/leaderboard-view";
import { OnDemandPage } from "~/components/ui/on-demand-tabs";
import {
  loadScopeLeaderboard,
  type ScopeMatch,
} from "~/lib/firebase/leaderboards";
import { createServerClient } from "~/lib/firebase/server";
import {
  isTournamentId,
  loadTournament,
  TOURNAMENT_MATCH_COLUMNS,
} from "../tournament-view";
import { AuctionTab } from "./auction-tab";

export const dynamic = "force-dynamic";

/**
 * The tournament's tabs that cost reads to fill: Stats (its stored
 * leaderboard, 8 shards, plus any innings in play) and Auction (the
 * auction's four documents). This page is what re-renders when `?tab=`
 * changes, so only opening one of them reads for it. See `OnDemandTabs`.
 */
export default async function TournamentTabPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const tab = (await searchParams)?.tab;
  if (tab === "auction") {
    if (!isTournamentId(id)) notFound();
    return (
      <OnDemandPage tab={tab}>
        <AuctionTab id={id} />
      </OnDemandPage>
    );
  }
  if (tab !== "analysis") return null;
  if (!isTournamentId(id)) notFound();
  const { data: tournament } = await loadTournament(id);
  if (!tournament) notFound();
  const db = await createServerClient();
  const { data: live } = await db
    .from("matches")
    .select(TOURNAMENT_MATCH_COLUMNS)
    .eq("tournament_id", id)
    .eq("status", "live");
  const data = await loadScopeLeaderboard(
    db,
    "tournament",
    id,
    (live ?? []) as unknown as ScopeMatch[],
  );
  return (
    <OnDemandPage tab={tab}>
      <LeaderboardView
        // The tab is Stats: the section says what it holds (T9).
        title="Leading players"
        subtitle={`Run scorers, wicket takers and all-rounders in ${tournament.name}`}
        data={data}
        showHighlights={true}
      />
    </OnDemandPage>
  );
}

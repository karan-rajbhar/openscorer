"use client";

import { CouldNotLoad } from "~/components/ui/could-not-load";
import { isLateFixture } from "~/lib/dates";
import { matchFormatLabel } from "~/lib/cricket";
import { cn } from "~/lib/utils";
import { useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyUpcomingMatches } from "./actions";
import type { OnboardingProgress } from "./onboarding";
import Link from "next/link";
import { Plus, Search, Trophy } from "lucide-react";
import { useAuth } from "~/lib/auth";
import { useShownMatches } from "~/lib/blocks/use-blocks";
import { Button, buttonVariants } from "~/components/ds/button";
import { Carousel } from "~/components/ds/carousel";
import { cardSurface } from "~/components/ds/card";
import { CardBoundary } from "~/components/ds/card-boundary";
import { GreetingBar } from "~/components/ds/app-bar";
import { SectionHeader } from "~/components/ds/list";
import { CompetitionGroup, FixtureCard } from "~/components/ds/match-card";
import { MatchCard, matchStart } from "~/components/matches/match-card";
import { LiveHeroCard } from "~/components/matches/live-hero-card";
import { teamRef } from "~/components/matches/match-hero";
import {
  useMatchesQuery,
  useUserAdminClubIdsQuery,
} from "~/lib/hooks/useMatchQueries";
import { MatchCardSkeleton, Skeleton } from "~/components/ui/skeleton";
import { EmptyState } from "~/components/ui/empty-state";
import { FindMyself } from "~/components/claims/find-myself";
import { MyClaims } from "~/components/claims/my-claims";
import { WaitingAnswers } from "~/components/claims/waiting-answers";
import { GetStarted } from "~/components/dashboard/get-started";
import { runsTeam } from "~/lib/claims/on-device";
import { FollowingMatches } from "~/components/follow/following-matches";
import { PageContainer } from "~/components/layout/page";
import { RulesAgain } from "~/components/legal/rules-again";
import { latestFirst } from "~/lib/match-groups";
import { competitionNameOf, type Match } from "~/lib/match-types";

const noSubscribe = () => () => {};

/** "Good morning" by the device's clock; "Welcome back" while rendering on the server. */
function useGreeting(): string {
  return useSyncExternalStore(
    noSubscribe,
    () => {
      const h = new Date().getHours();
      return h < 12
        ? "Good morning"
        : h < 17
          ? "Good afternoon"
          : "Good evening";
    },
    () => "Welcome back",
  );
}

/** Upcoming matches under their competition, soonest first. */
function UpcomingGroups({ matches }: { matches: Match[] }) {
  const groups = new Map<string, Match[]>();
  for (const m of [...matches].sort((a, b) =>
    String(a.scheduled_at ?? "").localeCompare(String(b.scheduled_at ?? "")),
  )) {
    // The snapshot names the competition on list rows (M2).
    const name = competitionNameOf(m) ?? "Friendly matches";
    groups.set(name, [...(groups.get(name) ?? []), m]);
  }
  return (
    <div className="grid gap-4 @2xl:grid-cols-2">
      {Array.from(groups, ([name, items]) => (
        <CompetitionGroup
          key={name}
          name={name}
          aside={matchFormatLabel(items[0]!)}
        >
          {items.map((m) => {
            const start = matchStart(m.scheduled_at);
            const late = isLateFixture(m);
            return (
              <CardBoundary key={m.id} resetKey={m} bare>
                <FixtureCard
                  bare
                  href={`/matches/${m.id}`}
                  date={
                    start
                      ? `${late ? "Was due " : ""}${start.date}`
                      : "Date to be confirmed"
                  }
                  time={start?.time ?? "TBC"}
                  status={late ? "Not started" : "Upcoming"}
                  home={teamRef(m.team1)}
                  away={teamRef(m.team2)}
                  venue={m.venue}
                />
              </CardBoundary>
            );
          })}
        </CompetitionGroup>
      ))}
    </div>
  );
}

/**
 * Home for signed-in users, after the Home screen in /design: the greeting,
 * live matches as big swipeable cards, upcoming fixtures by competition,
 * then recent results.
 */
export default function Dashboard() {
  const { user } = useAuth();
  const greeting = useGreeting();
  const {
    data: liveData,
    isLoading: liveLoading,
    isError: liveFailed,
    refetch: refetchLive,
  } = useMatchesQuery({
    status: "live",
  });
  const { data: upcomingData } = useMatchesQuery({
    status: "scheduled",
    limit: 6,
  });
  const {
    data: recentData,
    isLoading: recentLoading,
    isError: recentFailed,
    refetch: refetchRecent,
  } = useMatchesQuery({
    status: "completed",
    limit: 6,
  });
  const { data: adminClubsSet } = useUserAdminClubIdsQuery(user?.id);
  // Read by the set-up checklist, for who is not through with it.
  const [progress, setProgress] = useState<OnboardingProgress | null>(null);
  // Your own fixtures first: the global list may not reach them.
  const { data: myUpcomingData, isLoading: mineLoading } = useQuery({
    queryKey: ["myUpcomingMatches", user?.id ?? "anon"],
    queryFn: getMyUpcomingMatches,
    enabled: Boolean(user),
    staleTime: 30 * 1000,
  });
  const shown = useShownMatches();
  const liveMatches = shown(liveData ?? []);
  // The user's own fixtures whose time has passed without a start go in
  // their own section, after the ones still to come (N10).
  const mine = (myUpcomingData?.matches ?? []) as unknown as Match[];
  const myLate = mine.filter((m) => isLateFixture(m));
  const myUpcoming = mine.filter((m) => !isLateFixture(m));
  const myUpcomingIds = new Set(mine.map((m) => m.id));
  const upcoming = shown(upcomingData ?? []).filter(
    (m) => !myUpcomingIds.has(m.id),
  );
  const recentMatches = [...shown(recentData ?? [])].sort(latestFirst);
  const myClubAdminIds = adminClubsSet ?? new Set<string>();

  const canScoreMatch = (match: Match) => {
    if (!user) return false;
    if (match.created_by === user.id) return true;
    if ((match.match_admins ?? []).includes(user.id)) return true;
    const clubId = match.club_id || match.club?.id;
    return Boolean(clubId && myClubAdminIds.has(clubId));
  };

  const fullName = (user?.user_metadata?.full_name as string | undefined) ?? "";
  const firstName = fullName.trim().split(/\s+/)[0] ?? "";

  return (
    <PageContainer>
      <GreetingBar
        name={firstName}
        avatarName={fullName}
        greeting={greeting}
        photoUrl={user?.user_metadata?.avatar_url as string | undefined}
        actions={
          <>
            <Link
              href="/search"
              aria-label="Search"
              className={cn(
                buttonVariants({ variant: "surface", size: "icon" }),
                "md:hidden",
              )}
            >
              <Search />
            </Link>
            {/* Phones only: from md the header's Create holds it (N28). */}
            <Link
              href="/matches/create"
              aria-label="New match"
              className={cn(
                buttonVariants({ variant: "primary", size: "icon" }),
                "md:hidden",
              )}
            >
              <Plus />
            </Link>
          </>
        }
      />

      {/* Given the width, what is on now and the results on the left, and
          the fixtures beside them. On a phone, one after the other. Someone
          signed in always has the fixtures' column (Following is in it), so
          it is there from the start and nothing moves over for it. */}
      <div className="@container">
        <div
          className={cn(
            "grid gap-6 sm:gap-8 @4xl:gap-x-5",
            user
              ? "@4xl:grid-cols-[minmax(0,1fr)_20rem] @4xl:grid-rows-[auto_1fr]"
              : "@4xl:[&:has([data-fixtures]>*)]:grid-cols-[minmax(0,1fr)_20rem] @4xl:[&:has([data-fixtures]>*)]:grid-rows-[auto_1fr]",
          )}
        >
          <div className="@container min-w-0 space-y-6 sm:space-y-8">
            {/* Not a landmark: the carousel is the "Live matches" section (N21). */}
            <div>
              {liveLoading && liveMatches.length === 0 ? (
                <div
                  className={`${cardSurface} h-72 animate-pulse @2xl:h-48`}
                />
              ) : liveFailed && liveMatches.length === 0 ? (
                // A failed read is not "no live matches" (/design#spec-could-not-load).
                <CouldNotLoad
                  what="live matches"
                  onRetry={() => void refetchLive()}
                />
              ) : liveMatches.length > 0 ? (
                <Carousel label="Live matches" gridFromMd>
                  {liveMatches.map((m) => (
                    <LiveHeroCard
                      key={m.id}
                      match={m}
                      canScore={canScoreMatch(m)}
                      alone={liveMatches.length === 1}
                    />
                  ))}
                </Carousel>
              ) : (
                <div className={`${cardSurface} p-5`}>
                  <h2 className="text-balance text-lg font-semibold text-foreground">
                    No live matches right now
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Start a match to score it ball by ball, or follow one when
                    it goes live.
                  </p>
                  <Button asChild className="mt-4 w-full sm:w-auto">
                    <Link href="/matches/create">
                      <Plus />
                      New match
                    </Link>
                  </Button>
                </div>
              )}
            </div>

            {/* Under the live matches, not above them (N11). */}
            {user && (
              <>
                <RulesAgain uid={user.id} />
                <WaitingAnswers
                  uid={user.id}
                  // Only who may run a team, as its captain perhaps: it costs
                  // a read each time Home opens.
                  enabled={
                    Boolean(progress?.teamId) ||
                    Boolean(myUpcomingData?.inSquad) ||
                    myClubAdminIds.size > 0 ||
                    runsTeam(user.id)
                  }
                />
                <MyClaims uid={user.id} />
                <FindMyself
                  uid={user.id}
                  noMatches={Boolean(
                    progress && !progress.teamId && !progress.matchId,
                  )}
                />
                <GetStarted userId={user.id} onProgress={setProgress} />
              </>
            )}
          </div>

          <div
            data-fixtures=""
            className="@container min-w-0 space-y-6 empty:hidden sm:space-y-8 @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1"
          >
            {mineLoading && (
              <div className="hidden space-y-4 lg:block">
                <Skeleton className="h-6 w-32" />
                <MatchCardSkeleton />
              </div>
            )}
            {myUpcoming.length > 0 && (
              <section className="space-y-4">
                <SectionHeader title="Your upcoming matches" />
                <UpcomingGroups matches={myUpcoming} />
              </section>
            )}

            {myLate.length > 0 && (
              <section className="space-y-4">
                <SectionHeader title="Not started" />
                <p className="-mt-2 text-sm text-muted-foreground">
                  Your matches whose start time has passed. Start, reschedule or
                  cancel them from the match page.
                </p>
                <UpcomingGroups matches={myLate} />
              </section>
            )}
            {/* Beside the live match it waits for what goes above it. */}
            <FollowingMatches
              className={mineLoading ? "lg:hidden" : undefined}
            />

            {upcoming.length > 0 && (
              <section className="space-y-4">
                <SectionHeader
                  title={
                    myUpcoming.length > 0
                      ? "Other upcoming matches"
                      : "Upcoming"
                  }
                  href="/matches?status=scheduled"
                  actionLabel="See more"
                />
                <UpcomingGroups matches={upcoming} />
              </section>
            )}
          </div>

          <section className="@container min-w-0 space-y-4">
            <SectionHeader
              title="Results"
              href="/matches?status=completed"
              actionLabel="See more"
            />
            {recentLoading && recentMatches.length === 0 ? (
              <div className="grid gap-4 @xl:grid-cols-2 @5xl:grid-cols-3">
                <MatchCardSkeleton />
                <MatchCardSkeleton />
                <MatchCardSkeleton />
              </div>
            ) : recentFailed && recentMatches.length === 0 ? (
              <CouldNotLoad
                what="results"
                onRetry={() => void refetchRecent()}
              />
            ) : recentMatches.length > 0 ? (
              <div className="grid gap-4 @xl:grid-cols-2 @5xl:grid-cols-3">
                {recentMatches.map((match) => (
                  <MatchCard key={match.id} match={match} canScore={false} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Trophy}
                title="No completed matches yet"
                description="Completed matches and their scorecards will appear here."
                primaryAction={{
                  label: "New match",
                  href: "/matches/create",
                  icon: Plus,
                }}
              />
            )}
          </section>
        </div>
      </div>
    </PageContainer>
  );
}

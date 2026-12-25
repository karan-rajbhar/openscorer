"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSwipeTabs } from "~/lib/hooks/useSwipeTabs";
import { setUrlParam } from "~/lib/url-state";
import { textHas } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Segmented } from "~/components/ds/tabs";
import { Input } from "~/components/ui/input";
import { MatchCard } from "~/components/matches/match-card";
import {
  useMatchesQuery,
  useMyMatchesQuery,
  useUserAdminClubIdsQuery,
} from "~/lib/hooks/useMatchQueries";
import { MatchCardSkeleton } from "~/components/ui/skeleton";
import { EmptyState } from "~/components/ui/empty-state";
import { CouldNotLoad } from "~/components/ui/could-not-load";
import {
  PageContainer,
  PageHeader,
  SectionHeader,
} from "~/components/layout/page";
import { CalendarDays, Plus, Radio, Search, Trophy, Users } from "lucide-react";
import { signInHref } from "~/lib/sign-in";
import { useAuth } from "~/lib/auth";
import { useShownMatches } from "~/lib/blocks/use-blocks";
import type { Match } from "~/lib/match-types";
import { latestFirst, matchGroupsOf } from "~/lib/match-groups";
import { cn } from "~/lib/utils";

const statusOptions = [
  { value: "all", label: "All matches" },
  { value: "mine", label: "My matches" },
  { value: "live", label: "Live now" },
  { value: "scheduled", label: "Upcoming" },
  { value: "completed", label: "Results" },
] as const;

type StatusFilter = (typeof statusOptions)[number]["value"];
const STATUSES = statusOptions.map((o) => o.value);
const isStatusFilter = (v: string | null): v is StatusFilter =>
  statusOptions.some((o) => o.value === v);

// useSearchParams needs a Suspense boundary for the static shell.
export default function MatchesPage() {
  return (
    <Suspense>
      <Matches />
    </Suspense>
  );
}

/** What an empty list says, per status filter (M6). */
const EMPTY: Record<
  StatusFilter,
  { icon: typeof Radio; title: string; description: string }
> = {
  all: {
    icon: Radio,
    title: "No matches yet",
    description: "Matches appear here once they are scheduled or started.",
  },
  mine: {
    icon: Users,
    title: "No matches of yours yet",
    description: "Matches you create, score or play in appear here.",
  },
  live: {
    icon: Radio,
    title: "Nothing live right now",
    description: "No match is being scored at the moment.",
  },
  scheduled: {
    icon: CalendarDays,
    title: "No fixtures scheduled",
    description: "Upcoming matches appear here once they are scheduled.",
  },
  completed: {
    icon: Trophy,
    title: "No results yet",
    description: "Finished matches and their results appear here.",
  },
};

function Matches() {
  const { user, loading: authLoading } = useAuth();
  // The filter and the search live in the URL (?status=, ?search=), so a
  // reload, Back from a match or a shared link keeps them (M5).
  const params = useSearchParams();
  const fromUrl = params.get("status");
  const [statusFilter, setStatus] = useState<StatusFilter>(
    isStatusFilter(fromUrl) ? fromUrl : "all",
  );
  const [searchQuery, setSearch] = useState(params.get("search") ?? "");
  const setStatusFilter = (next: StatusFilter) => {
    setStatus(next);
    setUrlParam("status", next, "all");
  };
  // A finger along the list opens the one beside it, from its top.
  const swipe = useSwipeTabs({
    tabs: STATUSES,
    value: statusFilter,
    onChange: (next) => {
      setStatusFilter(next);
      window.scrollTo({ top: 0 });
    },
  });
  const setSearchQuery = (next: string) => {
    setSearch(next);
    setUrlParam("search", next.trim(), "");
  };

  const mine = statusFilter === "mine";
  const everyones = useMatchesQuery(
    {
      status:
        statusFilter === "all"
          ? undefined
          : // Results holds all that is over, as "all" does.
            statusFilter === "completed"
            ? "finished"
            : statusFilter,
    },
    { enabled: !mine },
  );
  const own = useMyMatchesQuery(mine ? user?.id : null);
  const {
    data: matchesData,
    isLoading: matchesLoading,
    error: matchesQueryError,
    refetch,
  } = mine ? own : everyones;
  const { data: adminClubsSet } = useUserAdminClubIdsQuery(user?.id);

  const shown = useShownMatches();
  const matches = mine ? (matchesData ?? []) : shown(matchesData ?? []);
  const loading = matchesLoading && matches.length === 0;
  const error = matchesQueryError
    ? matchesQueryError instanceof Error
      ? matchesQueryError.message
      : String(matchesQueryError)
    : null;
  const myClubAdminIds = adminClubsSet ?? new Set<string>();

  const filteredMatches = matches.filter((match) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      textHas(match.title, query) ||
      textHas(match.team1?.name, query) ||
      textHas(match.team2?.name, query) ||
      textHas(match.venue, query)
    );
  });

  // Group by status for sectioned display.
  const {
    live: liveMatches,
    upcoming: scheduledMatches,
    results,
    noResult,
  } = matchGroupsOf(filteredMatches);
  const completedMatches = results.sort(latestFirst);
  const noResultMatches = noResult.sort(latestFirst);
  // The list holds the latest matches only; older ones are a search away.
  const searchAll = searchQuery.trim()
    ? `/search?q=${encodeURIComponent(searchQuery.trim())}`
    : null;

  // One match on: what comes next in the list beside it, not a row below.
  const liveBeside =
    liveMatches.length === 1 &&
    scheduledMatches.length + completedMatches.length > 0;
  const resultsBeside = liveBeside && scheduledMatches.length === 0;
  const BESIDE = { grid: "md:grid-cols-2", className: "xl:col-span-2" };
  const renderSection = (
    title: string,
    items: Match[],
    {
      live = false,
      grid = "md:grid-cols-2 xl:grid-cols-3",
      className,
    }: { live?: boolean; grid?: string; className?: string } = {},
  ) =>
    items.length > 0 && (
      <section className={cn("min-w-0 space-y-4", className)}>
        <SectionHeader title={title} count={items.length} live={live} />
        <div className={cn("grid gap-4", grid)}>
          {items.map((match) => (
            <MatchCard
              key={match.id}
              match={match}
              canScore={
                !!user &&
                (match.created_by === user.id ||
                  (match.match_admins ?? []).includes(user.id) ||
                  Boolean(
                    (match.club_id || match.club?.id) &&
                      myClubAdminIds.has((match.club_id || match.club?.id)!),
                  ))
              }
            />
          ))}
        </div>
      </section>
    );

  return (
    <PageContainer>
      <PageHeader
        search
        title="Matches"
        description="Live scores, fixtures and results"
        actions={
          user && (
            <Button asChild size="sm">
              <Link href="/matches/create">
                <Plus />
                New match
              </Link>
            </Button>
          )
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground shrink-0" />
          {/* The shared list search's size: 40px, 16px text on phones (no
              zoom on focus in iOS Safari). */}
          <Input
            type="search"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Filter these matches"
            placeholder="Filter by team, title or venue…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-10 w-full pl-9"
          />
        </div>

        <Segmented
          label="Filter by status"
          options={statusOptions}
          value={statusFilter}
          onChange={setStatusFilter}
        />
      </div>

      {/* Matches List / Skeletons / Empty state. With little in it, a finger
          under it turns it too. */}
      <div
        {...swipe}
        className="touch-pan-y touch-pinch-zoom space-y-8 max-md:min-h-[60svh]"
      >
        {loading || authLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <MatchCardSkeleton />
            <MatchCardSkeleton />
            <MatchCardSkeleton />
            <MatchCardSkeleton />
            <MatchCardSkeleton />
            <MatchCardSkeleton />
          </div>
        ) : error && matches.length === 0 ? (
          <CouldNotLoad what="matches" onRetry={() => void refetch()} />
        ) : mine && !user ? (
          <EmptyState
            icon={Users}
            title="Sign in to see your matches"
            description={EMPTY.mine.description}
            primaryAction={{
              label: "Sign in",
              href: signInHref("/matches?status=mine"),
            }}
          />
        ) : filteredMatches.length === 0 ? (
          // Says what is empty, per filter (M6).
          <EmptyState
            icon={searchAll ? Search : EMPTY[statusFilter].icon}
            title={searchAll ? "No matches found" : EMPTY[statusFilter].title}
            description={
              searchAll
                ? `None of ${mine ? "your" : "the"} latest matches match "${searchQuery.trim()}". Search all matches to look further back.`
                : EMPTY[statusFilter].description
            }
            primaryAction={
              searchAll
                ? { label: "Search all matches", href: searchAll, icon: Search }
                : user
                  ? {
                      label: "New match",
                      href: "/matches/create",
                      icon: Plus,
                    }
                  : {
                      label: "Sign in",
                      href: signInHref("/matches"),
                    }
            }
          />
        ) : (
          <>
            {(liveMatches.length > 0 || scheduledMatches.length > 0) && (
              <div
                className={cn(
                  "space-y-8",
                  liveBeside &&
                    "xl:grid xl:grid-cols-3 xl:items-start xl:gap-4 xl:space-y-0",
                )}
              >
                {renderSection("Live matches", liveMatches, {
                  live: true,
                  grid: liveBeside ? "" : undefined,
                  // In view while the results beside it are scrolled.
                  className: resultsBeside ? "xl:sticky xl:top-20" : undefined,
                })}
                {renderSection(
                  "Upcoming fixtures",
                  scheduledMatches,
                  liveBeside ? BESIDE : {},
                )}
                {resultsBeside &&
                  renderSection("Results", completedMatches, BESIDE)}
              </div>
            )}
            {!resultsBeside && renderSection("Results", completedMatches)}
            {renderSection("No result", noResultMatches)}
            {searchAll && (
              <p className="text-center text-sm text-muted-foreground">
                Only the latest matches are listed here.{" "}
                <Link
                  href={searchAll}
                  className="font-medium text-link underline-offset-4 hover:underline"
                >
                  Search all matches for {`"${searchQuery.trim()}"`}
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
}

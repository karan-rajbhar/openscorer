"use client";

import { clubSeasonOf, NO_SEASON } from "~/lib/club-seasons";
import { useState, useMemo } from "react";
import Link from "next/link";
import { Button } from "~/components/ui/button";
import { TournamentCard } from "~/components/tournaments/tournament-card";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { EmptyState } from "~/components/ui/empty-state";
import {
  Trophy,
  Plus,
  Search,
  Filter,
} from "lucide-react";
import { TournamentManageDialog } from "~/components/tournaments/tournament-manage-dialog";
import { RegisterTeamDialog } from "~/components/tournaments/register-team-dialog";
import { isTournamentOver, tournamentStage } from "~/app/tournaments/rules";

export interface ClubTournamentItem {
  id: string;
  name: string;
  description?: string | null;
  status?: string | null;
  tournament_format?: string | null;
  match_format?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  venue?: string | null;
  season_id?: string | null;
  overs_per_innings?: number | null;
  match_days?: number | null;
  wickets_per_innings?: number | null;
}

export interface ClubSeasonItem {
  id: string;
  name: string;
  is_current?: boolean | null;
  start_date?: string | null;
  end_date?: string | null;
}

interface ClubTournamentsTabProps {
  clubId: string;
  clubName: string;
  tournaments: ClubTournamentItem[];
  seasons: ClubSeasonItem[];
  isAdmin: boolean;
}

export function ClubTournamentsTab({
  clubId,
  clubName,
  tournaments,
  seasons,
  isAdmin,
}: ClubTournamentsTabProps) {
  const [selectedSeason, setSelectedSeason] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const seasonMap = useMemo(() => {
    const map = new Map<string, string>();
    seasons.forEach((s) => map.set(s.id, s.name));
    return map;
  }, [seasons]);

  /** Each tournament's season, by its id or its start date. */
  const seasonOf = useMemo(
    () =>
      new Map(
        tournaments.map((t) => [
          t.id,
          clubSeasonOf({ season_id: t.season_id, date: t.start_date }, seasons),
        ]),
      ),
    [tournaments, seasons],
  );
  const someWithout = [...seasonOf.values()].includes(NO_SEASON);

  const filteredTournaments = useMemo(() => {
    return tournaments.filter((t) => {
      if (selectedSeason !== "all" && seasonOf.get(t.id) !== selectedSeason) {
        return false;
      }
      // Status filter: what the card says.
      const stage = tournamentStage(t);
      const status = stage === "ended" ? "completed" : stage;
      if (selectedStatus !== "all" && status !== selectedStatus) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = t.name.toLowerCase().includes(q);
        const matchesVenue = t.venue?.toLowerCase().includes(q) ?? false;
        if (!matchesName && !matchesVenue) return false;
      }
      return true;
    });
  }, [tournaments, seasonOf, selectedSeason, selectedStatus, searchQuery]);

  return (
    <div className="space-y-6">
      {/* The filters beside the title where there is room for both. */}
      <div className="flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">
        {/* Header with action */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between xl:justify-start xl:gap-5">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Tournaments
            </h2>
            <p className="text-sm text-muted-foreground">
              Leagues and cups {clubName} runs.
            </p>
          </div>
          {isAdmin && (
            <Button asChild size="sm" className="w-full gap-1.5 sm:w-auto">
              <Link href={`/tournaments/create?clubId=${clubId}`}>
                <Plus className="h-4 w-4 shrink-0" />
                New tournament
              </Link>
            </Button>
          )}
        </div>

        {/* Filter Controls */}
        {tournaments.length > 0 && (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between xl:w-xl">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <Input
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Search tournaments or venues..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8"
                aria-label="Search tournaments"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {seasons.length > 0 && (
                <Select
                  value={selectedSeason}
                  onValueChange={setSelectedSeason}
                >
                  <SelectTrigger
                    className="h-8 w-[140px] text-xs"
                    aria-label="Filter by season"
                  >
                    <Filter className="mr-1.5 h-3 w-3 shrink-0 text-muted-foreground" />
                    <SelectValue placeholder="Season" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All seasons</SelectItem>
                    {seasons.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} {s.is_current ? "(Active)" : ""}
                      </SelectItem>
                    ))}
                    {/* So the choices add up to "All seasons". */}
                    {someWithout && (
                      <SelectItem value={NO_SEASON}>No season</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              )}

              <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                <SelectTrigger
                  className="h-8 w-[130px] text-xs"
                  aria-label="Filter by tournament status"
                >
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="upcoming">Upcoming</SelectItem>
                  <SelectItem value="ongoing">Ongoing</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </div>

      {/* Tournaments Grid or Empty State */}
      {tournaments.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="No tournaments yet"
          description="Run a league or cup with fixtures and a points table."
          primaryAction={
            isAdmin
              ? {
                  label: "New tournament",
                  href: `/tournaments/create?clubId=${clubId}`,
                  icon: Plus,
                }
              : undefined
          }
        />
      ) : filteredTournaments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No tournament fits this choice.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredTournaments.map((t) => {
            const seasonName = seasonMap.get(seasonOf.get(t.id) ?? "");
            return (
              <TournamentCard
                key={t.id}
                href={`/tournaments/${t.id}`}
                tournament={t}
                extra={seasonName}
                actions={
                  isAdmin ? (
                    <>
                      {!isTournamentOver(t.status) && (
                        <RegisterTeamDialog
                          tournamentId={t.id}
                          tournamentName={t.name}
                          isOrganiser
                          variant="outline"
                        />
                      )}
                      <TournamentManageDialog
                        tournament={t}
                        seasons={seasons}
                        clubId={clubId}
                      />
                    </>
                  ) : undefined
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

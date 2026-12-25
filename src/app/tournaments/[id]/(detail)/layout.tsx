import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createServerClient } from "~/lib/firebase/server";
import { teamsRunBy } from "~/lib/firebase/permissions";
import { cachedForMetadata } from "~/lib/metadata-cache";
import {
  isTournamentId,
  loadTournament,
  organisesTournament,
  TOURNAMENT_MATCH_COLUMNS,
} from "../tournament-view";
import { attachMatchTeams } from "~/lib/firebase/team-snapshot";
import { Button } from "~/components/ui/button";
import { DialogClose } from "~/components/ui/dialog";
import { PageTrail } from "~/components/ds/page-trail";
import { backLabelOf, parentOf, tournamentTrail } from "~/lib/navigation";
import { ReportButton } from "~/components/reports/report-dialog";
import { ActionsSheet } from "~/components/ds/actions-sheet";
import { PinnedTitle } from "~/components/ds/pinned-title";
import { PinnedTabs } from "~/components/ds/tabs";
import { OnDemandPanels, OnDemandTabs } from "~/components/ui/on-demand-tabs";
import { TabsContent } from "~/components/ui/tabs";
import {
  Calendar,
  MapPin,
  Trophy,
  Gavel,
  Users,
  Plus,
  Shield,
  Swords,
  CheckCircle2,
  CalendarClock,
} from "lucide-react";
import { RegisterTeamDialog } from "~/components/tournaments/register-team-dialog";
import { TournamentManageDialog } from "~/components/tournaments/tournament-manage-dialog";
import { TournamentScorersDialog } from "~/components/tournaments/tournament-scorers-dialog";
import { tournamentFormatLabel } from "~/app/matches/create/match-setup";
import { RescheduleMatchDialog } from "~/components/matches/reschedule-match-dialog";
import { EmptyState } from "~/components/ui/empty-state";
import {
  PointsTableShare,
  type StandingsShareRow,
} from "~/components/tournaments/points-table-share";
import {
  PointsOverrideButton,
  QualificationCalculatorButton,
  GenerateFixturesButton,
  MarkFinalButton,
  RegistrationApprovalActions,
} from "~/components/tournaments/tournament-admin-actions";
import { formatStatus, formatTournamentFormat } from "~/lib/cricket";
import {
  freshenOpenInnings,
  type ScopeMatch,
} from "~/lib/firebase/leaderboards";
import { ContentSheet, pinnedPage, ScreenBar } from "~/components/ds/screen";
import { PageContainer } from "~/components/layout/page";
import { MatchCard } from "~/components/matches/match-card";
import type { Match } from "~/lib/match-types";
import { Chip } from "~/components/ds/chip";
import { LocalDate } from "~/components/ds/local-date";
import { ListCard, ListRow, MetaItem } from "~/components/ds/list";
import { TeamCrest } from "~/components/ds/avatar";
import { ProfileHeader } from "~/components/ds/player-header";
import { EntityActions } from "~/components/follow/entity-actions";
import { NextRoundDialog } from "~/components/tournaments/next-round-dialog";
import { TimesDialog } from "~/components/tournaments/times-dialog";
import { StatGrid, StatTile } from "~/components/ds/stat-tile";
import { PointsTable } from "~/components/ds/standings";
import { byPitch, matchGroupsOf } from "~/lib/match-groups";
import { hasMissedResult } from "~/lib/table-check";
import {
  bracketMatches,
  byEntry,
  byStage,
  finalByHand,
  missingFixtures,
  planNextRound,
  remainingMatchesByTeam,
  tableMatches,
  type TournamentMatch,
} from "~/lib/tournament-scheduler";
import { leagueToPlan, type CupToPlan } from "~/lib/timetable-page";
import { inTableOrder, POINTS_RULE_NOTE } from "~/lib/tournament-standings";
import {
  endedByDate,
  fixtureRulesOf,
  isBracketFormat,
  isTournamentOver,
  meetingsOf,
  tournamentStage,
} from "~/app/tournaments/rules";
import { TournamentEndedNotice } from "~/components/tournaments/tournament-ended-notice";
import { dateRange, shortDate } from "~/lib/dates";
import { SponsorLogosDialog } from "~/components/streaming/sponsor-logos-manager";
import { cn } from "~/lib/utils";

export const dynamic = "force-dynamic";

interface InningsRow {
  id: string;
  team_id: string;
  innings_number: number;
  total_runs: number | null;
  total_wickets: number | null;
  total_balls: number | null;
  total_overs: number | null;
}

interface MatchRow {
  id: string;
  title: string;
  match_format: string | null;
  overs_per_innings: number | null;
  status: string | null;
  venue: string | null;
  scheduled_at: string | null;
  umpire1_name?: string | null;
  umpire2_name?: string | null;
  result_type: string | null;
  win_margin: number | null;
  win_margin_type: string | null;
  result_description: string | null;
  winning_team_id: string | null;
  /** "knockout": the final, or what else comes after a league or the groups. */
  stage?: string | null;
  round?: number | null;
  team1_id: string | null;
  team2_id: string | null;
  team1: { id: string; name: string; short_name: string | null } | null;
  team2: { id: string; name: string; short_name: string | null } | null;
  innings?: InningsRow[];
}


export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!isTournamentId(id)) return { title: "Tournament" };
  const name = await cachedForMetadata(
    `tournament:${id}`,
    async () => (await loadTournament(id)).data?.name,
  );
  return { title: name ?? "Tournament" };
}

const standingsOf = (
  db: Awaited<ReturnType<typeof createServerClient>>,
  tournamentId: string,
) =>
  db
    .from("tournament_standings")
    .select("*")
    .eq("tournament_id", tournamentId);

/** Match cards: one, two or three across. */
const MATCH_GRID = "grid gap-4 md:grid-cols-2 xl:grid-cols-3";

/**
 * The tournament's header and the tabs that need no costly read: it runs once,
 * and opening Stats re-renders only `page.tsx` beneath it.
 */
export default async function TournamentLayout({
  params,
  children,
}: {
  params: Promise<{ id: string }>;
  children: React.ReactNode;
}) {
  const { id } = await params;
  if (!isTournamentId(id)) notFound();
  const db = await createServerClient();

  const [
    { data: tournament },
    storedTable,
    { data: registrations },
    { data: matches },
  ] = await Promise.all([
    loadTournament(id),
    standingsOf(db, id),
    db
      .from("tournament_registrations")
      .select(
        // team_players(count) first: served from the roster, whose player
        // snapshots then answer the captain lookup (no reads).
        "*, team:teams(id, name, short_name, logo_url, team_players(count), captain:users!teams_captain_id_fkey(full_name))",
      )
      .eq("tournament_id", id)
      .order("registered_at", { ascending: true }),
    db
      .from("matches")
      .select(
        TOURNAMENT_MATCH_COLUMNS,
      )
      .eq("tournament_id", id)
      .order("scheduled_at", { ascending: true }),
  ]);

  if (!tournament) notFound();
  await attachMatchTeams(db, matches ?? []);
  const typedMatches = byPitch((matches ?? []) as unknown as MatchRow[]);
  // Those in the points table: not the final of a league.
  const counted = tableMatches(tournament, typedMatches);

  // A result the stored table missed (its update failed after the match was
  // saved) is put in before anyone reads the table.
  let standingRows = storedTable.data;
  if (
    !storedTable.error &&
    hasMissedResult(standingRows ?? [], counted)
  ) {
    const { error } = await db.rpc("recalculate_tournament_standings", {
      p_tournament_id: id,
    });
    if (error) console.error("The points table is behind:", error);
    else standingRows = (await standingsOf(db, id)).data ?? standingRows;
  }

  // The points table's teams are the registered teams, whose documents the
  // registrations query has just read: only a team no longer registered is
  // read again (as `team:teams(id, name, short_name, logo_url)` would).
  type StandingTeam = {
    id: string;
    name: string;
    short_name: string | null;
    logo_url: string | null;
  };
  const standingTeams = new Map<string, StandingTeam | null>();
  for (const r of registrations ?? []) {
    const t = r.team as StandingTeam | null;
    standingTeams.set(
      r.team_id,
      t
        ? {
            id: t.id,
            name: t.name,
            short_name: t.short_name,
            logo_url: t.logo_url,
          }
        : null,
    );
  }
  const unregistered = [
    ...new Set((standingRows ?? []).map((s) => s.team_id)),
  ].filter((teamId) => !standingTeams.has(teamId));
  if (unregistered.length) {
    const { data } = await db
      .from("teams")
      .select("id, name, short_name, logo_url")
      .in("id", unregistered);
    for (const t of (data ?? []) as StandingTeam[]) standingTeams.set(t.id, t);
  }
  const standings = inTableOrder(standingRows ?? []).map((s) => ({
    ...s,
    team: standingTeams.get(s.team_id) ?? null,
  }));

  // Live matches show their innings in play: the summary does not follow a
  // ball. The leaderboard itself is read by `page.tsx`, when Stats opens.
  await freshenOpenInnings(db, (matches ?? []) as unknown as ScopeMatch[]);

  const {
    data: { user },
  } = await db.auth.getUser();
  const isTournamentAdmin =
    !!user && (await organisesTournament(db, tournament, user.id));
  // "8 overs", not "Custom" (the app's one wording of a format).
  const formatLabel = tournamentFormatLabel(tournament);

  // Organisers manage the tournament here; a club's seasons can be linked.
  const seasons: Array<{ id: string; name: string }> =
    isTournamentAdmin && tournament.club_id
      ? (((
          await db
            .from("club_seasons")
            .select("id, name")
            .eq("club_id", tournament.club_id)
            .order("created_at", { ascending: false })
        ).data ?? []) as Array<{ id: string; name: string }>)
      : [];

  // The teams the viewer runs, not those they only play for. An organiser's
  // dialog reads its own list when it opens (`getRegistrableTeams`), not
  // with every view of this page; anonymous viewers need none.
  const availableTeams =
    user && !isTournamentAdmin ? await teamsRunBy(db, user.id) : [];

  // The header offers it to those with a team to enter; the Teams tab to
  // everyone, as a captain sent this link may not have made theirs yet.
  const hasTeams = isTournamentAdmin || availableTeams.length > 0;

  // Organisers see every request; a team's manager sees their own.
  const availableTeamIds = new Set(availableTeams.map((t) => t.id));
  const pendingRegistrations = (registrations ?? []).filter(
    (r) =>
      r.status === "pending" &&
      (isTournamentAdmin || availableTeamIds.has(r.team_id)),
  );
  const confirmedRegistrations = (registrations ?? []).filter(
    (r) => r.status === "confirmed",
  );
  // A team rejected or withdrawn may register again.
  const registeredTeamIds = (registrations ?? [])
    .filter((r) => r.status === "pending" || r.status === "confirmed")
    .map((r) => r.team_id);

  // Scheduling and following are over when the tournament is.
  const over = isTournamentOver(tournament.status);

  const league = !isBracketFormat(tournament.tournament_format);
  const meetings = meetingsOf(tournament.tournament_format);
  // The matches of a league that nobody has made yet, as the server will make
  // them: the teams in the order they entered.
  const unmade = league
    ? missingFixtures(
        [...confirmedRegistrations].sort(byEntry).map((r) => r.team_id),
        typedMatches,
        meetings,
      )
    : [];

  // Those still to be made count too, but no more are made once it is over.
  // Null: nobody can tell how many, or points do not decide (a cup, or a
  // league whose final is made).
  const remainingMatches =
    !league || typedMatches.some((m) => m.stage === "knockout")
      ? null
      : remainingMatchesByTeam(
          over ? [] : confirmedRegistrations.map((r) => r.team_id),
          counted,
          over ? Infinity : meetings,
        );

  // A league can go on with a final: then its winner is not simply the first
  // of the table, which stays as the league left it.
  const afterLeague =
    league && typedMatches.length > 0
      ? planNextRound({
          format: tournament.tournament_format,
          seeds: confirmedRegistrations.map((r) => r.team_id),
          matches: bracketMatches(
            typedMatches as unknown as TournamentMatch[],
            tournament,
          ),
          table: standingRows ?? [],
          knockoutSeeds: tournament.knockout_seeds,
          knockoutMadeAt: tournament.knockout_made_at,
        })
      : null;
  const winners =
    afterLeague?.kind === "complete" ? afterLeague.championIds : [];
  // Of two teams nobody can tell which match is the last.
  const leagueOver =
    isTournamentAdmin &&
    !over &&
    confirmedRegistrations.length > 2 &&
    afterLeague?.kind === "knockout" &&
    afterLeague.left === 0;
  const teamsForCalculator = (standings ?? []).map((s) => {
    const teamObj = s.team as { name: string } | null;
    return {
      teamId: s.team_id,
      teamName: teamObj?.name ?? s.team_id.slice(0, 8),
      matchesPlayed: s.matches_played ?? 0,
      points: Number(s.points ?? 0),
      netRunRate: Number(s.net_run_rate ?? 0),
      qualificationStatus: s.qualification_status ?? "in_contention",
      remainingMatches: remainingMatches?.get(s.team_id) ?? 0,
    };
  });

  const shareRows: StandingsShareRow[] = (standings ?? []).map((s, idx) => {
    const teamObj = s.team as {
      name: string;
      short_name: string | null;
    } | null;
    return {
      pos: idx + 1,
      teamName: teamObj?.name ?? s.team_id.slice(0, 8),
      shortName: teamObj?.short_name ?? null,
      p: s.matches_played ?? 0,
      w: s.wins ?? 0,
      l: s.losses ?? 0,
      t: s.ties ?? 0,
      pts: s.points ?? 0,
      nrr:
        Number(s.net_run_rate ?? 0) >= 0
          ? `+${Number(s.net_run_rate ?? 0).toFixed(2)}`
          : Number(s.net_run_rate ?? 0).toFixed(2),
    };
  });

  const {
    live: liveMatches,
    upcoming: upcomingMatches,
    results: completedMatches,
    noResult: noResultMatches,
  } = matchGroupsOf(typedMatches);

  const liveBeside = liveMatches.length === 1 && upcomingMatches.length > 0;

  const matchCard = (m: MatchRow) => (
    <MatchCard key={m.id} match={m as unknown as Match} showActions={false} />
  );
  /** Under the round each belongs to: a card does not say that it is the final. */
  const inRounds = (
    listed: MatchRow[],
    card: (m: MatchRow) => React.ReactNode = matchCard,
    grid = MATCH_GRID,
  ) =>
    byStage(listed, { tournament, matches: typedMatches }).map(
      ({ stage: round, matches: its }) => (
        <Fragment key={round ?? ""}>
          {round && (
            <h4 className="text-sm font-medium text-muted-foreground">
              {round}
            </h4>
          )}
          <div className={grid}>{its.map(card)}</div>
        </Fragment>
      ),
    );

  const trail = tournamentTrail({
    club: tournament.club as { id: string; name: string } | null,
  });

  const ended = endedByDate(tournament);
  const stage = tournamentStage(tournament);
  const registerTeamWith = (variant: "primary" | "outline") => (
    <RegisterTeamDialog
      tournamentId={tournament.id}
      availableTeams={isTournamentAdmin ? undefined : availableTeams}
      registeredTeamIds={registeredTeamIds}
      takenShortNames={(registrations ?? []).map(
        (r) => (r.team as { short_name?: string | null } | null)?.short_name,
      )}
      isOrganiser={isTournamentAdmin}
      variant={variant}
    />
  );
  const maySchedule = isTournamentAdmin && !over;
  /** What the timetable of its matches goes by. */
  const cupToPlan: CupToPlan = {
    start: tournament.start_date,
    end: tournament.end_date,
    overs: fixtureRulesOf(tournament).overs_per_innings,
    made: typedMatches.map((m) => ({ scheduled_at: m.scheduled_at })),
  };
  const scheduleMatchWith = (variant: "default" | "outline") => (
    <Button asChild size="sm" variant={variant} className="gap-1.5">
      <Link href={`/matches/create?tournamentId=${tournament.id}`}>
        <Plus className="h-4 w-4 shrink-0" />
        Schedule match
      </Link>
    </Button>
  );
  const scorers = isTournamentAdmin && (
    <TournamentScorersDialog
      tournament={{ id: tournament.id, name: tournament.name }}
    />
  );
  const nextRound = (
    <NextRoundDialog
      tournamentId={tournament.id}
      league={league}
      title={
        league && !typedMatches.some((m) => m.stage === "knockout")
          ? "Final or semi-finals"
          : undefined
      }
      cup={cupToPlan}
    />
  );
  const sponsors = isTournamentAdmin && (
    <SponsorLogosDialog scope="tournament" scopeId={tournament.id} />
  );
  const manage = isTournamentAdmin && (
    <TournamentManageDialog
      tournament={{
        id: tournament.id,
        name: tournament.name,
        description: tournament.description,
        tournament_format: tournament.tournament_format,
        match_format: tournament.match_format,
        overs_per_innings: tournament.overs_per_innings,
        match_days: tournament.match_days,
        wickets_per_innings: tournament.wickets_per_innings,
        last_man_stands: tournament.last_man_stands,
        status: tournament.status,
        venue: tournament.venue,
        start_date: tournament.start_date,
        end_date: tournament.end_date,
        season_id: tournament.season_id,
      }}
      seasons={seasons}
      clubId={tournament.club_id}
      afterDeleteHref={
        tournament.club_id
          ? `/clubs/${tournament.club_id}?tab=tournaments`
          : "/tournaments"
      }
    />
  );

  const byHand = isTournamentAdmin
    ? finalByHand(tournament, typedMatches)
    : null;
  const markFinalAction = byHand && (
    <MarkFinalButton
      tournamentId={tournament.id}
      matchId={byHand.match.id}
      teams={`${byHand.match.team1?.name} vs ${byHand.match.team2?.name}`}
      marked={byHand.marked}
    />
  );

  // Most tournaments never hold an auction. Its tab is there once there is
  // one: for the organisers from the first, for everyone once it has started.
  // Until then an organiser opens it from the tournament's own actions.
  // `auction_status` is kept on the tournament by the auction's own writes.
  const auctionStatus = tournament.auction_status;
  const showAuction = isTournamentAdmin
    ? !over || !!auctionStatus
    : !!auctionStatus && auctionStatus !== "setup";

  const auctionAction = () => {
    if (!isTournamentAdmin || over) return null;
    const link = (
      <Button asChild size="sm" variant="outline" className="gap-1.5">
        <Link href={`/tournaments/${tournament.id}?tab=auction`}>
          <Gavel className="h-4 w-4 shrink-0" aria-hidden="true" />
          {auctionStatus ? "Player auction" : "Run a player auction"}
        </Link>
      </Button>
    );
    // The tab is on this page: the sheet closes as it opens.
    return <DialogClose asChild>{link}</DialogClose>;
  };

  // Stats have nothing to show until a match has finished.
  const tournamentTabs = [
    { value: "standings", label: "Points table" },
    { value: "fixtures", label: "Fixtures" },
    { value: "teams", label: "Teams" },
    typedMatches.some((m) => m.status === "completed") && {
      value: "analysis",
      label: "Stats",
    },
    showAuction && { value: "auction", label: "Auction", quiet: !auctionStatus },
  ].filter((t) => !!t);

  return (
    <PageContainer stack={false} className={pinnedPage}>
      {/* Phones: the screen's own bar instead of the header. */}
      <ScreenBar
        className="mb-4 md:hidden"
        backHref={parentOf(trail)}
        backLabel={backLabelOf(trail)}
        action={
          <>
            {!over && (
              <EntityActions
                kind="tournament"
                id={tournament.id}
                name={tournament.name}
                only="follow"
              />
            )}
            <ActionsSheet title={tournament.name} label="Tournament actions">
              {/* In a menu every entry looks the same. */}
              {maySchedule && scheduleMatchWith("outline")}
              {hasTeams && !over && registerTeamWith("outline")}
              {auctionAction()}
              <EntityActions
                kind="tournament"
                id={tournament.id}
                name={tournament.name}
                only="calendar"
              />
              {markFinalAction}
              {scorers}
              {sponsors}
              {manage}
              <ReportButton kind="tournament" id={tournament.id} />
            </ActionsSheet>
          </>
        }
      />
      <PageTrail crumbs={trail} current={tournament.name} className="mb-4" />

      <ProfileHeader
        name={tournament.name}
        crest={
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground shadow-soft ring-4 ring-card sm:h-24 sm:w-24">
            <Trophy className="h-9 w-9 sm:h-10 sm:w-10" aria-hidden="true" />
          </span>
        }
        labels={
          <>
            {/* By its days, not the status it was left at (T12). */}
            <Chip
              tone={
                stage === "ongoing"
                  ? "primary"
                  : stage === "completed" || stage === "ended"
                    ? "neutral"
                    : "outline"
              }
            >
              {formatStatus(stage)}
              {stage === "ended" && ` ${shortDate(tournament.end_date)}`}
            </Chip>
            <Chip tone="outline">
              {formatTournamentFormat(tournament.tournament_format)} format
            </Chip>
            {formatLabel && <Chip>{formatLabel}</Chip>}
            {tournament.club && (
              <Link href={`/clubs/${(tournament.club as { id: string }).id}`}>
                <Chip tone="outline" className="hover:bg-accent">
                  <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {(tournament.club as { name: string }).name}
                </Chip>
              </Link>
            )}
          </>
        }
        description={tournament.description}
        meta={
          <>
            {tournament.venue && (
              <MetaItem icon={MapPin}>{tournament.venue}</MetaItem>
            )}
            {(tournament.start_date || tournament.end_date) && (
              <MetaItem icon={Calendar}>
                {/* "15 Jul to 30 Aug 2024", not the stored ISO dates (T3). */}
                {dateRange(tournament.start_date, tournament.end_date) ||
                  "Dates to be confirmed"}
              </MetaItem>
            )}
          </>
        }
        // One primary action, first: Schedule match for an organiser, else
        // Register team. An organiser's tools are behind ⋯, as on a club
        // (T8): seven buttons in a row hid the one that matters.
        actions={
          <>
            {maySchedule && scheduleMatchWith("default")}
            {hasTeams && !over && !maySchedule && registerTeamWith("primary")}
            <EntityActions
              kind="tournament"
              id={tournament.id}
              name={tournament.name}
              only={over ? "calendar" : undefined}
            />
            <ActionsSheet title={tournament.name} label="Tournament tools">
              {hasTeams && maySchedule && registerTeamWith("outline")}
              {auctionAction()}
              {markFinalAction}
              {scorers}
              {sponsors}
              {manage}
              <ReportButton kind="tournament" id={tournament.id} />
            </ActionsSheet>
          </>
        }
      />

      <PinnedTitle>{tournament.name}</PinnedTitle>

      <ContentSheet className="mt-4 sm:mt-5">
      <StatGrid compact>
        <StatTile
          compact
          icon={Users}
          label="Teams"
          value={confirmedRegistrations.length}
          className={liveMatches.length > 0 ? "max-md:hidden" : undefined}
        />
        <StatTile compact icon={Swords} label="Matches" value={typedMatches.length} />
        {/* Abandoned and cancelled ones too, or the tiles do not add up to
            Matches. */}
        <StatTile
          compact
          icon={CheckCircle2}
          label="Results"
          value={completedMatches.length + noResultMatches.length}
          hint={
            noResultMatches.length > 0
              ? `${noResultMatches.length} no result`
              : undefined
          }
        />
        {/* Phones drop the note under Upcoming: a live match gets its own
            tile there, so the row adds up. */}
        {liveMatches.length > 0 && (
          <StatTile
            compact
            icon={Swords}
            label="Live"
            value={liveMatches.length}
            className="md:hidden md:@2xl/tiles:hidden"
          />
        )}
        <StatTile compact
          icon={CalendarClock}
          label="Upcoming"
          value={upcomingMatches.length}
          hint={liveMatches.length > 0 ? `${liveMatches.length} live now` : undefined}
        />
      </StatGrid>

      {/* Main Tabs Navigation */}
      <OnDemandTabs
        fallback="standings"
        tabs={tournamentTabs.map((t) => t.value)}
        onDemand={["analysis", "auction"]}
        className="mt-3 sm:mt-8 lg:mt-5"
      >
        <PinnedTabs label="Tournament sections" tabs={tournamentTabs} />

        {/* Under the tabs, not over them: in the header it pushed them off
            a small phone's first screen. */}
        {leagueOver ? (
          <TournamentEndedNotice
            tournamentId={tournament.id}
            words="The league is over. The first of the table can play a final or semi-finals. Or the table decides: then close the tournament."
            label="Close the tournament"
          >
            {/* It may have been played already, made by hand. */}
            {markFinalAction}
            {nextRound}
          </TournamentEndedNotice>
        ) : (
          isTournamentAdmin &&
          ended && (
            <TournamentEndedNotice
              tournamentId={tournament.id}
              words={`Its end date, ${shortDate(tournament.end_date)}, has passed. Mark it completed to close it, or change its dates in Manage.`}
              label="Mark completed"
            />
          )
        )}

        {/* TAB 1: POINTS TABLE */}
        <TabsContent value="standings" className="mt-4 space-y-4 sm:mt-6">
          {winners.length > 0 && (
            <ListCard>
              {winners.map((teamId) => {
                const team = standingTeams.get(teamId);
                return (
                  <ListRow
                    key={teamId}
                    href={`/teams/${teamId}?tournamentId=${tournament.id}`}
                    leading={
                      <TeamCrest
                        name={team?.name ?? "Team"}
                        shortName={team?.short_name}
                        logoUrl={team?.logo_url}
                        size="sm"
                      />
                    }
                    title={team?.name ?? "Team"}
                    subtitle={winners.length > 1 ? "Joint winners" : "Winners"}
                    trailing={
                      <Trophy className="h-5 w-5 text-link" aria-hidden="true" />
                    }
                  />
                );
              })}
            </ListCard>
          )}
          {/* Nothing to work out or share before the first result. */}
          {teamsForCalculator.some((t) => t.matchesPlayed > 0) && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {remainingMatches && (
                <QualificationCalculatorButton
                  tournamentName={tournament.name}
                  teams={teamsForCalculator}
                />
              )}
              <PointsTableShare
                tournamentName={tournament.name}
                tournamentId={tournament.id}
                format={tournament.match_format ?? "T20"}
                standings={shareRows}
              />
            </div>
          )}
          {(standings ?? []).length === 0 ? (
            <div className="space-y-4">
              <EmptyState
                icon={Trophy}
                title="No standings yet"
                description="The points table fills in as the teams play their matches."
              />
              {hasTeams && !over && (
                // The Teams tab, not the dialog: this empty state goes with
                // the first team added, and would take the dialog with it.
                <div className="flex justify-center">
                  <Button asChild size="sm">
                    <Link href={`/tournaments/${tournament.id}?tab=teams`}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {isTournamentAdmin ? "Add teams" : "Register team"}
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <>
            <PointsTable
              title="Points table"
              rows={(standings ?? []).map((s) => {
                const teamObj = s.team as {
                  id: string;
                  name: string;
                  short_name: string | null;
                  logo_url?: string | null;
                } | null;
                const name = teamObj?.name ?? s.team_id.slice(0, 8);
                const nrr = Number(s.net_run_rate ?? 0);
                const adj = Number(s.points_adjustment ?? 0);
                return {
                  team: {
                    name,
                    shortName: teamObj?.short_name,
                    logoUrl: teamObj?.logo_url,
                  },
                  href: `/teams/${teamObj?.id ?? s.team_id}?tournamentId=${tournament.id}`,
                  played: s.matches_played ?? 0,
                  won: s.wins ?? 0,
                  lost: s.losses ?? 0,
                  tied: s.ties ?? 0,
                  noResult: s.no_results ?? 0,
                  points: Number(s.points ?? 0),
                  netRunRate: nrr > 0 ? `+${nrr.toFixed(2)}` : nrr.toFixed(2),
                  status:
                    s.qualification_status === "qualified" ||
                    s.qualification_status === "eliminated"
                      ? s.qualification_status
                      : null,
                  adjustment: adj ? `${adj > 0 ? "+" : ""}${adj} adj` : null,
                  action: isTournamentAdmin ? (
                    <PointsOverrideButton
                      tournamentId={tournament.id}
                      teamId={s.team_id}
                      teamName={name}
                      currentAdjustment={s.points_adjustment}
                      currentReason={s.adjustment_reason}
                      currentStatus={s.qualification_status}
                    />
                  ) : undefined,
                };
              })}
            />
            <p className="px-1 text-xs text-muted-foreground">
              {POINTS_RULE_NOTE}
            </p>
            </>
          )}
        </TabsContent>

        {/* TAB 2: FIXTURES & MATCHES */}
        <TabsContent value="fixtures" className="mt-4 space-y-6 sm:mt-6">
          {isTournamentAdmin && !over && confirmedRegistrations.length < 2 && (
            <p className="text-sm text-muted-foreground">
              Add at least two teams on the{" "}
              <Link
                href={`/tournaments/${tournament.id}?tab=teams`}
                className="font-medium text-link underline underline-offset-2"
              >
                Teams tab
              </Link>{" "}
              before making fixtures.
            </p>
          )}
          {isTournamentAdmin && !over && confirmedRegistrations.length > 1 && (
            // From tablets up the header has Schedule match.
            <div
              className={cn(
                "flex flex-wrap items-center justify-end gap-2",
                leagueOver && "md:hidden",
              )}
            >
              {unmade.length > 0 && (
                <GenerateFixturesButton
                  tournamentId={tournament.id}
                  toPlan={leagueToPlan(unmade)}
                  cup={cupToPlan}
                  twice={meetings > 1}
                  some={typedMatches.length > 0}
                />
              )}
              {/* Where the league is over, the notice above has it. */}
              {(!league || typedMatches.length > 0) && !leagueOver && nextRound}
              <Button
                asChild
                size="sm"
                // One main action: all the fixtures at once, while there are
                // none and the format has them.
                variant={
                  typedMatches.length === 0 && league ? "outline" : "default"
                }
                className="gap-1.5 md:hidden"
              >
                <Link href={`/matches/create?tournamentId=${tournament.id}`}>
                  <Plus className="h-4 w-4 shrink-0" />
                  Schedule match
                </Link>
              </Button>
            </div>
          )}

          {/* One match on: the next ones beside it, not a row below. */}
          <div
            className={cn(
              "space-y-6",
              liveBeside &&
                "xl:grid xl:grid-cols-3 xl:items-start xl:gap-4 xl:space-y-0",
            )}
          >
            {/* Live Matches Section */}
            {liveMatches.length > 0 && (
              <div className="min-w-0 space-y-3">
                <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <span
                    className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-live motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  Live now
                </h3>
                {inRounds(
                  liveMatches,
                  matchCard,
                  liveBeside ? "grid gap-4" : MATCH_GRID,
                )}
              </div>
            )}

            {/* Upcoming Fixtures */}
            <div className={cn("min-w-0 space-y-3", liveBeside && "xl:col-span-2")}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-foreground">
                  Upcoming
                </h3>
                {!over && upcomingMatches.length > 0 && (
                  <TimesDialog
                    tournament={{ id: tournament.id, name: tournament.name }}
                    matches={upcomingMatches}
                    cup={cupToPlan}
                    organiser={isTournamentAdmin}
                  />
                )}
              </div>
              {upcomingMatches.length === 0 ? (
                <EmptyState
                  icon={Calendar}
                  title="No upcoming fixtures"
                  description="Scheduled matches appear here."
                />
              ) : (
                inRounds(
                  upcomingMatches,
                  isTournamentAdmin
                    ? (m) => (
                        <div key={m.id} className="flex min-w-0 flex-col gap-2">
                          {/* The card fills what the button leaves: at the
                              full height it pushed it onto the next match. */}
                          <div className="min-w-0 flex-1">{matchCard(m)}</div>
                          <div>
                            <RescheduleMatchDialog match={m} />
                          </div>
                        </div>
                      )
                    : matchCard,
                  liveBeside ? "grid gap-4 md:grid-cols-2" : MATCH_GRID,
                )
              )}
            </div>
          </div>

          {/* Completed Matches */}
          {completedMatches.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-foreground">
                Results
              </h3>
              {inRounds(completedMatches)}
            </div>
          )}

          {/* Abandoned or cancelled: the points table's NR column. */}
          {noResultMatches.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-foreground">
                No result
              </h3>
              {inRounds(noResultMatches)}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: TEAMS & SQUADS */}
        <TabsContent value="teams" className="mt-4 space-y-6 sm:mt-6">
          {!over && (
            <div className="flex justify-end">
              {user ? (
                registerTeamWith("primary")
              ) : (
                <Button asChild size="sm" variant="outline">
                  <Link
                    href={`/auth/login?redirect=${encodeURIComponent(`/tournaments/${tournament.id}?tab=teams`)}`}
                  >
                    Sign in to register a team
                  </Link>
                </Button>
              )}
            </div>
          )}

          {/* Join requests: all for the organisers, your own otherwise */}
          {pendingRegistrations.length > 0 && (
            <section aria-labelledby="pending-requests" className="space-y-2">
              <h3
                id="pending-requests"
                className="px-1 text-base font-semibold text-foreground"
              >
                Waiting for approval
              </h3>
              <ListCard>
                {pendingRegistrations.map((r) => {
                  const team = r.team as {
                    name: string;
                    short_name: string | null;
                    logo_url?: string | null;
                  } | null;
                  return (
                    <div
                      key={r.id}
                      className="flex min-h-14 items-center gap-3 px-4 py-2.5"
                    >
                      <TeamCrest
                        name={team?.name ?? "Team"}
                        shortName={team?.short_name}
                        logoUrl={team?.logo_url}
                        size="sm"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">
                          {team?.name ?? "Team"}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          Asked{" "}
                          {r.registered_at ? (
                            <LocalDate value={r.registered_at} format="card" />
                          ) : (
                            "recently"
                          )}
                        </span>
                      </span>
                      {isTournamentAdmin ? (
                        <RegistrationApprovalActions
                          registrationId={r.id}
                          tournamentId={tournament.id}
                        />
                      ) : (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          The organisers confirm it
                        </span>
                      )}
                    </div>
                  );
                })}
              </ListCard>
            </section>
          )}

          {confirmedRegistrations.length === 0 ? (
            <EmptyState
              icon={Shield}
              title="No teams yet"
              description={
                isTournamentAdmin
                  ? "Add the teams that play. Each can add its players later."
                  : "Teams appear here once the organisers confirm them."
              }
            />
          ) : (
            <ListCard columns aria-label="Teams in the tournament">
              {confirmedRegistrations.map((r) => {
                const team = r.team as {
                  id: string;
                  name: string;
                  short_name: string | null;
                  logo_url?: string | null;
                  captain?: { full_name: string } | null;
                  team_players?: { count: number }[];
                } | null;
                const playerCount = team?.team_players?.[0]?.count ?? 0;
                return (
                  <ListRow
                    key={r.id}
                    href={`/teams/${r.team_id}?tournamentId=${tournament.id}`}
                    leading={
                      <TeamCrest
                        name={team?.name ?? "Team"}
                        shortName={team?.short_name}
                        logoUrl={team?.logo_url}
                        size="sm"
                      />
                    }
                    title={team?.name ?? r.team_id}
                    subtitle={[
                      playerCount === 0
                        ? "No players yet"
                        : `${playerCount} ${playerCount === 1 ? "player" : "players"}`,
                      team?.captain?.full_name
                        ? `${team.captain.full_name} (c)`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                );
              })}
            </ListCard>
          )}
        </TabsContent>

        {/* TAB 4: SUPER STARS & LEADERBOARDS */}
        <OnDemandPanels className="mt-6">{children}</OnDemandPanels>
      </OnDemandTabs>
      </ContentSheet>
    </PageContainer>
  );
}

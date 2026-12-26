import { PageTrail } from "~/components/ds/page-trail";
import { backLabelOf, parentOf, playerTrail } from "~/lib/navigation";
import { notFound, redirect } from "next/navigation";
import {
  legacyHandleOf,
  parsePlayerRef,
  playerLookup,
  playerPath,
} from "~/lib/player-ref";
import type { Doc } from "~/lib/firebase/datasource";
import { playerDirectory } from "~/lib/firebase/directory";
import { sortRows } from "~/lib/firebase/filters";
import {
  battingRowsOfPlayerMatch,
  bowlingRowsOfPlayerMatch,
} from "~/lib/firebase/scorecard";
import { cache } from "react";
import type { Metadata } from "next";
import { createServerClient } from "~/lib/firebase/server";
import { cachedBriefly, cachedForMetadata } from "~/lib/metadata-cache";
import { requestOrigin } from "~/lib/match-share-server";
import { linkPreview } from "~/lib/link-preview";
import type { PlayerMatchesRow } from "~/lib/firebase/types";
import {
  attachMatchTeams,
  MATCH_TEAM_COLUMNS,
} from "~/lib/firebase/team-snapshot";
import { PlayerHeader } from "~/components/ds/player-header";
import { ProfileTeams } from "~/components/players/profile-teams";
import {
  PlayerActivityTabs,
  type PlayerTeamMembership,
  type PlayerBattingPerformance,
  type PlayerBowlingPerformance,
  type PlayerMatchItem,
} from "~/components/players/player-activity-tabs";
import { EditProfileDialog } from "~/components/players/edit-profile-dialog";
import { SeasonStatistics } from "~/components/players/season-statistics";
import { RecentForm } from "~/components/players/recent-form";
import { ShareProfileButton } from "~/components/players/share-profile-button";
import { playerDetailLine, playingRoleLabel } from "~/lib/player-profile";
import { EditUsernameDialog } from "~/components/players/edit-username-dialog";
import { InviteDialog } from "~/components/invite-dialog";
import { BlockButton } from "~/components/blocks/block-dialog";
import { ReportButton } from "~/components/reports/report-dialog";
import { ActionsSheet } from "~/components/ds/actions-sheet";
import { PinnedTitle } from "~/components/ds/pinned-title";
import { ContentSheet, pinnedPage, ScreenBar } from "~/components/ds/screen";
import { PageContainer } from "~/components/layout/page";
import { LivePerformanceCard } from "~/components/players/live-performance-card";
import { EntityActions } from "~/components/follow/entity-actions";
import { FindMyself } from "~/components/claims/find-myself";
import { MyClaims } from "~/components/claims/my-claims";
import { IsThisYou, TheirLink } from "~/components/claims/no-account";
import type { NamedPlayer } from "~/lib/claims/types";
import { adminDataSource } from "~/lib/admin-data-source";
import { isHere } from "~/lib/former-player";
import { becameWhom } from "~/lib/firebase/rpc/claim-docs";
import { leadsTeam } from "~/lib/firebase/who-may";
import { seasonFigures, type SeasonFigures } from "~/lib/season-stats";
import { liveScorecardInnings } from "~/lib/firebase/live-innings";
import { livePerformanceOf } from "~/lib/firebase/live-player";
import type { LiveScorecardDoc } from "~/lib/firebase/live-scorecard";

export const dynamic = "force-dynamic";

/** Upcoming fixtures of the player's teams listed (per side). */
const UPCOMING_FIXTURES = 20;
/** Teams of the player whose fixtures are listed (one `in` query). */
const IN_LIMIT = 30;

/** Live matches checked for in-progress figures (1 read each). */
const MAX_LIVE_MATCHES = 3;

/**
 * The player named by the URL (`@handle` or id, see `~/lib/player-ref`).
 * Read once per request, by the page and its title. A bare old-style handle
 * (`/players/karan`) that matches no id is looked up as a handle, and the
 * page redirects to its canonical address.
 */
const loadPlayer = cache(async (rawId: string) => {
  const ref = parsePlayerRef(rawId);
  if (!ref) return null;
  const db = await createServerClient();
  const select =
    "id, full_name, avatar_url, username, location, playing_role, batting_hand, bowling_style, is_placeholder, is_former, updated_at";
  const { column, value } = playerLookup(ref);
  const { data } = await db
    .from("users")
    .select(select)
    .eq(column, value)
    .maybeSingle();
  // Whoever deleted their account has no page.
  if (data) return isHere(data) ? { user: data, redirectTo: null } : null;
  const legacy = legacyHandleOf(ref);
  if (!legacy) return null;
  const { data: byHandle } = await db
    .from("users")
    .select(select)
    .eq("username", legacy)
    .maybeSingle();
  return byHandle ? { user: byHandle, redirectTo: playerPath(byHandle) } : null;
});

/** A squad of theirs, with who runs that team. `guest`: it only took them along (`rpc/whose-player.ts`). */
type Membership = PlayerTeamMembership & {
  guest?: boolean | null;
  team: {
    created_by?: string | null;
    captain_id?: string | null;
    vice_captain_id?: string | null;
    club?: { owner_id?: string | null } | null;
  };
};

/** The player as "Is this you?" names them, from what the page has read. */
function namedPlayer(
  user: { id: string; full_name: string; avatar_url?: string | null },
  squads: Membership["team"][],
  { matches, runs, wickets }: SeasonFigures,
  records: PlayerMatchesRow[],
): NamedPlayer {
  return {
    id: user.id,
    name: user.full_name,
    photo: user.avatar_url ?? null,
    teams: squads.slice(0, 3).map(({ id, name }) => ({ id, name })),
    moreTeams: Math.max(0, squads.length - 3),
    matches,
    runs,
    wickets,
    lastPlayed: records.map((r) => r.match_date ?? "").sort().at(-1) || null,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const meta = await cachedForMetadata(`player-meta:${id}`, async () => {
    const user = (await loadPlayer(id))?.user;
    return user
      ? { name: user.full_name as string, username: user.username ?? null }
      : null;
  });
  if (!meta) return { title: "Player" };
  // A shared link previews as a card (`./og`, its figures), read only by
  // the app that shows the preview.
  const url = `${await requestOrigin()}/players/${id}`;
  const description = `${meta.name}${
    meta.username ? ` (@${meta.username})` : ""
  } on OpenScorer: batting, bowling and fielding figures, and every match they played.`;
  return linkPreview({ title: meta.name, description, url });
}

export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{
    tab?: string;
    /** Back from signing in to say "That's me". */
    me?: string;
  }>;
}) {
  const resolvedSearchParams = await searchParams;
  const { tab, me } = resolvedSearchParams ?? {};

  const db = await createServerClient();

  const { id: rawId } = await params;
  const loaded = await loadPlayer(rawId);
  if (!loaded) {
    // Links to the old page are in people's chats.
    const now = await becameWhom(adminDataSource(), rawId);
    if (now) redirect(playerPath({ id: now }));
    notFound();
  }
  if (loaded.redirectTo) {
    const query = new URLSearchParams(
      Object.entries(resolvedSearchParams ?? {}).filter(
        (e): e is [string, string] => typeof e[1] === "string",
      ),
    ).toString();
    redirect(query ? `${loaded.redirectTo}?${query}` : loaded.redirectTo);
  }
  const user = loaded.user;

  const id = user.id;

  // Every figure comes from the player's player_matches records, read once:
  // the career and each season are counted from the same matches.
  // Kept for a minute: the tabs that list matches render this page again.
  // Not past matches that moved to them, which touch their profile last.
  const [{ data: currentUserData }, shared] = await Promise.all([
    db.auth.getUser(),
    cachedBriefly(`player-page:${id}:${user.updated_at}`, async () => {
      const [{ data: teamPlayers }, { data: records }] =
        await Promise.all([
        db
          .from("team_players")
          .select(
            `
            id, role_in_team, jersey_number, batting_order, guest, created_at,
            team:teams(id, name, short_name, logo_url, team_type, description, created_by, captain_id, vice_captain_id, club:clubs(id, name, owner_id))
          `,
          )
          .eq("user_id", id)
          .order("created_at", { ascending: false }),
          db.from("player_matches").select("*").eq("user_id", id),
        ]);
      return { teamPlayers, records };
    }),
  ]);
  const teamPlayersData = shared?.teamPlayers;
  const recordsData = shared?.records;
  // Stats, where a visit starts, needs only the records (each has its match
  // date). The match documents and the rosters that name dismissals are for
  // the tabs that list matches: `PlayerActivityTabs` asks for them when one
  // of those opens.
  const listsMatches =
    tab === "batting" || tab === "bowling" || tab === "matches";

  const records = (recordsData ?? []) as unknown as PlayerMatchesRow[];
  const teams = (teamPlayersData ?? []) as unknown as Membership[];

  // Matches: every match the player has a record in, plus their teams'
  // live and next fixtures (indexed, bounded queries: not every fixture
  // their teams ever played).
  const teamIds = Array.from(
    new Set(teams.map((tp) => tp.team?.id).filter(Boolean)),
  ) as string[];
  const matchColumns = `
        id, title, match_format, overs_per_innings, innings_per_side, days, current_day, play_break, balls_per_over, status, venue, scheduled_at, actual_end_time,
        result_type, win_margin, win_margin_type, result_description, winning_team_id, through,
        tournament_id,
        tournament:tournaments(id, name),
        ${MATCH_TEAM_COLUMNS},
        innings(id, team_id, innings_number, total_runs, total_wickets, total_balls, total_overs, is_completed, declared, follow_on)
      `;
  const byMatchId = new Map<string, Record<string, unknown>>();
  const fixtureTeams = teamIds.slice(0, IN_LIMIT);
  const recordMatchIds = Array.from(new Set(records.map((r) => r.match_id)));
  const results = await Promise.all([
    listsMatches && recordMatchIds.length
      ? db.from("matches").select(matchColumns).in("id", recordMatchIds)
      : Promise.resolve({ data: [] }),
    ...(fixtureTeams.length
      ? (["team1_id", "team2_id"] as const).flatMap((field) => [
          db
            .from("matches")
            .select(matchColumns)
            .in(field, fixtureTeams)
            .eq("status", "live"),
          db
            .from("matches")
            .select(matchColumns)
            .in(field, fixtureTeams)
            .eq("status", "scheduled")
            .order("scheduled_at", { ascending: true })
            // One says whether the Matches tab has anything to show.
            .limit(listsMatches ? UPCOMING_FIXTURES : 1),
        ])
      : []),
  ]);
  for (const { data } of results) {
    for (const m of (data ?? []) as Record<string, unknown>[]) {
      byMatchId.set(String(m.id), m);
    }
  }
  const matchesData = sortRows(
    [...byMatchId.values()].sort((a, b) =>
      String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0,
    ) as Doc[],
    [{ field: "scheduled_at", ascending: false, nullsFirst: true }],
  );
  // Team and tournament names come from the matches' snapshots.
  await attachMatchTeams(db, matchesData);

  // Batting / bowling history from the records, newest first; dismissal
  // names come from the rosters of the teams involved.
  const byNewest = <T extends { id: string; created_at: string | null }>(
    rows: T[],
  ) =>
    sortRows(
      [...rows].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      ) as unknown as Doc[],
      [{ field: "created_at", ascending: false, nullsFirst: true }],
    ) as unknown as T[];
  const battingRows = byNewest(records.flatMap(battingRowsOfPlayerMatch));
  const bowlingRows = byNewest(records.flatMap(bowlingRowsOfPlayerMatch));
  // Only the rosters of the matches with a bowler or fielder to name, not
  // of every fixture listed.
  const dismissalMatchIds = new Set(
    battingRows
      .filter((b) => b.bowler_id || b.fielder_id)
      .map((b) => b.match_id),
  );
  const names = listsMatches
    ? await playerDirectory(
        db,
        matchesData
          .filter((m) => dismissalMatchIds.has(String(m.id)))
          .flatMap((m) => [m.team1_id as string, m.team2_id as string]),
        battingRows.flatMap((b) => [b.bowler_id, b.fielder_id]),
      )
    : new Map<string, { id: string; full_name: string }>();
  const nameOf = (uid: string | null) => {
    const u = uid ? names.get(uid) : undefined;
    return u ? { id: u.id, full_name: u.full_name } : null;
  };
  const matchOf = (mid: string | null) => {
    const m = mid ? byMatchId.get(mid) : undefined;
    if (!m) return null;
    return {
      id: m.id,
      title: m.title,
      match_format: m.match_format,
      scheduled_at: m.scheduled_at,
      status: m.status,
      venue: m.venue,
      result_description: m.result_description,
      winning_team_id: m.winning_team_id,
      through: m.through,
      team1: m.team1,
      team2: m.team2,
    };
  };
  // Innings in progress are not in player_matches yet: for the player's
  // live matches (already loaded above) read each one's live_scorecard
  // doc, 1 read per live match (capped). It also carries the score of the
  // innings in progress, which the match summary does not follow per ball.
  const livePerformances = (
    await Promise.all(
      matchesData
        .filter((m) => m.status === "live")
        .slice(0, MAX_LIVE_MATCHES)
        .map(async (m) => {
          const { data } = await db.rpc<LiveScorecardDoc | null>(
            "ensure_live_scorecard",
            { p_match_id: m.id },
          );
          if (data) {
            m.innings = liveScorecardInnings(
              m as { status?: unknown; innings?: Record<string, unknown>[] },
              data,
            ).innings;
          }
          const perf = data
            ? livePerformanceOf(data, id, Number(m.balls_per_over) || 6)
            : null;
          const match = matchOf(String(m.id));
          return perf && match ? { ...perf, match } : null;
        }),
    )
  ).filter((p) => p !== null);

  const batting = battingRows.map((b) => ({
    id: b.id,
    match_id: b.match_id,
    innings_id: b.innings_id,
    batting_position: b.batting_position,
    runs_scored: b.runs_scored,
    balls_faced: b.balls_faced,
    fours: b.fours,
    sixes: b.sixes,
    is_out: b.is_out,
    dismissal_type: b.dismissal_type,
    bowler_id: b.bowler_id,
    fielder_id: b.fielder_id,
    created_at: b.created_at,
    bowler: nameOf(b.bowler_id),
    fielder: nameOf(b.fielder_id),
    match: matchOf(b.match_id),
  })) as unknown as PlayerBattingPerformance[];
  const bowling = bowlingRows.map((b) => ({
    id: b.id,
    match_id: b.match_id,
    innings_id: b.innings_id,
    overs_bowled: b.overs_bowled,
    balls_bowled: b.balls_bowled,
    runs_conceded: b.runs_conceded,
    wickets_taken: b.wickets_taken,
    maidens: b.maidens,
    wides: b.wides,
    no_balls: b.no_balls,
    created_at: b.created_at,
    match: matchOf(b.match_id),
  })) as unknown as PlayerBowlingPerformance[];

  // Every record is a match played, one with only a catch in it too,
  // whatever the season asked for.
  const fielding = records.map((r) => ({
    match_id: r.match_id,
    created_at: r.match_date,
    catches: r.fielding?.catches ?? 0,
    stumpings: r.fielding?.stumpings ?? 0,
    run_outs: r.fielding?.run_outs ?? 0,
  }));

  const viewerId = currentUserData?.user?.id;
  const isSelf = viewerId === user.id;
  // Added by name, and nobody has signed in as them: whoever looks may be
  // them, or run a team of theirs. (An admin of its club has the link on the
  // team's page: that right is a read of its own.)
  const squads = teams.flatMap(({ team }) => (team ? [team] : []));
  const nobodyYet = user.is_placeholder
    ? namedPlayer(user, squads, seasonFigures(batting, bowling, fielding), records)
    : null;
  // Not a team that only took them along: it has no say over them.
  const theirTeam =
    nobodyYet && viewerId
      ? teams.find(
          ({ team: t, guest }) =>
            t && !guest && (leadsTeam(t, viewerId) || t.club?.owner_id === viewerId),
        )?.team
      : undefined;
  // Contact details are not on the public profile; the signed-in user sees
  // their own email from the session (no read).
  const ownEmail = isSelf ? (currentUserData?.user?.email ?? null) : null;

  // Contextual navigation resolution
  const trail = playerTrail();

  const matchesList: PlayerMatchItem[] = matchesData.map((m) => {
    const playerBat = batting.find((b) => b.match_id === m.id);
    const playerBowl = bowling.find((b) => b.match_id === m.id);
    return {
      ...m,
      playerBatting: playerBat
        ? {
            runs_scored: playerBat.runs_scored,
            balls_faced: playerBat.balls_faced,
            is_out: playerBat.is_out,
          }
        : null,
      playerBowling: playerBowl
        ? {
            wickets_taken: playerBowl.wickets_taken,
            runs_conceded: playerBowl.runs_conceded,
            overs_bowled: playerBowl.overs_bowled,
          }
        : null,
    } as unknown as PlayerMatchItem;
  });

  const ownTools = isSelf && (
    <>
      <EditProfileDialog currentName={user.full_name ?? ""} current={user} />
      <EditUsernameDialog currentUsername={user.username ?? ""} />
      <InviteDialog />
    </>
  );

  const aboutThem = !isSelf && (
    <ActionsSheet title={user.full_name} label="More about this player">
      <ReportButton kind="player" id={user.id} />
      <BlockButton whom={{ id: user.id, name: user.full_name }} />
    </ActionsSheet>
  );

  return (
    <PageContainer stack={false} className={pinnedPage}>
      {/* Phones: the screen's own bar instead of the header. */}
      <ScreenBar
        className="mb-4 md:hidden"
        backHref={parentOf(trail)}
        backLabel={backLabelOf(trail)}
        action={
          <>
            {!isSelf && (
              <EntityActions
                kind="player"
                id={user.id}
                name={user.full_name}
              />
            )}
            <ShareProfileButton name={user.full_name} iconOnly />
            {isSelf && (
              <ActionsSheet title={user.full_name} label="Profile actions">
                {ownTools}
              </ActionsSheet>
            )}
            {aboutThem}
          </>
        }
      />
      <PageTrail crumbs={trail} current={user.full_name} className="mb-4" />

      <PlayerHeader
        name={user.full_name}
        role={playingRoleLabel(user.playing_role) ?? undefined}
        detail={playerDetailLine(user, [
          user.username ? `@${user.username}` : null,
        ])}
        // Public pages hold no contact details: say this one is theirs
        // alone (P10).
        privateNote={
          ownEmail ? `${ownEmail} (only you can see this)` : undefined
        }
        photoUrl={user.avatar_url}
        actions={
          <>
            {!isSelf && (
              <EntityActions kind="player" id={user.id} name={user.full_name} />
            )}
            <ShareProfileButton name={user.full_name} />
            {ownTools}
            {aboutThem}
          </>
        }
      >
        {teams.length > 0 && <ProfileTeams teams={teams} />}
      </PlayerHeader>
      <PinnedTitle>{user.full_name}</PinnedTitle>

      {isSelf && (
        <div className="mt-4 space-y-4 empty:hidden">
          <MyClaims uid={user.id} onOwnPage />
          {records.length === 0 && (
            <FindMyself uid={user.id} noMatches offered />
          )}
        </div>
      )}

      {/* Career figures first, then the innings, matches and teams. */}
      <ContentSheet className="mt-4 sm:mt-5">
        <PlayerActivityTabs
          teams={teams}
          batting={batting}
          bowling={bowling}
          matches={matchesList}
          matchesLoaded={listsMatches}
          hasMatches={records.length > 0 || matchesList.length > 0}
          initialTab={tab}
          statistics={
            <SeasonStatistics
              batting={batting}
              bowling={bowling}
              fielding={fielding}
              between={
                <>
                  {livePerformances.length > 0 && (
                    <LivePerformanceCard performances={livePerformances} />
                  )}
                  <RecentForm batting={batting} bowling={bowling} />
                </>
              }
            />
          }
        />
        {nobodyYet && (
          <div className="mt-6 space-y-4">
            {theirTeam && (
              <TheirLink
                player={nobodyYet}
                team={{ id: theirTeam.id, name: theirTeam.name }}
              />
            )}
            <IsThisYou player={nobodyYet} askNow={me === "1"} />
          </div>
        )}
        {isSelf && records.length > 0 && (
          <div className="mt-6">
            <FindMyself uid={user.id} noMatches={false} offered />
          </div>
        )}
      </ContentSheet>
    </PageContainer>
  );
}

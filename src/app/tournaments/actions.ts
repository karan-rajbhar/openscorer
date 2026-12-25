"use server";

import { allowanceRefusal } from "~/lib/allowance";
import { createServerClient } from "~/lib/firebase/server";
import {
  canManageTeam,
  isClubAdminOf,
  organises,
  type TeamChoice,
  teamChoiceOf,
  teamsRunBy,
} from "~/lib/firebase/permissions";
import { refreshLiveMatchesFor } from "~/lib/firebase/live-sync";
import { createTeamQuick } from "~/app/teams/actions";
import { ensureUserProfile } from "~/lib/firebase/user-profile";
import { teamSnapshot } from "~/lib/firebase/team-snapshot";
import type { TeamSnapshot } from "~/lib/firebase/types";
import { idOfRequest, inTurn, madeBefore } from "~/lib/made-once";
import { withTimes, type TimetablePlan } from "~/lib/timetable";
import { checked, timetablePlanInput } from "~/app/matches/input";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  fixtureRulesOf,
  isTournamentOver,
  meetingsOf,
  TOURNAMENT_STATUSES,
  tournamentRulesFrom,
  tournamentShapeFrom,
} from "./rules";

export async function createTournament(formData: FormData) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  await ensureUserProfile(db, user);

  const name = (formData.get("name") as string)?.trim();
  if (!name) return { error: "Tournament name is required" };

  const clubId = (formData.get("club_id") as string) || null;

  const rules = tournamentRulesFrom(formData);
  if ("error" in rules) return { error: rules.error };
  const shape = tournamentShapeFrom(formData);
  if ("error" in shape) return { error: shape.error };

  if (clubId) {
    const { data: club } = await db
      .from("clubs")
      .select("owner_id")
      .eq("id", clubId)
      .single();

    if (!club) {
      return { error: "The selected club does not exist" };
    }

    if (!(await isClubAdminOf(db, clubId, user.id, club))) {
      return {
        error: "You are not authorized to create a tournament under this club",
      };
    }
  }

  const request = idOfRequest(
    "tournaments",
    user.id,
    formData.get("request_id"),
  );
  if (request.error) return { error: request.error };

  return inTurn(db, request.id, async () => {
    const before = await madeBefore(db, "tournaments", request.id);
    const refusal = before ? null : await allowanceRefusal(db, "tournament");
    if (refusal) return { error: refusal };

    const { data, error } = before
      ? { data: before, error: null }
      : await db
          .from("tournaments")
          .insert({
            ...(request.id ? { id: request.id } : {}),
            name,
            description: (formData.get("description") as string) || null,
            ...shape,
            match_format: rules.match_format,
            overs_per_innings: rules.overs_per_innings,
            match_days: rules.match_days,
            ...(rules.wickets_per_innings !== null
              ? { wickets_per_innings: rules.wickets_per_innings }
              : {}),
            ...(formData.has("last_man_stands")
              ? { last_man_stands: formData.get("last_man_stands") === "true" }
              : {}),
            venue: (formData.get("venue") as string) || null,
            club_id: clubId,
            created_by: user.id,
            status: "upcoming",
          })
          .select("id")
          .single();

    if (error) {
      console.error("createTournament:", error);
      return { error: error.message };
    }

    revalidatePath("/tournaments");
    if (clubId) {
      revalidatePath(`/clubs/${clubId}`);
    }
    // Its teams come first: the points table is empty until they are in.
    redirect(`/tournaments/${data.id}?tab=teams`);
  });
}

/**
 * Works the points table out again after a change that is saved. False when
 * it could not be: logged, and the tournament's next result does it.
 */
async function updateTable(
  db: Awaited<ReturnType<typeof createServerClient>>,
  tournamentId: string,
): Promise<boolean> {
  const { error } = await db.rpc("recalculate_tournament_standings", {
    p_tournament_id: tournamentId,
  });
  if (error) console.error("The points table was not updated:", error);
  return !error;
}

/** Refusal for new teams or fixtures once a tournament is over. */
const OVER = "This tournament is over";

/** The tournament's club, and the refusal when it is over. */
async function openTournament(
  db: Awaited<ReturnType<typeof createServerClient>>,
  tournamentId: string,
): Promise<{ clubId: string | null; error: string | null }> {
  const { data } = await db
    .from("tournaments")
    .select("club_id, status")
    .eq("id", tournamentId)
    .maybeSingle();
  return {
    clubId: data?.club_id ?? null,
    error: isTournamentOver(data?.status) ? OVER : null,
  };
}

/**
 * The teams for an organiser's "Register team" dialog, in name order: those
 * they run, and those that asked to play or played in this tournament
 * before. Read when the dialog opens, not with every view of the tournament
 * page. Anyone else gets none (their own teams come with the page).
 */
export async function getRegistrableTeams(
  tournamentId: string,
): Promise<{
  data: TeamChoice[];
  /** The teams in it or waiting: not offered again. */
  registered: string[];
  error: string | null;
}> {
  const none = { data: [], registered: [] };
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { ...none, error: "You must be signed in" };
  if (!(await organises(db, tournamentId, user.id))) {
    return { ...none, error: null };
  }
  const [mine, { data: before, error }, { data: entered }] = await Promise.all([
    teamsRunBy(db, user.id),
    db
      .from("tournament_registrations")
      .select("team_id, status, team:teams(id, name, short_name, roster)")
      .eq("tournament_id", tournamentId)
      .eq("status", "rejected"),
    db
      .from("tournament_registrations")
      .select("team_id")
      .eq("tournament_id", tournamentId)
      .in("status", ["pending", "confirmed"]),
  ]);
  if (error) return { ...none, error: error.message };
  const teams = new Map(mine.map((team) => [team.id, team]));
  for (const { team } of before ?? []) {
    if (team && !Array.isArray(team)) {
      const choice = teamChoiceOf(team as Record<string, unknown>);
      teams.set(choice.id, choice);
    }
  }
  return {
    data: [...teams.values()].sort((a, b) => a.name.localeCompare(b.name)),
    registered: (entered ?? []).map((r) => String(r.team_id)),
    error: null,
  };
}

/**
 * Writes a team's registration: a new row, or the old one of a team
 * rejected or withdrawn before. Refuses a team already in or waiting.
 * Answers its id, or the error to show.
 */
async function saveRegistration(
  db: Awaited<ReturnType<typeof createServerClient>>,
  tournamentId: string,
  teamId: string,
  fields: { registered_by: string; status: string; payment_status: string },
  /** The caller runs the team; else it must have been registered before. */
  runsTeam: boolean,
): Promise<{ id: string | null; error: string | null }> {
  const { data: previous } = await db
    .from("tournament_registrations")
    .select("id, status")
    .eq("tournament_id", tournamentId)
    .eq("team_id", teamId)
    .maybeSingle();
  if (previous?.status === "pending" || previous?.status === "confirmed") {
    return { id: null, error: "This team is already registered" };
  }
  // An organiser scores the tournament's matches, and they count in the
  // players' figures: a team is put in by the people who run it.
  if (!previous && !runsTeam) {
    return {
      id: null,
      error:
        "Only the people who run this team can enter it. Send its captain the tournament's link: they register the team and you confirm it",
    };
  }
  const { data: added, error } = previous
    ? await db
        .from("tournament_registrations")
        .update({
          ...fields,
          registered_at: new Date().toISOString(),
          approved_by: null,
          approved_at: null,
        })
        .eq("id", previous.id)
    : await db
        .from("tournament_registrations")
        .insert({ tournament_id: tournamentId, team_id: teamId, ...fields })
        .select("id")
        .single();
  if (error) {
    console.error("registerTeamForTournament error:", error);
    return { id: null, error: error.message };
  }
  return { id: (previous ?? added)?.id ?? null, error: null };
}

export async function registerTeamForTournament(
  tournamentId: string,
  teamId: string,
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in to register a team" };

  await ensureUserProfile(db, user);

  const tourn = await openTournament(db, tournamentId);
  if (tourn.error) return { error: tourn.error };

  const isTournAdmin = await organises(
    db,
    tournamentId,
    user.id,
  );
  const isTeamRep = await canManageTeam(db, teamId, user.id);

  if (!isTournAdmin && !isTeamRep) {
    return {
      error: "You can only register teams that you represent or manage.",
    };
  }

  const refusal = await allowanceRefusal(db, "entry");
  if (refusal) return { error: refusal };

  // Organisers add their teams directly; anyone else's request waits.
  const status = isTournAdmin ? "confirmed" : "pending";
  const { id: entryId, error: regError } = await saveRegistration(
    db,
    tournamentId,
    teamId,
    {
      registered_by: user.id,
      status,
      payment_status: isTournAdmin ? "paid" : "pending",
    },
    isTeamRep,
  );
  if (regError) return { error: regError };

  // Initialise the team's row in the points table.
  if (status === "confirmed") await updateTable(db, tournamentId);

  revalidatePath(`/tournaments/${tournamentId}`);
  if (tourn.clubId) revalidatePath(`/clubs/${tourn.clubId}`);
  return { success: true, status, ...(entryId ? { entryId } : {}) };
}

/**
 * A new team made for a tournament and entered in it at once, so nobody
 * leaves the tournament to make one first. `team` with an `error`: it was
 * made but could not be entered, and can be from the list. `requestId`: see
 * `made-once`.
 */
export async function createTournamentTeam(
  tournamentId: string,
  name: string,
  shortName?: string,
  requestId?: string,
): Promise<{
  team: { id: string; name: string; short_name: string | null } | null;
  status?: string;
  entryId?: string;
  error: string | null;
}> {
  // Asked first: a team is not made for a tournament that takes none.
  const db = await createServerClient();
  const { error: closed } = await openTournament(db, tournamentId);
  if (closed) return { team: null, error: closed };
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    return { team: null, error: "You must be logged in to create a team" };
  }
  const request = idOfRequest("teams", user.id, requestId);
  if (request.error) return { team: null, error: request.error };

  return inTurn(db, request.id && `entry-${request.id}`, async () => {
    // Two of one name could not be told apart in the points table.
    const { data: entries } = await db
      .from("tournament_registrations")
      .select("id, team_id, status, team:teams(id, name, short_name)")
      .eq("tournament_id", tournamentId)
      .in("status", ["pending", "confirmed"]);
    const teamOf = (e: { team?: unknown }) =>
      e.team as { id: string; name: string; short_name: string | null } | null;
    // The request's own, made and entered when it was sent before.
    const before = (entries ?? []).find(
      (e) => request.id && e.team_id === request.id,
    );
    if (before) {
      return {
        team: teamOf(before),
        status: String(before.status),
        entryId: before.id,
        error: null,
      };
    }
    const wanted = name.trim().toLowerCase();
    const same = (entries ?? [])
      .map((e) => teamOf(e)?.name ?? "")
      .find((other) => other.trim().toLowerCase() === wanted);
    if (same) {
      return {
        team: null,
        error: `${same} is already in this tournament. Use another name.`,
      };
    }
    const { data: team, error } = await createTeamQuick(name, shortName, requestId);
    if (!team) {
      return { team: null, error: error ?? "The team could not be created" };
    }
    const entered = await registerTeamForTournament(tournamentId, team.id);
    return {
      team: { id: team.id, name: team.name, short_name: team.short_name },
      status: "status" in entered ? entered.status : undefined,
      entryId: "entryId" in entered ? entered.entryId : undefined,
      error: entered.error ?? null,
    };
  });
}

export async function refreshTournamentStandings(tournamentId: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const canManage = await organises(
    db,
    tournamentId,
    user.id,
  );
  if (!canManage) {
    return { error: "Only tournament organizers can refresh standings" };
  }

  const { error } = await db.rpc("recalculate_tournament_standings", {
    p_tournament_id: tournamentId,
  });

  if (error) {
    console.error("refreshTournamentStandings error:", error);
    return { error: error.message };
  }

  revalidatePath(`/tournaments/${tournamentId}`);
  return { success: true };
}

export async function overridePointsTableEntry(
  tournamentId: string,
  teamId: string,
  adjustment: number,
  reason?: string | null,
  qualificationStatus?: "in_contention" | "qualified" | "eliminated",
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const isTournAdmin = await organises(
    db,
    tournamentId,
    user.id,
  );
  if (!isTournAdmin) {
    return {
      error: "Only tournament organizers can modify points table entries.",
    };
  }

  const { error } = await db
    .from("tournament_standings")
    .update({
      points_adjustment: adjustment,
      adjustment_reason: reason ?? null,
      qualification_status: qualificationStatus ?? "in_contention",
    })
    .eq("tournament_id", tournamentId)
    .eq("team_id", teamId);

  if (error) {
    console.error("overridePointsTableEntry error:", error);
    return { error: error.message };
  }

  // Recalculate to apply adjustment to total points
  const updated = await updateTable(db, tournamentId);
  revalidatePath(`/tournaments/${tournamentId}`);
  if (!updated) {
    return {
      error:
        "The adjustment is saved, but the points could not be worked out again. Save it once more in a moment.",
    };
  }
  return { success: true };
}

const REGISTRATION_DECISIONS: ReadonlySet<string> = new Set([
  "confirmed",
  "rejected",
]);

/**
 * Confirm or reject a registration. The organiser check runs against the
 * tournament the registration belongs to; `_tournamentId` (what the page
 * sent) is not trusted for it.
 */
export async function updateRegistrationStatus(
  registrationId: string,
  _tournamentId: string,
  status: "confirmed" | "rejected",
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  if (!REGISTRATION_DECISIONS.has(status)) {
    return { error: "Unknown registration status" };
  }

  const { data: registration } = await db
    .from("tournament_registrations")
    .select("tournament_id, status")
    .eq("id", registrationId)
    .maybeSingle();
  const tournamentId = registration?.tournament_id as string | undefined;

  const isTournAdmin =
    !!tournamentId &&
    (await organises(db, tournamentId, user.id));
  if (!isTournAdmin) {
    return {
      error: "Only tournament organizers can approve or reject registrations.",
    };
  }

  const { error } = await db
    .from("tournament_registrations")
    .update({
      status,
      approved_by: user.id,
      approved_at: new Date().toISOString(),
    })
    .eq("id", registrationId);

  if (error) {
    console.error("updateRegistrationStatus error:", error);
    return { error: error.message };
  }

  // The team joins the points table, or leaves it once rejected.
  if (status === "confirmed" || registration?.status === "confirmed") {
    await updateTable(db, tournamentId);
  }

  revalidatePath(`/tournaments/${tournamentId}`);
  return { success: true };
}

/**
 * Round-robin fixtures for the confirmed teams, one round a day (or, with
 * `every: "week"`, one a week, on the first match's weekday: a club that
 * plays on Sundays) starting at `firstMatchAt` (an ISO timestamp the
 * organiser's browser builds from their local day and time). Without it:
 * the start date (or today) at 10:00 UTC. A `plan` says more than `every`:
 * how the matches of a day follow each other, and on how many pitches (an
 * app from before has none). Matches take the rules the match
 * wizard would (`fixtureRulesOf`); a pair that already has a fixture gets
 * none, so generating again, from a stale page or by a second organiser,
 * creates no fixture twice. Where everyone meets everyone twice, the second
 * half follows the first: a pair with one fixture gets the other.
 */
export async function generateTournamentFixtures(
  tournamentId: string,
  firstMatchAt?: string,
  every: "day" | "week" = "day",
  plan?: TimetablePlan,
): ReturnType<typeof makeFixtures> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  await ensureUserProfile(db, user);

  const isTournAdmin = await organises(
    db,
    tournamentId,
    user.id,
  );
  if (!isTournAdmin) {
    return {
      error: "Only tournament organizers can generate round-robin fixtures.",
    };
  }

  const chosen = firstMatchAt ? new Date(firstMatchAt) : null;
  if (chosen && Number.isNaN(chosen.getTime())) {
    return { error: "Pick the first match's day and time" };
  }
  const asked = plan && checked(timetablePlanInput, plan);
  if (asked && "error" in asked) return { error: asked.error };

  return inTurn(db, `matches-${tournamentId}`, () =>
    makeFixtures(db, user, tournamentId, chosen, every, asked?.value),
  );
}

/** What `generateTournamentFixtures` does when it is its turn. */
async function makeFixtures(
  db: Awaited<ReturnType<typeof createServerClient>>,
  user: { id: string },
  tournamentId: string,
  chosen: Date | null,
  every: "day" | "week",
  plan: TimetablePlan | undefined,
) {
  const { byEntry, missingFixtures, roundAt } = await import(
    "~/lib/tournament-scheduler"
  );

  // Fetch tournament details
  const { data: tournament, error: tourError } = await db
    .from("tournaments")
    .select(
      "id, name, status, tournament_format, match_format, overs_per_innings, custom_overs, match_days, venue, start_date, club_id, wickets_per_innings, last_man_stands, golden_ball, season_id",
    )
    .eq("id", tournamentId)
    .single();

  if (tourError || !tournament)
    return { error: tourError?.message ?? "Tournament not found" };
  if (isTournamentOver(tournament.status)) return { error: OVER };
  const rules = fixtureRulesOf(tournament);

  // Fetch confirmed teams
  const { data: regs, error: regError } = await db
    .from("tournament_registrations")
    .select(
      "id, team_id, registered_at, team:teams(id, name, short_name, logo_url, primary_color, secondary_color)",
    )
    .eq("tournament_id", tournamentId)
    .eq("status", "confirmed");

  if (regError) return { error: regError.message };
  if (!regs || regs.length < 2)
    return {
      error: "At least 2 confirmed teams are required to generate fixtures.",
    };

  const { data: made, error: madeError } = await db
    .from("matches")
    .select("team1_id, team2_id, stage")
    .eq("tournament_id", tournamentId);
  if (madeError) return { error: madeError.message };
  const teamIds = [...regs]
    .sort(byEntry)
    .map((r) => r.team_id)
    .filter(Boolean) as string[];
  const meetings = meetingsOf(tournament.tournament_format);
  const pairings = missingFixtures(teamIds, made ?? [], meetings);
  if (pairings.length === 0) {
    const all = meetings > 1 ? "both its fixtures" : "a fixture";
    return { error: `Every pair of teams already has ${all}.` };
  }

  const teamById = new Map<string, TeamSnapshot>();
  regs.forEach((r) => {
    if (r.team && !Array.isArray(r.team)) {
      teamById.set(r.team_id, teamSnapshot(r.team as TeamSnapshot));
    }
  });

  const fallback = new Date(
    tournament.start_date
      ? `${tournament.start_date}T10:00:00.000Z`
      : new Date().toISOString().slice(0, 10) + "T10:00:00.000Z",
  );
  const startDate =
    chosen ?? (Number.isNaN(fallback.getTime()) ? new Date() : fallback);

  const all = pairings.map((p) => {
    const team1 = teamById.get(p.homeTeamId) ?? null;
    const team2 = teamById.get(p.awayTeamId) ?? null;
    const team1Name = team1?.name ?? "Team 1";
    const team2Name = team2?.name ?? "Team 2";

    return {
      title: `${team1Name} vs ${team2Name} (Round ${p.round})`,
      ...rules,
      team1_id: p.homeTeamId,
      team2_id: p.awayTeamId,
      team1_snapshot: team1,
      team2_snapshot: team2,
      tournament_id: tournament.id,
      club_id: tournament.club_id,
      season_id: tournament.season_id,
      last_man_stands: tournament.last_man_stands ?? false,
      golden_ball: tournament.golden_ball ?? false,
      venue: tournament.venue,
      scheduled_at: roundAt(startDate, p.turn, every),
      status: "scheduled",
      created_by: user.id,
      match_admins: [user.id],
    };
  });
  const turns = pairings.map((p) => p.turn);
  const matchesToInsert = plan ? withTimes(all, turns, startDate, plan) : all;

  const refusal = await allowanceRefusal(
    db,
    "fixture",
    matchesToInsert.length,
  );
  if (refusal) return { error: refusal };

  const { error: insertError } = await db
    .from("matches")
    .insert(matchesToInsert);
  if (insertError) {
    console.error("Error inserting generated fixtures:", insertError);
    return { error: insertError.message };
  }

  revalidatePath(`/tournaments/${tournamentId}`);
  return { success: true, count: matchesToInsert.length };
}

export async function updateTournament(
  tournamentId: string,
  formData: FormData,
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const isTournAdmin = await organises(
    db,
    tournamentId,
    user.id,
  );
  if (!isTournAdmin) {
    return {
      error: "Only tournament organizers or club admins can edit this tournament",
    };
  }

  const name = (formData.get("name") as string)?.trim();
  if (!name) return { error: "Tournament name is required" };

  const description = (formData.get("description") as string)?.trim() || null;
  const venue = (formData.get("venue") as string)?.trim() || null;
  const season_id = (formData.get("season_id") as string) || null;
  // `is_public` is not taken from the form: a private flag would hide the
  // tournament's page only, as browsers may read every tournament and club.

  const rules = tournamentRulesFrom(formData);
  if ("error" in rules) return { error: rules.error };
  const { match_format, overs_per_innings, wickets_per_innings, match_days } =
    rules;

  const rawStatus = (formData.get("status") as string | null) || null;
  if (rawStatus && !TOURNAMENT_STATUSES.has(rawStatus)) {
    return { error: "Unknown tournament status" };
  }
  const shape = tournamentShapeFrom(formData);
  if ("error" in shape) return { error: shape.error };

  // A form that does not ask leaves these as they are: saving there used
  // to switch both off.
  const last_man_stands = formData.has("last_man_stands")
    ? formData.get("last_man_stands") === "true"
    : undefined;
  const golden_ball = formData.has("golden_ball")
    ? formData.get("golden_ball") === "true"
    : undefined;

  const { data: currentTourn, error: readError } = await db
    .from("tournaments")
    .select("club_id, tournament_format")
    .eq("id", tournamentId)
    .single();
  if (readError) return { error: readError.message };
  const clubBefore = currentTourn?.club_id ?? null;
  // Another club comes from the app's form for a new one: an earlier try,
  // whose answer was lost, had made it already. The app's edit form always
  // sends the club it is in, and its maker may no longer run that one.
  const club_id = formData.has("club_id")
    ? (formData.get("club_id") as string) || null
    : clubBefore;
  if (
    club_id &&
    club_id !== clubBefore &&
    !(await isClubAdminOf(db, club_id, user.id))
  ) {
    return { error: "Only the club's admins can add tournaments to it" };
  }

  const { error } = await db
    .from("tournaments")
    .update({
      name,
      description,
      club_id,
      ...shape,
      match_format,
      overs_per_innings,
      match_days,
      ...(wickets_per_innings !== null ? { wickets_per_innings } : {}),
      ...(rawStatus ? { status: rawStatus } : {}),
      ...(last_man_stands !== undefined ? { last_man_stands } : {}),
      ...(golden_ball !== undefined ? { golden_ball } : {}),
      venue,
      season_id: season_id && season_id !== "none" ? season_id : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", tournamentId);

  if (error) {
    console.error("updateTournament error:", error);
    return { error: error.message };
  }

  // A league's table leaves its final out, a cup's counts it.
  const formatBefore = currentTourn?.tournament_format ?? "league";
  if (formatBefore !== shape.tournament_format) {
    await updateTable(db, tournamentId);
  }
  await refreshLiveMatchesFor(db, { tournamentId });

  revalidatePath(`/tournaments/${tournamentId}`);
  revalidatePath("/tournaments");
  if (clubBefore) revalidatePath(`/clubs/${clubBefore}`);
  if (club_id) revalidatePath(`/clubs/${club_id}`);

  return { success: true };
}

/** Writes a tournament's status and nothing else, for its organisers. */
async function setStatus(
  tournamentId: string,
  status: "completed" | "ongoing",
  refusal: string,
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  const isTournAdmin = await organises(
    db,
    tournamentId,
    user.id,
  );
  if (!isTournAdmin) return { error: refusal };

  const { data: current } = await db
    .from("tournaments")
    .select("club_id")
    .eq("id", tournamentId)
    .single();

  const { error } = await db
    .from("tournaments")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", tournamentId);
  if (error) {
    console.error(`A tournament was not set to ${status}:`, error);
    return { error: error.message };
  }

  await refreshLiveMatchesFor(db, { tournamentId });
  revalidatePath(`/tournaments/${tournamentId}`);
  revalidatePath("/tournaments");
  if (current?.club_id) revalidatePath(`/clubs/${current.club_id}`);
  return { success: true as const };
}

/**
 * Closes a tournament whose end date has passed (T12). Registrations,
 * generated fixtures and new rounds stop, as for any completed tournament
 * (`isTournamentOver`).
 */
export async function completeTournament(tournamentId: string) {
  return setStatus(
    tournamentId,
    "completed",
    "Only tournament organizers or club admins can close this tournament",
  );
}

/** Opens one that is over again. What others changed meanwhile stays. */
export async function reopenTournament(tournamentId: string) {
  return setStatus(
    tournamentId,
    "ongoing",
    "Only tournament organizers or club admins can open this tournament again",
  );
}

/**
 * Deletes a tournament with its registrations and points table, and its
 * fixtures that never started (`delete_unplayed_fixtures`, the cleanup of
 * `delete_match`). Matches that started or finished stay, outside any
 * tournament.
 */
export async function deleteTournament(tournamentId: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const isTournAdmin = await organises(
    db,
    tournamentId,
    user.id,
  );
  if (!isTournAdmin) {
    return {
      error:
        "Only tournament organizers or club admins can delete this tournament",
    };
  }

  const { data: tournament } = await db
    .from("tournaments")
    .select("club_id")
    .eq("id", tournamentId)
    .single();

  const { error: fixturesError } = await db.rpc("delete_unplayed_fixtures", {
    p_tournament_id: tournamentId,
  });
  if (fixturesError) {
    console.error("deleteTournament fixtures error:", fixturesError);
    return { error: fixturesError.message };
  }

  // Its auction goes with it, while the tournament still says who may.
  const { error: auctionError } = await db.rpc("delete_auction", {
    p_tournament_id: tournamentId,
  });
  if (auctionError) {
    console.error("deleteTournament auction error:", auctionError);
    return { error: auctionError.message };
  }

  const { error } = await db
    .from("tournaments")
    .delete()
    .eq("id", tournamentId);

  if (error) {
    console.error("deleteTournament error:", error);
    return { error: error.message };
  }

  revalidatePath("/tournaments");
  if (tournament?.club_id) {
    revalidatePath(`/clubs/${tournament.club_id}`);
  }

  return { success: true };
}


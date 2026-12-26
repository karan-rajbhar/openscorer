"use server";

import { allowanceRefusal } from "~/lib/allowance";
import { revalidatePath } from "next/cache";
import { prefixSearch } from "~/lib/firebase/search";
import { createServerClient } from "~/lib/firebase/server";
import { answerOf, mayScore } from "~/lib/firebase/permissions";
import { CLUB_ADMIN_ROLES, leadsTeam } from "~/lib/firebase/who-may";
import { refreshLiveState } from "~/lib/firebase/live-sync";
import {
  inningsEndEventOf,
  matchEventOf,
  notifyFollowersAfter,
  progressEventOf,
  type MatchProgress,
} from "~/lib/push/notify";
import { CANNOT_BE_ADDED } from "~/lib/blocks/store";
import { ensureUserProfile } from "~/lib/firebase/user-profile";
import { isHere } from "~/lib/former-player";
import { teamSnapshot } from "~/lib/firebase/team-snapshot";
import {
  closeOfPlayOf,
  isTwoInningsMatch,
  MATCH_DAYS,
} from "~/lib/multi-innings";
import type { CloseOfPlay, InningsRow, PlayBreak } from "~/lib/firebase/types";
import { refreshLiveMatchesFor } from "~/lib/firebase/live-sync";
import { idOfRequest, inTurn, madeBefore } from "~/lib/made-once";
import { invalidateMatchCache } from "~/lib/match-cache";
import { claimsAfterMatch } from "~/lib/claims/follow-up";
import { afterDeleteHref } from "~/lib/match-delete";
import type { DeleteMatchResult } from "~/lib/firebase/rpc/delete-match";
import type {
  MatchChangeReply,
  MatchChangeRequest,
} from "~/lib/firebase/rpc/match-changes";
import type { AbandonParams, MatchSettingsUpdate } from "~/lib/match-changes";
import { friendlyError, isTryAgain } from "./errors";
import {
  abandonInput,
  checked,
  matchSettingsInput,
  newMatchInput,
  playActionInput,
  playerIdInput,
  tossDecisionInput,
} from "./input";
import type {
  BallEvent,
  MatchFormData,
  ScoringState,
  ExtraType,
  NoBallRuns,
} from "./types";
import { getMatch } from "./queries";
import { calculatePlayerOfTheMatch } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import type { ScoringDelta } from "~/lib/scoring-delta";
import type { ScoreBasis } from "~/lib/score-basis";

/**
 * The innings, overs and days a new match is made with: a Test always has
 * two innings a side and may have no overs limit; a Custom match may have
 * two innings; a two-innings match has 1 to 5 days. Or why not.
 */
function matchShapeOf(
  formData: MatchFormData,
):
  | { twoInnings: boolean; overs: number | null; days: number | null }
  | { error: string } {
  const twoInnings =
    formData.matchFormat === "Test" || formData.inningsPerSide === 2;
  const overs = formData.oversPerInnings;
  const oversOk =
    overs === null ? twoInnings : Number.isInteger(overs) && overs >= 1;
  if (!oversOk) return { error: "Overs per innings must be at least 1" };
  if (!twoInnings) return { twoInnings, overs, days: null };
  const days = formData.days ?? (formData.matchFormat === "Test" ? 5 : 1);
  if (!Number.isInteger(days) || days < MATCH_DAYS.min || days > MATCH_DAYS.max) {
    return {
      error: `Days must be between ${MATCH_DAYS.min} and ${MATCH_DAYS.max}`,
    };
  }
  return { twoInnings, overs, days };
}

/**
 * Two teams of a tournament meet again: what its organisers said of a match of
 * theirs that nobody won (`matches.through`) no longer stands.
 */
async function takeBackThrough(
  db: Awaited<ReturnType<typeof createServerClient>>,
  tournamentId: string,
  teamIds: string[],
): Promise<void> {
  const { data } = await db
    .from("matches")
    .select("id, through")
    .eq("tournament_id", tournamentId)
    .in("team1_id", teamIds)
    .in("team2_id", teamIds);
  for (const { id, through } of data ?? []) {
    if (!through) continue;
    await db.from("matches").update({ through: null }).eq("id", id);
    await refreshLiveState(db, id);
    invalidateMatchCache(id);
  }
}

/**
 * Who scores a new match besides `uid`, or why it is not made: only people
 * with an account who are named in `scorersOf`, a match that `uid` may score
 * (so no stranger's id is taken), and nobody who blocked them. For each 2
 * reads, and that match.
 */
async function alsoScoring(
  db: Awaited<ReturnType<typeof createServerClient>>,
  uid: string,
  { scorerIds = [], scorersOf }: MatchFormData,
): Promise<{ ids: string[]; error: null } | { error: string }> {
  const ids = [...new Set(scorerIds)].filter((id) => id !== uid);
  if (ids.length === 0) return { ids, error: null };
  const [match, users] = await Promise.all([
    scorersOf
      ? db
          .from("matches")
          .select("created_by, match_admins, club_id, tournament_id")
          .eq("id", scorersOf)
          .maybeSingle()
          .then(answerOf)
      : null,
    db.from("users").select(CANDIDATE_FIELDS).in("id", ids).then(answerOf),
  ]);
  const named = [match?.created_by, ...(match?.match_admins ?? [])];
  const people = withAccounts(users).filter((u) => named.includes(u.id));
  const theirs = match !== null && (await mayScore(db, match, uid));
  if (!theirs || people.length < ids.length) {
    return {
      error:
        "Somebody here did not score the last match with you. Take them off and try again.",
    };
  }
  for (const { id, full_name } of people) {
    const { error } = await db.rpc("assert_may_add", { p_user_id: id });
    if (!error) continue;
    return {
      error:
        error.message === CANNOT_BE_ADDED
          ? `${full_name} cannot be added. Take them off and try again.`
          : friendlyError(error.message),
    };
  }
  return { ids, error: null };
}

/** `requestId`: see `~/lib/made-once`. */
export async function createMatch(sent: MatchFormData, requestId?: string) {
  const db = await createServerClient();
  const {
    data: { user },
    error: authError,
  } = await db.auth.getUser();
  if (authError || !user) {
    return { data: null, error: "You must be logged in to create a match" };
  }
  const input = checked(newMatchInput, sent);
  if ("error" in input) return { data: null, error: input.error };
  const formData: MatchFormData = input.value;

  await ensureUserProfile(db, user);

  if (!formData.team1Id || !formData.team2Id) {
    return { data: null, error: "Both Team 1 and Team 2 must be selected" };
  }
  if (formData.team1Id === formData.team2Id) {
    return { data: null, error: "Team 1 and Team 2 must be different teams" };
  }
  const shape = matchShapeOf(formData);
  if ("error" in shape) return { data: null, error: shape.error };
  const { twoInnings, overs, days } = shape;

  // Parallel fetch of Team 1, Team 2, and optional tournament/registration context
  const [
    teamsRes,
    tournamentRes,
    playerMembershipsRes,
    tournRegsRes,
  ] = await Promise.all([
    db
      .from("teams")
      .select(
        "id, name, short_name, logo_url, primary_color, secondary_color, created_by, captain_id, vice_captain_id, club_id",
      )
      .in("id", [formData.team1Id, formData.team2Id]),
    formData.tournamentId
      ? db
          .from("tournaments")
          .select(
            "id, created_by, club_id, season_id, last_man_stands, golden_ball, knockout_made_at",
          )
          .eq("id", formData.tournamentId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db
      .from("team_players")
      .select("team_id")
      .eq("user_id", user.id)
      .in("team_id", [formData.team1Id, formData.team2Id]),
    formData.tournamentId
      ? db
          .from("tournament_registrations")
          .select("team_id, status")
          .eq("tournament_id", formData.tournamentId)
          .in("team_id", [formData.team1Id, formData.team2Id])
      : Promise.resolve({ data: null, error: null }),
  ]);

  const teams = teamsRes.data ?? [];
  const team1 = teams.find((t) => t.id === formData.team1Id);
  const team2 = teams.find((t) => t.id === formData.team2Id);

  if (!team1) {
    return { data: null, error: "Selected Team 1 does not exist" };
  }
  if (!team2) {
    return { data: null, error: "Selected opponent team does not exist" };
  }

  // A tournament match counts for the tournament's club and season and
  // plays its special rules, whatever the form sent (as its generated
  // fixtures do).
  const tournament = formData.tournamentId ? tournamentRes.data : null;
  const clubId = formData.tournamentId
    ? (tournament?.club_id ?? null)
    : formData.clubId || null;

  // Collect relevant club IDs to check admin / ownership in one batch
  const relevantClubIds = Array.from(
    new Set(
      [team1.club_id, team2.club_id, clubId].filter((id): id is string =>
        Boolean(id),
      ),
    ),
  );

  const [clubsRes, clubMembershipsRes] =
    relevantClubIds.length > 0
      ? await Promise.all([
          db
            .from("clubs")
            .select("id, owner_id")
            .in("id", relevantClubIds),
          db
            .from("club_memberships")
            .select("club_id")
            .eq("user_id", user.id)
            .in("club_id", relevantClubIds)
            .in("role", CLUB_ADMIN_ROLES)
            .eq("status", "active"),
        ])
      : [{ data: [] }, { data: [] }];

  const adminClubIds = new Set<string>();
  for (const c of clubsRes.data ?? []) {
    if (c.owner_id === user.id) adminClubIds.add(c.id);
  }
  for (const m of clubMembershipsRes.data ?? []) {
    if (m.club_id) adminClubIds.add(m.club_id);
  }
  const isClubAdmin = (clubId?: string | null) =>
    Boolean(clubId && adminClubIds.has(clubId));

  const myTeamIds = new Set(
    (playerMembershipsRes.data ?? [])
      .map((p) => p.team_id)
      .filter((id): id is string => Boolean(id)),
  );

  // Authorization check for Team 1
  const isTeam1Mine = leadsTeam(team1, user.id);

  const isTournamentAdmin = Boolean(
    tournament &&
      (tournament.created_by === user.id || isClubAdmin(tournament.club_id)),
  );

  const isWithTeam1 =
    isTeam1Mine || myTeamIds.has(team1.id) || isClubAdmin(team1.club_id);
  const isAuthorized = isWithTeam1 || isTournamentAdmin;

  if (!isAuthorized) {
    return {
      data: null,
      error:
        "You do not have permission to create matches for Team 1. You must be an owner, captain, or squad member of Team 1, or an administrator of the linked club or tournament.",
    };
  }

  // Validate tournamentId association if provided
  if (formData.tournamentId) {
    if (!tournament) {
      return { data: null, error: "Selected tournament does not exist" };
    }

    // A match made by hand tells who goes on in a knockout.
    if (tournament.knockout_made_at && !isTournamentAdmin) {
      return {
        data: null,
        error: "Only the tournament's organisers add matches to its knockout",
      };
    }

    // Only confirmed teams play: a request still waiting does not count.
    const registeredTeamIds = new Set(
      (tournRegsRes.data ?? [])
        .filter((r) => r.status === "confirmed")
        .map((r) => r.team_id),
    );

    if (!registeredTeamIds.has(formData.team2Id)) {
      return {
        data: null,
        error: "The selected opponent team is not registered in this tournament.",
      };
    }

    // Only organisers may bring in a host side the tournament has not
    // confirmed (the match counts in its points table), and only their own:
    // running a tournament gives no say over other people's teams.
    if (
      !(isTournamentAdmin && isWithTeam1) &&
      !registeredTeamIds.has(formData.team1Id)
    ) {
      return {
        data: null,
        error: "Team 1 is not registered in this tournament.",
      };
    }
  }

  // Validate the club chosen for a match outside a tournament
  if (!formData.tournamentId && clubId) {
    const club = (clubsRes.data ?? []).find((c) => c.id === clubId);
    if (!club) {
      return { data: null, error: "Selected club does not exist" };
    }

    if (!isClubAdmin(clubId) && team1.club_id !== clubId) {
      return {
        data: null,
        error:
          "You can only link matches to a club you manage or that your team belongs to.",
      };
    }
  }

  // Validate Team 2 (Opponent) eligibility under Option 1
  if (!formData.tournamentId) {
    if (clubId) {
      const isTeam2InClub = team2.club_id === clubId;
      const isTeam2Mine = leadsTeam(team2, user.id);

      if (!isTeam2InClub && !isTeam2Mine) {
        return {
          data: null,
          error:
            "For club matches, the opponent team must belong to the club or be a squad you manage.",
        };
      }
    } else {
      // Independent match: opponent must be managed/created by user
      const isTeam2Authorized =
        leadsTeam(team2, user.id) ||
        isClubAdmin(team2.club_id) ||
        myTeamIds.has(formData.team2Id);

      if (!isTeam2Authorized) {
        return {
          data: null,
          error:
            "You can only select an opponent team you manage, or create a new opponent team for this match. You cannot schedule matches against other clubs' official teams without authorization.",
        };
      }
    }
  }

  const request = idOfRequest("matches", user.id, requestId);
  if (request.error) return { data: null, error: request.error };

  return inTurn(db, request.id, async () => {
    const before = await madeBefore(db, "matches", request.id);
    if (before) {
      // Who scores it too may be known only since the first try.
      const named: string[] = before.match_admins ?? [];
      const since = formData.scorerIds?.filter((id) => !named.includes(id));
      const more = await alsoScoring(db, user.id, { ...formData, scorerIds: since });
      for (const id of more.error === null ? more.ids : []) {
        await db.rpc("change_match_scorer", {
          p_match_id: before.id,
          p_user_id: id,
          p_scores: true,
        });
      }
      return { data: before, error: null };
    }
    const others = await alsoScoring(db, user.id, formData);
    if (others.error !== null) return { data: null, error: others.error };
    const refusal = await allowanceRefusal(db, "match");
    if (refusal) return { data: null, error: refusal };

    const { data: match, error: matchError } = await db
      .from("matches")
      .insert({
        ...(request.id ? { id: request.id } : {}),
        title: formData.title || `${team1.name} vs ${team2.name}`,
        match_format: formData.matchFormat,
        overs_per_innings: overs,
        // Two innings a side (a Test): the days, and play starts on day 1.
        innings_per_side: twoInnings ? 2 : null,
        days,
        current_day: twoInnings ? 1 : null,
        balls_per_over: formData.ballsPerOver ?? 6,
        max_balls_per_over: formData.maxBallsPerOver ?? null,
        wide_counts_as_ball_faced: formData.wideCountsAsBallFaced ?? false,
        wide_runs_to_batsman: formData.wideRunsToBatsman ?? false,
        noball_extras_to_batsman: formData.noballExtrasToBatsman ?? false,
        free_hit: formData.freeHit ?? null,
        noball_counts_as_ball_faced: formData.noBallCountsAsBallFaced ?? null,
        team1_id: formData.team1Id,
        team2_id: formData.team2Id,
        team1_snapshot: teamSnapshot(team1),
        team2_snapshot: teamSnapshot(team2),
        venue: formData.venue,
        scheduled_at: formData.scheduledAt,
        umpire1_name: formData.umpire1Name,
        umpire2_name: formData.umpire2Name,
        club_id: clubId,
        // Only a club match has sides that count for a club; "both" is the
        // default, so it is not stored.
        club_side:
          clubId && formData.clubSide && formData.clubSide !== "both"
            ? formData.clubSide
            : null,
        tournament_id: formData.tournamentId,
        wickets_per_innings: formData.wicketsPerInnings ?? 10,
        ...(tournament
          ? {
              season_id: tournament.season_id ?? null,
              last_man_stands: tournament.last_man_stands ?? false,
              golden_ball: tournament.golden_ball ?? false,
            }
          : {
              season_id: formData.seasonId,
              last_man_stands: formData.lastManStands ?? false,
              golden_ball: formData.goldenBall ?? false,
            }),
        created_by: user.id,
        match_admins: [user.id, ...others.ids],
        status: "scheduled",
      })
      .select()
      .single();
    if (matchError) {
      console.error("Error creating match:", matchError);
      return { data: null, error: matchError.message };
    }
    if (tournament && isTournamentAdmin) {
      await takeBackThrough(db, tournament.id, [team1.id, team2.id]);
    }
    revalidatePath("/matches");
    return { data: match, error: null };
  });
}

/**
 * What to answer someone who may not do it, or null when they may; for an
 * action without a catch of its own, which a check that could not be made
 * would otherwise leave with no answer at all.
 */
async function adminRefusal(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  userId: string,
  refusal: string,
): Promise<string | null> {
  try {
    return (await checkMatchAdminAuth(db, matchId, userId)) ? null : refusal;
  } catch (err) {
    return friendlyError(err instanceof Error ? err.message : String(err));
  }
}

/**
 * A change to the match and its innings, all of it or none
 * (`rpc/match-changes.ts`, which also checks the caller's rights).
 * `refusal`: what to answer someone who may not.
 */
async function changeMatch(
  matchId: string,
  change: MatchChangeRequest,
  { signedOut, refusal }: { signedOut: string; refusal: string },
): Promise<{ success: boolean; error: string | null }> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return { success: false, error: signedOut };
    const { data, error } = await db.rpc<MatchChangeReply>("change_match", {
      p_match_id: matchId,
      p_change: change,
    });
    if (error) {
      console.error(`Changing the match (${change.kind}) failed:`, error);
      return {
        success: false,
        error: error.code === "42501" ? refusal : friendlyError(error.message),
      };
    }
    if (data?.refused) return { success: false, error: data.refused };
    if (change.kind === "end_early") {
      notifyFollowersAfter(matchId, "abandoned");
      claimsAfterMatch(db, matchId);
    }
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, error: null };
  } catch (err) {
    console.error(`Unexpected error changing the match (${change.kind}):`, err);
    return {
      success: false,
      error: friendlyError(
        err instanceof Error ? err.message : "The match could not be changed",
      ),
    };
  }
}

async function checkMatchAdminAuth(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  userId: string,
): Promise<boolean> {
  return (await matchAdminCheck(db, matchId, userId)).allowed;
}

/**
 * checkMatchAdminAuth, also answering where the match stood (from the same
 * read), so an action can tell what it changed (`progressEventOf`). Throws
 * when the database did not answer: that is not a "no" (`answerOf`).
 */
async function matchAdminCheck(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  userId: string,
): Promise<{ allowed: boolean; match: MatchProgress | null }> {
  const match = answerOf(
    await db
      .from("matches")
      .select(
        "created_by, match_admins, club_id, tournament_id, status, current_innings",
      )
      .eq("id", matchId)
      .single(),
  );
  if (!match) return { allowed: false, match: null };
  return { allowed: await mayScore(db, match, userId), match };
}

/**
 * What a finished match needs however it finished (a delivery, End
 * innings, an edit, penalty runs, a retirement): its tournament and club
 * pages revalidated, the automatic player of the match, and the players
 * somebody is to have once it is over ("This is me"). Never fails the
 * action that finished it.
 */
async function afterMatchCompleted(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
): Promise<void> {
  try {
    const { data: matchData } = await db
      .from("matches")
      .select("tournament_id, club_id")
      .eq("id", matchId)
      .single();
    if (matchData?.tournament_id) {
      revalidatePath(`/tournaments/${matchData.tournament_id}`);
      revalidatePath("/tournaments");
    }
    if (matchData?.club_id) {
      revalidatePath(`/clubs/${matchData.club_id}`);
      revalidatePath("/clubs");
    }
    await autoAssignPlayerOfTheMatch(matchId);
  } catch (err) {
    console.error("After the match completed:", err);
  }
  claimsAfterMatch(db, matchId);
}

/**
 * What an action other than a delivery changed (an edit, penalty runs, a
 * retirement), handled as `recordBall` handles a delivery: followers hear
 * about the result or the innings break, and a match it finished gets
 * `afterMatchCompleted`.
 */
async function settleProgress(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  before: MatchProgress | null,
  after: MatchProgress | null | undefined,
): Promise<void> {
  const progress = progressEventOf(before, after);
  if (!progress) return;
  notifyFollowersAfter(matchId, progress.event, progress.state);
  if (progress.event === "result") await afterMatchCompleted(db, matchId);
}

/**
 * settleProgress for an action answered with the committed documents: the
 * match as committed, read again only when the reply could not carry it.
 * Never fails the action.
 */
async function settleProgressAfterEvent(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  before: MatchProgress | null,
  reply: { delta: ScoringDelta | null } | null,
): Promise<void> {
  if (!before || before.status === "completed") return;
  try {
    let after: MatchProgress | null = reply?.delta?.match ?? null;
    if (!after) {
      const { data } = await db
        .from("matches")
        .select("status, current_innings, result_description")
        .eq("id", matchId)
        .single();
      after = data;
    }
    await settleProgress(db, matchId, before, after);
  } catch (err) {
    console.error("Could not settle the change:", err);
  }
}

/**
 * Innings 1 of a match being started. When it is there already, either
 * another scorer started the match (refused) or an earlier start stopped
 * before writing the match, whose innings this one takes over.
 */
async function openFirstInnings(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  battingTeamId: string,
): Promise<{ innings: Record<string, unknown> } | { error: string }> {
  const { data, error } = await db
    .from("innings")
    .insert({ match_id: matchId, team_id: battingTeamId, innings_number: 1 })
    .select()
    .single();
  if (!error) return { innings: data };
  const { data: match } = await db
    .from("matches")
    .select("status")
    .eq("id", matchId)
    .single();
  if (match?.status !== "scheduled") {
    return { error: "This match has already started" };
  }
  const { data: leftover } = await db
    .from("innings")
    .update({ team_id: battingTeamId })
    .eq("match_id", matchId)
    .eq("innings_number", 1)
    .select()
    .single();
  return leftover
    ? { innings: leftover }
    : { error: friendlyError(error.message) };
}

/** The side the toss sends in to bat, for a match still to start. */
function battingSideOf(
  match: { status: string | null; team1_id: string; team2_id: string },
  tossWinnerId: string,
  tossDecision: "bat" | "bowl",
): string | { error: string } {
  if (match.status !== "scheduled") {
    return { error: "This match has already started" };
  }
  if (tossWinnerId !== match.team1_id && tossWinnerId !== match.team2_id) {
    return { error: "Choose the team that won the toss" };
  }
  if (tossDecision === "bat") return tossWinnerId;
  return tossWinnerId === match.team1_id ? match.team2_id : match.team1_id;
}

export async function startMatch(
  matchId: string,
  tossWinnerId: string,
  tossDecision: "bat" | "bowl",
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) {
    return { data: null, error: "You must be logged in to start the match" };
  }

  const refusal = await adminRefusal(
    db,
    matchId,
    user.id,
    "Only match administrators or scorers can start this match",
  );
  if (refusal) return { data: null, error: refusal };

  const { data: match, error: matchError } = await db
    .from("matches")
    .select("status, team1_id, team2_id")
    .eq("id", matchId)
    .single();
  if (matchError || !match) {
    return { data: null, error: "Match not found" };
  }
  const decision = checked(tossDecisionInput, tossDecision);
  if ("error" in decision) return { data: null, error: decision.error };
  const battingTeamId = battingSideOf(match, tossWinnerId, tossDecision);
  if (typeof battingTeamId !== "string") {
    return { data: null, error: battingTeamId.error };
  }
  // The innings first: a start that fails there leaves the match as it was.
  const opened = await openFirstInnings(db, matchId, battingTeamId);
  if ("error" in opened) return { data: null, error: opened.error };
  const innings = opened.innings;
  const { error: updateError } = await db
    .from("matches")
    .update({
      status: "live",
      toss_winner_team_id: tossWinnerId,
      toss_decision: tossDecision,
      actual_start_time: new Date().toISOString(),
      current_innings: 1,
      current_over: 0,
      current_ball: 0,
    })
    .eq("id", matchId);
  if (updateError) {
    return { data: null, error: friendlyError(updateError.message) };
  }
  await refreshLiveState(db, matchId);
  notifyFollowersAfter(matchId, "started");
  invalidateMatchCache(matchId);
  revalidatePath(`/matches/${matchId}`);
  return { data: { match, innings }, error: null };
}

export async function recordBall(params: {
  matchId: string;
  bowlerId: string;
  batsmanId: string;
  /** Null: the last batter bats on alone. */
  nonStrikerId: string | null;
  event: BallEvent;
  /** Idempotency key (offline queue id): a replay is not recorded twice. */
  clientActionId?: string | null;
  /** The score it was entered against: refused when that has moved on. */
  basis?: ScoreBasis | null;
}): Promise<{
  data: ScoringState | null;
  error: string | null;
  /** The committed documents, for the scoring screen (see scoring-delta). */
  delta?: ScoringDelta | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();

    if (!user) {
      return { data: null, error: "You must be logged in to record scores" };
    }

    // record_ball checks scoring rights inside its transaction (same rule as
    // checkMatchAdminAuth, from the match it already reads), so checking here
    // too would only cost an extra read per ball.
    const { data: reply, error } = await db.rpc<{
      result: ScoringState;
      delta: ScoringDelta | null;
    }>("record_ball", {
      p_with_delta: true,
      p_match_id: params.matchId,
      p_bowler_id: params.bowlerId,
      p_batsman_id: params.batsmanId,
      p_non_striker_id: params.nonStrikerId,
      p_runs_scored: params.event.runsScored ?? 0,
      p_extras: params.event.extras ?? 0,
      p_extra_type: params.event.extraType ?? null,
      p_is_wicket: params.event.isWicket ?? false,
      p_dismissal_type: params.event.dismissalType ?? null,
      p_fielder_id: params.event.fielderId ?? null,
      p_commentary: params.event.commentary ?? null,
      p_dismissed_player_id: params.event.dismissedPlayerId ?? null,
      p_shot_zone: params.event.shotZone ?? undefined,
      p_no_ball_runs: params.event.noBallRuns ?? null,
      p_client_action_id: params.clientActionId ?? null,
      p_basis: params.basis ?? null,
    });
    if (error) {
      console.error("record_ball failed:", error);
      return { data: null, error: friendlyError(error.message) };
    }
    const data = reply?.result ?? null;
    notifyFollowersAfter(params.matchId, matchEventOf(data), data);
    invalidateMatchCache(params.matchId);
    revalidatePath(`/matches/${params.matchId}`);

    if (data?.match_completed) await afterMatchCompleted(db, params.matchId);

    return { data, error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in recordBall:", err);
    return {
      data: null,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to record delivery",
      ),
    };
  }
}

export async function undoLastBall(
  matchId: string,
  clientActionId?: string | null,
  basis?: ScoreBasis | null,
): Promise<{
  data: ScoringState | null;
  error: string | null;
  /** The committed documents (null when one was deleted: re-read). */
  delta?: ScoringDelta | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();

    if (!user) {
      return { data: null, error: "You must be logged in to undo deliveries" };
    }

    const isAuthorized = await checkMatchAdminAuth(db, matchId, user.id);
    if (!isAuthorized) {
      return {
        data: null,
        error:
          "Only match administrators or designated scorers can undo deliveries",
      };
    }

    const { data: reply, error } = await db.rpc<{
      result: ScoringState;
      delta: ScoringDelta | null;
    }>("undo_last_ball", {
      p_with_delta: true,
      p_match_id: matchId,
      p_client_action_id: clientActionId ?? null,
      p_basis: basis ?? null,
    });
    if (error) {
      console.error("undo_last_ball failed:", error);
      return { data: null, error: friendlyError(error.message) };
    }
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    return { data: reply?.result ?? null, error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in undoLastBall:", err);
    return {
      data: null,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to undo last ball",
      ),
    };
  }
}

/** `nonStrikerId` null: the last batter bats on alone. */
export async function setCurrentBatsmen(
  matchId: string,
  strikerId: string,
  nonStrikerId: string | null,
  clientActionId?: string | null,
  basis?: ScoreBasis | null,
): Promise<{ error: string | null; delta?: ScoringDelta | null }> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();

    if (!user) {
      return { error: "You must be logged in to set batsmen" };
    }

    // Scoring rights are checked inside the engine's transaction (same
    // rule as checkMatchAdminAuth, from the match it reads anyway).
    const { data: reply, error } = await db.rpc<{
      delta: ScoringDelta | null;
    }>("set_current_batsmen", {
      p_with_delta: true,
      p_match_id: matchId,
      p_striker_id: strikerId,
      p_non_striker_id: nonStrikerId,
      p_client_action_id: clientActionId ?? null,
      p_basis: basis ?? null,
    });
    if (error) {
      console.error("set_current_batsmen failed:", error);
      if (error.message.includes("not_authorized")) {
        return {
          error:
            "Only match administrators or designated scorers can set batsmen",
        };
      }
      return { error: friendlyError(error.message) };
    }
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    return { error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in setCurrentBatsmen:", err);
    return {
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to set current batsmen",
      ),
    };
  }
}

export async function setCurrentBowler(
  matchId: string,
  bowlerId: string,
  clientActionId?: string | null,
  basis?: ScoreBasis | null,
): Promise<{ error: string | null; delta?: ScoringDelta | null }> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();

    if (!user) {
      return { error: "You must be logged in to set bowler" };
    }

    // Scoring rights are checked inside the engine's transaction (same
    // rule as checkMatchAdminAuth, from the match it reads anyway).
    const { data: reply, error } = await db.rpc<{
      delta: ScoringDelta | null;
    }>("set_current_bowler", {
      p_with_delta: true,
      p_match_id: matchId,
      p_bowler_id: bowlerId,
      p_client_action_id: clientActionId ?? null,
      p_basis: basis ?? null,
    });
    if (error) {
      console.error("set_current_bowler failed:", error);
      if (error.message.includes("not_authorized")) {
        return {
          error:
            "Only match administrators or designated scorers can set bowler",
        };
      }
      return { error: friendlyError(error.message) };
    }
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    return { error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in setCurrentBowler:", err);
    return {
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to set current bowler",
      ),
    };
  }
}

/**
 * `inningsNumber`: the innings the scorer meant to end; once it has ended
 * (or is not the current one) this does nothing (see `end_innings`).
 */
/**
 * The reply reports a match this call finished. A queued End innings
 * replayed after the match ended changes nothing (it names an ended
 * innings) and must not pick the player of the match again over the
 * scorer's choice.
 */
function finishedNow(
  state: ScoringState | null,
  before: MatchProgress | null,
): boolean {
  return Boolean(state?.match_completed) && before?.status !== "completed";
}

export async function endInnings(
  matchId: string,
  clientActionId?: string | null,
  inningsNumber?: number | null,
  /** A two-innings match's batting side declared (Law 15). */
  declared = false,
): Promise<{ data: ScoringState | null; error: string | null }> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();

    if (!user) {
      return { data: null, error: "You must be logged in to end innings" };
    }

    const { allowed, match: before } = await matchAdminCheck(
      db,
      matchId,
      user.id,
    );
    if (!allowed) {
      return {
        data: null,
        error:
          "Only match administrators or designated scorers can end innings",
      };
    }

    const { data, error } = await db.rpc("end_innings", {
      p_match_id: matchId,
      p_client_action_id: clientActionId ?? null,
      p_innings_number: inningsNumber ?? null,
      p_declared: declared,
    });
    if (error) {
      console.error("end_innings failed:", error);
      return { data: null, error: friendlyError(error.message) };
    }
    notifyFollowersAfter(
      matchId,
      inningsEndEventOf(data as ScoringState),
      data as ScoringState,
    );
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);

    if (finishedNow(data as ScoringState, before)) {
      await afterMatchCompleted(db, matchId);
    }

    return { data: data as ScoringState, error: null };
  } catch (err) {
    console.error("Unexpected error in endInnings:", err);
    return {
      data: null,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to end innings",
      ),
    };
  }
}

/**
 * What to answer when a player is of neither side of a match, or null when
 * they are of one: in its squad, or with a part in the match, as a guest who
 * came in for somebody has.
 */
async function sideRefusal(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  playerId: string,
): Promise<string | null> {
  const { data: match, error: unread } = await db
    .from("matches")
    .select("team1_id, team2_id")
    .eq("id", matchId)
    .single();
  if (unread) return friendlyError(unread.message);
  const [squads, played] = await Promise.all([
    db
      .from("team_players")
      .select("id")
      .in("team_id", [match.team1_id, match.team2_id])
      .eq("user_id", playerId),
    db
      .from("innings")
      .select("batting, bowling, fall_of_wickets")
      .eq("match_id", matchId),
  ]);
  const failed = squads.error ?? played.error;
  if (failed) return friendlyError(failed.message);
  const innings = (played.data ?? []) as Partial<InningsRow>[];
  const isPart = innings.some(
    (i) =>
      [...(i.batting ?? []), ...(i.bowling ?? [])].some(
        (p) => p.user_id === playerId,
      ) || i.fall_of_wickets?.some((f) => f.fielder_id === playerId),
  );
  return squads.data?.length || isPart
    ? null
    : "Choose a player from one of the two sides";
}

export async function setPlayerOfTheMatch(
  matchId: string,
  playerId: string,
): Promise<{ success: boolean; error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) {
    return { success: false, error: "You must be logged in" };
  }

  const refusal = await adminRefusal(
    db,
    matchId,
    user.id,
    "Only match administrators can set the Player of the Match",
  );
  if (refusal) return { success: false, error: refusal };
  const player = checked(playerIdInput, playerId);
  if ("error" in player) return { success: false, error: player.error };

  // The scorer's screen may have the id they had before ("This is me").
  const { data: now, error: unread } = await db.rpc<Record<string, string>>("players_now", {
    p_match_id: matchId,
    p_user_ids: [playerId],
  });
  if (unread) return { success: false, error: friendlyError(unread.message) };
  const id = now?.[playerId] ?? playerId;
  const neither = await sideRefusal(db, matchId, id);
  if (neither) return { success: false, error: neither };

  const { error } = await db
    .from("matches")
    .update({ player_of_the_match_id: id })
    .eq("id", matchId);

  if (error) {
    console.error("setPlayerOfTheMatch failed:", error);
    return { success: false, error: friendlyError(error.message) };
  }

  await refreshLiveState(db, matchId);
  invalidateMatchCache(matchId);
  revalidatePath(`/matches/${matchId}`);
  revalidatePath(`/matches/${matchId}/score`);
  return { success: true, error: null };
}

/**
 * Automatically calculates and awards Player of the Match using cricket analytics impact scoring.
 * Not exported: every export of this file is a server action anyone can
 * call, and this one checks no caller (`afterMatchCompleted`'s callers
 * have).
 */
async function autoAssignPlayerOfTheMatch(
  matchId: string,
): Promise<{ success: boolean; potmId: string | null; error: string | null }> {
  try {
    const matchRes = await getMatch(matchId, { skipCache: true });
    if (matchRes.error || !matchRes.data) {
      return {
        success: false,
        potmId: null,
        error: matchRes.error ?? "Match not found",
      };
    }
    const match = matchRes.data as Match;
    const topPlayer = calculatePlayerOfTheMatch(match);
    if (!topPlayer) {
      return {
        success: false,
        potmId: null,
        error: "No eligible players found",
      };
    }

    const db = await createServerClient();
    const { error } = await db
      .from("matches")
      .update({ player_of_the_match_id: topPlayer.playerId })
      .eq("id", matchId);

    if (error) {
      console.error("autoAssignPlayerOfTheMatch failed:", error);
      return {
        success: false,
        potmId: null,
        error: friendlyError(error.message),
      };
    }

    await refreshLiveState(db, matchId);
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, potmId: topPlayer.playerId, error: null };
  } catch (err) {
    console.error("autoAssignPlayerOfTheMatch unexpected error:", err);
    return {
      success: false,
      potmId: null,
      error: "Failed to automatically assign Player of the Match",
    };
  }
}

/**
 * Sets a chase's DLS target and the overs it now has: the target on the
 * innings (the engine plays to it), both on `matches.dls_revision` so
 * viewers see the target was revised and the chase counts the new overs
 * (the engine ends the innings there too, `inningsLimits`).
 */
export async function updateDlsTarget(
  matchId: string,
  inningsId: string,
  targetRuns: number,
  revisedOvers: number,
): Promise<{ success: boolean; error: string | null }> {
  return changeMatch(
    matchId,
    { kind: "dls", inningsId, targetRuns, overs: revisedOvers },
    {
      signedOut: "You must be logged in",
      refusal: "Only match administrators can update the DLS target",
    },
  );
}

/** What a correction of the ball log answers with. */
interface Corrected {
  data: ScoringState | null;
  error: string | null;
  /** The committed documents (null when they do not tell all: re-read). */
  delta?: ScoringDelta | null;
}

export async function updateBall(params: {
  matchId: string;
  ballId: string;
  runsScored?: number;
  extras?: number;
  extraType?: ExtraType | null;
  isWicket?: boolean;
  dismissalType?: string | null;
  fielderId?: string | null;
  dismissedPlayerId?: string | null;
  batsmanId?: string | null;
  bowlerId?: string | null;
  /** On a no-ball: byes / leg byes rather than runs off the bat. */
  noBallRuns?: NoBallRuns | null;
  /** A wicket added after the batter batted on: who came in (`update_ball`). */
  laterBatterId?: string | null;
  /** Idempotency key (offline queue id): a replay is not applied twice. */
  clientActionId?: string | null;
}): Promise<Corrected> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();

    if (!user) {
      return { data: null, error: "You must be logged in to edit deliveries" };
    }

    const { allowed, match: before } = await matchAdminCheck(
      db,
      params.matchId,
      user.id,
    );
    if (!allowed) {
      return {
        data: null,
        error:
          "Only match administrators or designated scorers can edit deliveries",
      };
    }

    const { data: reply, error } = await db.rpc<{
      result: ScoringState;
      delta: ScoringDelta | null;
    }>("update_ball", {
      p_with_delta: true,
      p_match_id: params.matchId,
      p_ball_id: params.ballId,
      p_batsman_id: params.batsmanId ?? null,
      p_bowler_id: params.bowlerId ?? null,
      p_runs_scored: params.runsScored ?? 0,
      p_extras: params.extras ?? 0,
      p_extra_type: params.extraType ?? null,
      p_is_wicket: params.isWicket ?? false,
      p_dismissal_type: params.dismissalType ?? null,
      p_fielder_id: params.fielderId ?? null,
      p_dismissed_player_id: params.dismissedPlayerId ?? null,
      p_no_ball_runs: params.noBallRuns ?? null,
      p_later_batter_id: params.laterBatterId ?? null,
      p_client_action_id: params.clientActionId ?? null,
    });

    if (error) {
      console.error("update_ball failed:", error);
      return { data: null, error: friendlyError(error.message) };
    }

    const data = reply?.result ?? null;
    // An edit can finish the match or close the innings.
    await settleProgress(db, params.matchId, before, data);
    invalidateMatchCache(params.matchId);
    revalidatePath(`/matches/${params.matchId}`);
    revalidatePath(`/matches/${params.matchId}/score`);
    return { data, error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in updateBall:", err);
    return {
      data: null,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to update delivery",
      ),
    };
  }
}

/**
 * Runs a correction of who took part in balls (`swap_batters`,
 * `correct_over_bowler`) for a scorer of the match, then settles the match
 * as an edit does (it can finish the match or close an innings).
 */
async function runBallCorrection(
  matchId: string,
  rpcName: "swap_batters" | "correct_over_bowler",
  args: Record<string, unknown>,
): Promise<Corrected> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) {
      return { data: null, error: "You must be logged in to correct balls" };
    }
    const { allowed, match: before } = await matchAdminCheck(
      db,
      matchId,
      user.id,
    );
    if (!allowed) {
      return {
        data: null,
        error: "Only match administrators or designated scorers can correct balls",
      };
    }
    const { data: reply, error } = await db.rpc<{
      result: ScoringState;
      delta: ScoringDelta | null;
    }>(rpcName, {
      p_with_delta: true,
      p_match_id: matchId,
      ...args,
    });
    if (error) {
      console.error(`${rpcName} failed:`, error);
      return { data: null, error: friendlyError(error.message) };
    }
    const data = reply?.result ?? null;
    await settleProgress(db, matchId, before, data);
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { data, error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error(`Unexpected error in ${rpcName}:`, err);
    return {
      data: null,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to correct the balls",
      ),
    };
  }
}

/**
 * The batters were at the wrong ends from `fromBallId` to `toBallId` (null:
 * the end of the innings): they change places on every ball between.
 */
export async function swapBatters(params: {
  matchId: string;
  inningsId: string;
  fromBallId: string;
  toBallId?: string | null;
  /** Who faced the first of them: at the other end by now, it is made already. */
  strikerId?: string | null;
  /** Idempotency key (offline queue id): a replay is not applied twice. */
  clientActionId?: string | null;
}): Promise<Corrected> {
  return runBallCorrection(params.matchId, "swap_batters", {
    p_innings_id: params.inningsId,
    p_from_ball_id: params.fromBallId,
    p_to_ball_id: params.toBallId ?? null,
    p_striker_id: params.strikerId ?? null,
    p_client_action_id: params.clientActionId ?? null,
  });
}

/** Someone else bowled the whole over (`overNumber`, 0-based). */
export async function correctOverBowler(params: {
  matchId: string;
  inningsId: string;
  overNumber: number;
  bowlerId: string;
  /** Idempotency key (offline queue id): a replay is not applied twice. */
  clientActionId?: string | null;
}): Promise<Corrected> {
  return runBallCorrection(params.matchId, "correct_over_bowler", {
    p_innings_id: params.inningsId,
    p_over_number: params.overNumber,
    p_bowler_id: params.bowlerId,
    p_client_action_id: params.clientActionId ?? null,
  });
}

export async function startSuperOver(
  matchId: string,
  clientActionId?: string | null,
): Promise<{ data: ScoringState | null; error: string | null }> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();

    if (!user) {
      return { data: null, error: "You must be logged in to start a super over" };
    }

    const isAuthorized = await checkMatchAdminAuth(db, matchId, user.id);
    if (!isAuthorized) {
      return {
        data: null,
        error:
          "Only match administrators or designated scorers can start a super over",
      };
    }

    const { data, error } = await db.rpc("start_super_over", {
      p_match_id: matchId,
      p_client_action_id: clientActionId ?? null,
    });

    if (error) {
      console.error("start_super_over failed:", error);
      return { data: null, error: friendlyError(error.message) };
    }

    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { data: data as ScoringState, error: null };
  } catch (err) {
    console.error("Unexpected error in startSuperOver:", err);
    return {
      data: null,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to start super over",
      ),
    };
  }
}

/**
 * The follow-on in a two-innings match (`set_follow_on`): `enforce` makes
 * the side that batted second bat again; false lets the side that batted
 * first bat. Only before the third innings' first ball.
 */
export async function setFollowOn(
  matchId: string,
  enforce: boolean,
  clientActionId?: string | null,
): Promise<{ data: ScoringState | null; error: string | null }> {
  return scorerAction(matchId, "set_follow_on", {
    p_enforce: enforce,
    p_client_action_id: clientActionId ?? null,
  });
}

/**
 * Ends a live two-innings match as a draw (`draw_match`): the innings in
 * play closes where it stands and its figures join the players' records.
 */
export async function drawMatch(
  matchId: string,
  clientActionId?: string | null,
): Promise<{ data: ScoringState | null; error: string | null }> {
  return scorerAction(matchId, "draw_match", {
    p_client_action_id: clientActionId ?? null,
  });
}

/**
 * Rain ended the chase for good: the match ends by the par score (DLS), target
 * and result in one (`end_by_par`). `par` and `basis` are what the scorer's
 * screen said (`~/lib/end-by-par`); with another score by now nothing ends.
 */
export async function endMatchByPar(
  matchId: string,
  par: number,
  basis: ScoreBasis,
): Promise<{ data: ScoringState | null; error: string | null }> {
  return scorerAction(matchId, "end_by_par", { p_par: par, p_basis: basis });
}

/** A scoring procedure that is not about a ball, run for a match admin. */
async function scorerAction(
  matchId: string,
  rpc: "set_follow_on" | "draw_match" | "end_by_par",
  args: Record<string, unknown>,
): Promise<{ data: ScoringState | null; error: string | null }> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return { data: null, error: "You must be signed in to score" };
    const { allowed, match: before } = await matchAdminCheck(
      db,
      matchId,
      user.id,
    );
    if (!allowed) {
      return {
        data: null,
        error: "Only match administrators or designated scorers can do this",
      };
    }
    const { data, error } = await db.rpc(rpc, { p_match_id: matchId, ...args });
    if (error) {
      console.error(`${rpc} failed:`, error);
      return { data: null, error: friendlyError(error.message) };
    }
    await settleProgress(db, matchId, before, data as ScoringState);
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { data: data as ScoringState, error: null };
  } catch (err) {
    console.error(`Unexpected error in ${rpc}:`, err);
    return {
      data: null,
      error: friendlyError(err instanceof Error ? err.message : "Failed to save"),
    };
  }
}

/** What the scorer does with play in a two-innings match. */
export type PlayAction = "lunch" | "tea" | "stumps" | "resume" | "next_day";

/**
 * A break in a two-innings match's play, or play again: lunch, tea and
 * stumps (the end of the day, whose score is kept as its close of play)
 * set the break; "resume" takes it off on the same day (a break called by
 * mistake: stumps' close of play goes too), "next_day" starts the next
 * day's play after stumps. Viewers see it through `live_state`.
 */
export async function setPlayBreak(
  matchId: string,
  action: PlayAction,
): Promise<{ success: boolean; error: string | null }> {
  try {
    const input = checked(playActionInput, action);
    if ("error" in input) return { success: false, error: input.error };
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return { success: false, error: "You must be signed in to score" };
    if (!(await checkMatchAdminAuth(db, matchId, user.id))) {
      return {
        success: false,
        error: "Only match administrators or designated scorers can do this",
      };
    }
    const { data: match } = await db
      .from("matches")
      .select(
        "status, innings_per_side, current_innings, current_day, play_break, close_of_play",
      )
      .eq("id", matchId)
      .single();
    if (!match) return { success: false, error: "Match not found" };
    if (!isTwoInningsMatch(match)) {
      return { success: false, error: "Breaks and days are for two-innings matches" };
    }
    if (match.status !== "live") {
      return { success: false, error: "The match is not live" };
    }
    const patch = await playBreakPatch(db, matchId, match, action);
    if ("error" in patch) return { success: false, error: patch.error };
    const { error } = await db
      .from("matches")
      .update(patch.fields)
      .eq("id", matchId);
    if (error) return { success: false, error: friendlyError(error.message) };
    await refreshLiveState(db, matchId);
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, error: null };
  } catch (err) {
    console.error("Unexpected error in setPlayBreak:", err);
    return {
      success: false,
      error: friendlyError(err instanceof Error ? err.message : "Failed to save"),
    };
  }
}

/** The match fields a play action writes, or why it cannot be taken now. */
async function playBreakPatch(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  match: {
    current_innings?: number | null;
    current_day?: number | null;
    play_break?: PlayBreak | null;
    close_of_play?: CloseOfPlay[] | null;
  },
  action: PlayAction,
): Promise<{ fields: Record<string, unknown> } | { error: string }> {
  const day = match.current_day && match.current_day > 0 ? match.current_day : 1;
  const closes = (match.close_of_play ?? []).filter((c) => c.day !== day);
  if (action === "next_day") {
    if (match.play_break !== "stumps") {
      return { error: "Call stumps before starting the next day" };
    }
    return { fields: { play_break: null, current_day: day + 1 } };
  }
  if (action === "resume") {
    // Stumps called by mistake: the day goes on and its close goes.
    return {
      fields:
        match.play_break === "stumps"
          ? { play_break: null, close_of_play: closes }
          : { play_break: null },
    };
  }
  if (action !== "stumps") return { fields: { play_break: action } };
  return { fields: await stumpsFields(db, matchId, match, day, closes) };
}

/** Stumps: the break, and the score of the innings in play as the day's close. */
async function stumpsFields(
  db: Awaited<ReturnType<typeof createServerClient>>,
  matchId: string,
  match: { current_innings?: number | null },
  day: number,
  closes: CloseOfPlay[],
): Promise<Record<string, unknown>> {
  const { data: innings } = await db
    .from("innings")
    .select("innings_number, team_id, total_runs, total_wickets, total_balls")
    .eq("match_id", matchId)
    .eq("innings_number", match.current_innings ?? 1)
    .maybeSingle();
  return {
    play_break: "stumps",
    close_of_play: innings
      ? [...closes, closeOfPlayOf(day, innings)].sort((a, b) => a.day - b.day)
      : closes,
  };
}

export async function updateMatchSettings(
  matchId: string,
  sent: MatchSettingsUpdate,
): Promise<{ success: boolean; error: string | null }> {
  const input = checked(matchSettingsInput, sent);
  if ("error" in input) return { success: false, error: input.error };
  return changeMatch(
    matchId,
    { kind: "settings", settings: input.value },
    {
      signedOut: "You must be logged in to update match settings",
      refusal:
        "Only match administrators or designated scorers can update match settings",
    },
  );
}

export async function abandonMatch(
  matchId: string,
  sent: AbandonParams,
): Promise<{ success: boolean; error: string | null }> {
  const input = checked(abandonInput, sent);
  if ("error" in input) return { success: false, error: input.error };
  return changeMatch(
    matchId,
    { kind: "end_early", params: input.value },
    {
      signedOut: "You must be logged in to abandon a match",
      refusal:
        "Only match administrators or designated scorers can abandon a match",
    },
  );
}

/**
 * Delete a match, its scorecard and ball log, and take it out of players'
 * statistics, leaderboards and the points table (`delete_match` rpc, which
 * re-checks who may delete: the match creator, club admins, or the
 * tournament creator; not co-scorers). `confirmTitle` must equal the match
 * title (case-insensitive). Safe to retry.
 */
export async function deleteMatch(
  matchId: string,
  confirmTitle: string,
): Promise<{
  success: boolean;
  error: string | null;
  redirectTo?: string;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser();
    if (authError || !user) {
      return { success: false, error: "You must be signed in to delete a match" };
    }

    const { data, error } = await db.rpc<DeleteMatchResult>("delete_match", {
      p_match_id: matchId,
      p_confirm_title: confirmTitle,
    });
    if (error || !data) {
      const message = error?.message ?? "";
      if (message.includes("not_authorized")) {
        return {
          success: false,
          error:
            "Only the match creator, a club admin or the tournament organiser can delete this match",
        };
      }
      if (message.includes("confirm_title_mismatch")) {
        return {
          success: false,
          error: "The name you typed does not match this match",
        };
      }
      console.error("deleteMatch failed:", error);
      return {
        success: false,
        // It goes in steps, the match's own document last.
        error: isTryAgain(message)
          ? "The database did not answer, so this match may be only partly deleted. Delete it again to finish."
          : friendlyError(message || "Failed to delete match"),
      };
    }

    // Structured, so the deletion is traceable in Cloud Logging.
    console.info(
      JSON.stringify({
        event: "match_deleted",
        matchId,
        uid: user.id,
        alreadyDeleted: data.already_deleted,
        tournamentId: data.tournament_id,
        clubId: data.club_id,
        removed: data.removed,
      }),
    );
    claimsAfterMatch(db, matchId);

    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    revalidatePath("/matches");
    revalidatePath("/players", "layout");
    if (data.tournament_id) {
      revalidatePath(`/tournaments/${data.tournament_id}`);
      revalidatePath("/tournaments");
    }
    if (data.club_id) {
      revalidatePath(`/clubs/${data.club_id}`);
      revalidatePath("/clubs");
    }
    return { success: true, error: null, redirectTo: afterDeleteHref(data) };
  } catch (err) {
    console.error("Unexpected error in deleteMatch:", err);
    return {
      success: false,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to delete match",
      ),
    };
  }
}

export async function awardTeamPenalty(
  matchId: string,
  params: {
    teamId: string;
    runs: number;
    reason: string;
    type?: "penalty" | "bonus";
    clientActionId?: string | null;
    basis?: ScoreBasis | null;
  },
): Promise<{
  success: boolean;
  error: string | null;
  /** The committed documents (null when they are not enough: re-read). */
  delta?: ScoringDelta | null;
}> {
  try {
    const awardType = params.type ?? "penalty";
    const db = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser();
    if (authError || !user) {
      return { success: false, error: "You must be logged in to award penalty runs" };
    }

    const { allowed, match: before } = await matchAdminCheck(
      db,
      matchId,
      user.id,
    );
    if (!allowed) {
      return {
        success: false,
        error: "Only match administrators or designated scorers can award penalty runs",
      };
    }

    // Logged in the ball log and recomputed in one transaction, which also
    // refreshes live_state. To the batting side: at the current crease. To
    // the fielding side (Law 41.17): added to their latest innings (raising
    // the target), or credited to their upcoming innings when they have not
    // batted yet.
    const { data: reply, error: awardErr } = await db.rpc<{
      delta: ScoringDelta | null;
    }>("award_penalty_runs", {
      p_with_delta: true,
      p_match_id: matchId,
      p_runs: params.runs,
      p_type: awardType,
      p_reason: params.reason,
      p_team_id: params.teamId,
      p_client_action_id: params.clientActionId ?? null,
      p_basis: params.basis ?? null,
    });
    if (awardErr) {
      if (awardErr.message === "match_not_found") {
        return { success: false, error: "Match not found" };
      }
      if (awardErr.message === "no_open_innings") {
        return { success: false, error: "No active innings found to award penalty" };
      }
      return { success: false, error: friendlyError(awardErr.message) };
    }

    // Runs to the batting side can win the chase or end the innings.
    await settleProgressAfterEvent(db, matchId, before, reply);
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in awardTeamPenalty:", err);
    return {
      success: false,
      error: friendlyError(err instanceof Error ? err.message : "Failed to award penalty"),
    };
  }
}

export async function retirePlayer(
  matchId: string,
  params: {
    playerId: string;
    type: "retired_hurt" | "retired_out";
    reason?: string | null;
    clientActionId?: string | null;
    basis?: ScoreBasis | null;
  },
): Promise<{
  success: boolean;
  error: string | null;
  /** The committed documents (null when they are not enough: re-read). */
  delta?: ScoringDelta | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser();
    if (authError || !user) {
      return { success: false, error: "You must be logged in to retire a player" };
    }

    const { allowed, match: before } = await matchAdminCheck(
      db,
      matchId,
      user.id,
    );
    if (!allowed) {
      return {
        success: false,
        error: "Only match administrators or designated scorers can retire a player",
      };
    }

    const { data: reply, error: retireErr } = await db.rpc<{
      delta: ScoringDelta | null;
    }>("retire_batter", {
      p_with_delta: true,
      p_match_id: matchId,
      p_player_id: params.playerId,
      p_type: params.type,
      p_reason: params.reason ?? null,
      p_client_action_id: params.clientActionId ?? null,
      p_basis: params.basis ?? null,
    });

    if (retireErr) {
      console.error("retirePlayer failed:", retireErr);
      if (retireErr.message === "match_not_found") {
        return { success: false, error: "Match not found" };
      }
      if (retireErr.message === "no_open_innings") {
        return { success: false, error: "Active innings not found" };
      }
      return { success: false, error: friendlyError(retireErr.message) };
    }

    // Retired out for the last wicket ends the innings.
    await settleProgressAfterEvent(db, matchId, before, reply);
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in retirePlayer:", err);
    return {
      success: false,
      error: friendlyError(err instanceof Error ? err.message : "Failed to retire player"),
    };
  }
}

export async function updateTargetRuns(
  matchId: string,
  params: {
    targetRuns: number | null;
    overs?: number | null;
  },
): Promise<{ success: boolean; error: string | null }> {
  return changeMatch(
    matchId,
    {
      kind: "target",
      revision: { targetRuns: params?.targetRuns, overs: params?.overs },
    },
    {
      signedOut: "You must be logged in to update target",
      refusal:
        "Only match administrators or designated scorers can update target",
    },
  );
}

export async function reassignCurrentOverBowler(
  matchId: string,
  newBowlerId: string,
  clientActionId?: string | null,
): Promise<{
  success: boolean;
  error: string | null;
  delta?: ScoringDelta | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser();
    if (authError || !user) {
      return {
        success: false,
        error: "You must be logged in to modify bowler",
      };
    }

    const isMatchAdmin = await checkMatchAdminAuth(db, matchId, user.id);
    if (!isMatchAdmin) {
      return {
        success: false,
        error:
          "Only match administrators or designated scorers can reassign bowler",
      };
    }

    // Refuses a bowler who cannot bowl this over, before any ball moves.
    const { error: bowlerErr } = await db.rpc("set_current_bowler", {
      p_match_id: matchId,
      p_bowler_id: newBowlerId,
    });
    if (bowlerErr) {
      return { success: false, error: friendlyError(bowlerErr.message) };
    }

    // Credits the over's latest bowler's deliveries to the new bowler and
    // recomputes the innings.
    const { data: reply, error: reassignErr } = await db.rpc<{
      delta: ScoringDelta | null;
    }>("reassign_over_bowler", {
      p_with_delta: true,
      p_match_id: matchId,
      p_bowler_id: newBowlerId,
      p_client_action_id: clientActionId ?? null,
    });
    if (reassignErr) {
      console.error("Failed to reassign the over to the new bowler:", reassignErr);
      if (reassignErr.message === "match_not_found") {
        return { success: false, error: "Match not found" };
      }
      if (reassignErr.message === "no_open_innings") {
        return { success: false, error: "Innings not found" };
      }
      return { success: false, error: friendlyError(reassignErr.message) };
    }

    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in reassignCurrentOverBowler:", err);
    return {
      success: false,
      error: friendlyError(
        err instanceof Error
          ? err.message
          : "Failed to reassign current over bowler",
      ),
    };
  }
}

/**
 * The wrong player was recorded as batting: everything the current
 * innings' ball log has for `fromId` goes to `toId` (see `replace_batter`).
 */
export async function replaceBatter(
  matchId: string,
  fromId: string,
  toId: string,
  clientActionId?: string | null,
): Promise<{
  success: boolean;
  error: string | null;
  delta?: ScoringDelta | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser();
    if (authError || !user) {
      return { success: false, error: "You must be logged in to change a batter" };
    }
    const isMatchAdmin = await checkMatchAdminAuth(db, matchId, user.id);
    if (!isMatchAdmin) {
      return {
        success: false,
        error: "Only match administrators or designated scorers can change a batter",
      };
    }
    const { data: reply, error } = await db.rpc<{
      delta: ScoringDelta | null;
    }>("replace_batter", {
      p_with_delta: true,
      p_match_id: matchId,
      p_from_id: fromId,
      p_to_id: toId,
      p_client_action_id: clientActionId ?? null,
    });
    if (error) return { success: false, error: friendlyError(error.message) };
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, error: null, delta: reply?.delta ?? null };
  } catch (err) {
    console.error("Unexpected error in replaceBatter:", err);
    return {
      success: false,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to change the batter",
      ),
    };
  }
}

/**
 * A player recorded by mistake, replaced throughout the match, during it
 * or after (`replace_player`): their batting, bowling, fielding and any
 * player-of-the-match award go to `toId`, a squad player who has no part
 * in the match yet; the scorecards and statistics follow.
 */
/** The player just replaced, if they never signed in: maybe a duplicate. */
export interface ReplacedPlayer {
  /** Matches they still have: none, and they can simply be removed. */
  otherMatches: number;
}

export async function replacePlayerInMatch(
  matchId: string,
  fromId: string,
  toId: string,
): Promise<{
  success: boolean;
  error: string | null;
  leftover?: ReplacedPlayer | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser();
    if (authError || !user) {
      return { success: false, error: "You must be logged in to replace a player" };
    }
    const { error } = await db.rpc("replace_player", {
      p_match_id: matchId,
      p_from_id: fromId,
      p_to_id: toId,
    });
    if (error) return { success: false, error: friendlyError(error.message) };
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    revalidatePath(`/players/${fromId}`);
    revalidatePath(`/players/${toId}`);
    // The replacement stands whatever this answers.
    const { data: leftover } = await db.rpc<{
      placeholder: boolean;
      otherMatches: number;
      stays: boolean;
    }>("player_leftover", { p_user_id: fromId, p_match_id: matchId });
    return {
      success: true,
      error: null,
      // Nobody is asked to do what they could not (`playerLeftover`).
      leftover:
        leftover?.placeholder && !leftover.stays
          ? { otherMatches: leftover.otherMatches }
          : null,
    };
  } catch (err) {
    console.error("Unexpected error in replacePlayerInMatch:", err);
    return {
      success: false,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to replace the player",
      ),
    };
  }
}

/**
 * Takes a replaced duplicate off the squad, and off OpenScorer once nothing
 * names them (`remove_leftover_player`).
 */
export async function removeReplacedPlayer(
  matchId: string,
  teamId: string,
  userId: string,
): Promise<{ success: boolean; error: string | null }> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) {
      return { success: false, error: "You must be logged in to remove a player" };
    }
    const { error } = await db.rpc("remove_leftover_player", {
      p_match_id: matchId,
      p_team_id: teamId,
      p_user_id: userId,
    });
    if (error) {
      return {
        success: false,
        error:
          error.code === "42501"
            ? "Only an admin of this team, or whoever added them, can take them off the squad"
            : friendlyError(error.message),
      };
    }
    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/teams/${teamId}`);
    await refreshLiveMatchesFor(db, { teamId });
    return { success: true, error: null };
  } catch (err) {
    console.error("Unexpected error in removeReplacedPlayer:", err);
    return {
      success: false,
      error: friendlyError(
        err instanceof Error ? err.message : "Failed to remove the player",
      ),
    };
  }
}

export interface MatchScorerUser {
  id: string;
  full_name: string;
  avatar_url: string | null;
  username?: string | null;
}

const SCORER_FIELDS = "id, full_name, avatar_url, username";
/** How many times `limit` profiles a name search reads, past placeholders. */
const CANDIDATE_LOOKAHEAD = 3;
/** Candidates also bring these flags, to leave those players out. */
const CANDIDATE_FIELDS = `${SCORER_FIELDS}, is_placeholder, is_former`;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A whole email address, not one still being typed. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/;
/** Firebase Auth uids (28 letters and digits) and similar opaque ids. */
const OPAQUE_ID_RE = /^[A-Za-z0-9]{20,40}$/;

type Candidate = MatchScorerUser & { is_placeholder?: boolean | null; is_former?: boolean | null };

/**
 * Players with an account: a squad player who has never signed in (a
 * placeholder) cannot score, so the picker does not offer them.
 */
function withAccounts(rows: unknown[] | null | undefined): MatchScorerUser[] {
  return ((rows ?? []) as Candidate[])
    .filter((u) => isHere(u) && u.is_placeholder !== true)
    .map((u) => ({
      id: u.id,
      full_name: u.full_name,
      avatar_url: u.avatar_url,
      username: u.username ?? null,
    }));
}

/**
 * Finds registered players for the scorer picker: by id, by exact email
 * (looked up in server-only users_private, never returned) or by name.
 * Placeholder players (no account) are left out.
 */
async function findScorerCandidates(
  db: Awaited<ReturnType<typeof createServerClient>>,
  target: string,
  limit: number,
): Promise<{ data: MatchScorerUser[]; error: string | null }> {
  if (UUID_RE.test(target) || OPAQUE_ID_RE.test(target)) {
    // A picked search result sends its id (a UUID, or a Firebase uid).
    const { data, error } = await db
      .from("users")
      .select(CANDIDATE_FIELDS)
      .eq("id", target)
      .limit(limit);
    if (error) return { data: [], error: error.message };
    if ((data ?? []).length > 0 || UUID_RE.test(target)) {
      return { data: withAccounts(data), error: null };
    }
    // Not an id after all: a long one-word name.
  }
  if (target.includes("@")) {
    // Still being typed: nobody's address yet.
    if (!EMAIL_RE.test(target)) return { data: [], error: null };
    // Counted before looking, found or not: each answer says whether an
    // address has an account, which is not to be asked for a whole list.
    const refusal = await allowanceRefusal(db, "email_lookup");
    if (refusal) return { data: [], error: refusal };
    const { data: matches, error } = await db
      .from("users_private")
      .select("id")
      .eq("email", target.toLowerCase())
      .limit(limit);
    if (error) return { data: [], error: error.message };
    const ids = (matches ?? []).map((m: { id: string }) => m.id);
    if (ids.length === 0) return { data: [], error: null };
    const { data, error: usersError } = await db
      .from("users")
      .select(CANDIDATE_FIELDS)
      .in("id", ids);
    return {
      data: withAccounts(data),
      error: usersError?.message ?? null,
    };
  }
  // Word-prefix match on name / @username. Players added by name only
  // (placeholders) cannot score and are left out, so look further than
  // `limit` (at most CANDIDATE_LOOKAHEAD times as many profiles): a name
  // shared with several of them must still find the registered player.
  const { data, error } = await prefixSearch(
    db,
    "users",
    target,
    CANDIDATE_FIELDS,
    limit * CANDIDATE_LOOKAHEAD,
  );
  return {
    data: withAccounts(data as unknown[]).slice(0, limit),
    error,
  };
}

export async function getMatchScorers(matchId: string): Promise<{
  data: {
    createdBy: MatchScorerUser | null;
    matchAdmins: MatchScorerUser[];
    /** Whose match it is: null for one by itself. */
    tournamentId: string | null;
  } | null;
  error: string | null;
}> {
  try {
    const db = await createServerClient();
    const { data: match, error: matchErr } = await db
      .from("matches")
      .select("created_by, match_admins, tournament_id")
      .eq("id", matchId)
      .single();

    if (matchErr || !match) {
      return { data: null, error: matchErr?.message || "Match not found" };
    }

    const allUserIds = Array.from(
      new Set(
        [match.created_by, ...(match.match_admins ?? [])].filter(
          (id): id is string => Boolean(id),
        ),
      ),
    );

    const tournamentId = match.tournament_id ?? null;
    if (allUserIds.length === 0) {
      return {
        data: { createdBy: null, matchAdmins: [], tournamentId },
        error: null,
      };
    }

    const { data: users, error: userErr } = await db
      .from("users")
      .select(CANDIDATE_FIELDS)
      .in("id", allUserIds);

    if (userErr) {
      return { data: null, error: userErr.message };
    }

    // Whoever made it and deleted their account corrects nothing any more.
    const userMap = new Map(withAccounts(users).map((u) => [u.id, u]));
    const createdBy = userMap.get(match.created_by) ?? null;
    const matchAdmins = (match.match_admins ?? [])
      .filter((id: string) => id !== match.created_by)
      .map((id: string) => userMap.get(id))
      .filter((u: MatchScorerUser | undefined): u is MatchScorerUser =>
        Boolean(u),
      );

    return { data: { createdBy, matchAdmins, tournamentId }, error: null };
  } catch (err) {
    console.error("getMatchScorers error:", err);
    return { data: null, error: "Failed to fetch scorers" };
  }
}

export async function searchScorers(
  query: string,
): Promise<{ data: MatchScorerUser[]; error: string | null }> {
  try {
    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) {
      return { data: [], error: null };
    }

    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return { data: [], error: "You must be logged in" };

    return await findScorerCandidates(db, trimmed, 6);
  } catch (err) {
    console.error("searchScorers error:", err);
    return { data: [], error: "Search failed" };
  }
}

export async function addMatchScorer(
  matchId: string,
  emailOrUserId: string,
): Promise<{
  success: boolean;
  user?: MatchScorerUser;
  error: string | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user: currentUser },
    } = await db.auth.getUser();

    if (!currentUser) {
      return { success: false, error: "You must be logged in" };
    }

    const authorized = await checkMatchAdminAuth(
      db,
      matchId,
      currentUser.id,
    );
    if (!authorized) {
      return {
        success: false,
        error: "Only authorized match scorers can invite additional scorers",
      };
    }

    const queryTarget = emailOrUserId.trim();
    if (!queryTarget) {
      return { success: false, error: "Please enter a user name, email, or ID" };
    }

    const isUuid = UUID_RE.test(queryTarget);
    const { data: targetUsers, error: userFindErr } =
      await findScorerCandidates(db, queryTarget, 1);
    if (userFindErr) {
      return { success: false, error: userFindErr };
    }

    const targetUser = targetUsers?.[0] as MatchScorerUser | undefined;
    if (!targetUser) {
      return {
        success: false,
        error: `No registered player found with ${isUuid ? "ID" : queryTarget.includes("@") ? "email" : "name"} "${queryTarget}"`,
      };
    }

    const { data: match, error: matchErr } = await db
      .from("matches")
      .select("created_by, match_admins")
      .eq("id", matchId)
      .single();

    if (matchErr || !match) {
      return { success: false, error: matchErr?.message || "Match not found" };
    }

    const existingAdmins = match.match_admins ?? [];
    if (
      match.created_by === targetUser.id ||
      existingAdmins.includes(targetUser.id)
    ) {
      return {
        success: false,
        error: `${targetUser.full_name} is already an authorized scorer for this match`,
      };
    }

    const { error: updateErr } = await db.rpc("change_match_scorer", {
      p_match_id: matchId,
      p_user_id: targetUser.id,
      p_scores: true,
    });
    if (updateErr) {
      return { success: false, error: friendlyError(updateErr.message) };
    }

    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, user: targetUser, error: null };
  } catch (err) {
    console.error("addMatchScorer error:", err);
    return { success: false, error: "Failed to add scorer" };
  }
}

export async function removeMatchScorer(
  matchId: string,
  scorerUserId: string,
): Promise<{
  success: boolean;
  error: string | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user: currentUser },
    } = await db.auth.getUser();

    if (!currentUser) {
      return { success: false, error: "You must be logged in" };
    }

    const authorized = await checkMatchAdminAuth(
      db,
      matchId,
      currentUser.id,
    );
    if (!authorized) {
      return {
        success: false,
        error: "Not authorized to manage match scorers",
      };
    }

    const { data: match, error: matchErr } = await db
      .from("matches")
      .select("created_by, match_admins")
      .eq("id", matchId)
      .single();

    if (matchErr || !match) {
      return { success: false, error: matchErr?.message || "Match not found" };
    }

    if (match.created_by === scorerUserId) {
      return {
        success: false,
        error: "Cannot remove match creator from scorers",
      };
    }

    const { error: updateErr } = await db.rpc("change_match_scorer", {
      p_match_id: matchId,
      p_user_id: scorerUserId,
      p_scores: false,
    });
    if (updateErr) {
      return { success: false, error: friendlyError(updateErr.message) };
    }

    invalidateMatchCache(matchId);
    revalidatePath(`/matches/${matchId}`);
    revalidatePath(`/matches/${matchId}/score`);
    return { success: true, error: null };
  } catch (err) {
    console.error("removeMatchScorer error:", err);
    return { success: false, error: "Failed to remove scorer" };
  }
}



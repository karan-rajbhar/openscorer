"use server";

import { revalidatePath } from "next/cache";
import { createServerClient, type ServerClient } from "~/lib/firebase/server";
import { chunk } from "~/lib/firebase/datasource";
import { refreshLiveState } from "~/lib/firebase/live-sync";
import { organises } from "~/lib/firebase/permissions";
import { inTurn } from "~/lib/made-once";
import { invalidateMatchCache } from "~/lib/match-cache";
import { onPitch } from "~/lib/timetable";
import type { MatchMove } from "~/lib/timetable-moves";
import { checked, matchMovesInput, rescheduleInput } from "./input";

export interface RescheduleInput {
  /** The new start, an ISO timestamp (the browser converts local time). */
  scheduledAt: string;
  venue?: string | null;
  umpire1Name?: string | null;
  umpire2Name?: string | null;
}

/** Whoever has the match open sees it: viewers of its page follow live_state.match_rev. */
async function showMoved(db: ServerClient, matchId: string) {
  await refreshLiveState(db, matchId);
  invalidateMatchCache(matchId);
  revalidatePath(`/matches/${matchId}`);
}

/**
 * Moves a match that has not started: its date and time, venue and
 * umpires. Allowed for the match's organisers, the same people who may
 * delete it (its creator, an admin of its club, its tournament's
 * organisers); co-scorers may not.
 */
export async function rescheduleMatch(
  matchId: string,
  sent: RescheduleInput,
): Promise<{ error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  const input = checked(rescheduleInput, sent);
  if ("error" in input) return { error: input.error };
  const { scheduledAt, venue, umpire1Name, umpire2Name } = input.value;

  const { data: match } = await db
    .from("matches")
    .select("id, status, tournament_id, club_id")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return { error: "Match not found" };

  const { data: allowed } = await db.rpc("can_delete_match", {
    p_match_id: matchId,
  });
  if (!allowed) {
    return {
      error:
        "Only the match's creator, its club's admins or its tournament's organisers can reschedule it",
    };
  }
  if (match.status !== "scheduled") {
    return { error: "Only a match that has not started can be rescheduled" };
  }

  const { error } = await db
    .from("matches")
    .update({
      scheduled_at: scheduledAt,
      venue,
      umpire1_name: umpire1Name,
      umpire2_name: umpire2Name,
      updated_at: new Date().toISOString(),
    })
    .eq("id", matchId);
  if (error) return { error: error.message };

  await showMoved(db, matchId);
  revalidatePath("/matches");
  if (match.tournament_id) revalidatePath(`/tournaments/${match.tournament_id}`);
  if (match.club_id) revalidatePath(`/clubs/${match.club_id}`);
  return { error: null };
}

/** Its new time; false for a match that has begun, or is not of this tournament. */
async function move(
  db: ServerClient,
  tournamentId: string,
  { id, at, pitch }: MatchMove,
): Promise<boolean> {
  const { data: match, error } = await db
    .from("matches")
    .select("venue")
    .eq("id", id)
    .eq("tournament_id", tournamentId)
    .eq("status", "scheduled")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!match) return false;
  const venue = pitch === undefined ? match.venue : onPitch(match.venue, pitch);
  const { error: failed } = await db
    .from("matches")
    .update({ scheduled_at: at, venue })
    .eq("id", id);
  if (failed) throw new Error(failed.message);
  await showMoved(db, id);
  return true;
}

/** So many are written at the same time. */
const AT_ONCE = 25;

/** Moves them, and says how many have their new time and whether some could not be written. */
async function moveAll(
  db: ServerClient,
  tournamentId: string,
  moves: MatchMove[],
): Promise<{ moved: number; failed: boolean }> {
  let moved = 0;
  let failed = false;
  for (const some of chunk(moves, AT_ONCE)) {
    const all = some.map((m) => move(db, tournamentId, m));
    for (const done of await Promise.allSettled(all)) {
      if (done.status === "rejected") {
        failed = true;
        console.error("rescheduleMatches failed:", done.reason);
      } else if (done.value) moved += 1;
    }
    // Without a line to the database the others would fail as well.
    if (failed) break;
  }
  return { moved, failed };
}

/**
 * New times for a tournament's matches, all in one go: a day that runs late,
 * or what is left planned again. For its organisers. A match that has begun
 * meanwhile, or is not of this tournament, is left as it is; `moved` says how
 * many have their new time. Nobody is told of each of them: the organisers
 * send the times to the group.
 */
export async function rescheduleMatches(
  tournamentId: string,
  sent: MatchMove[],
): Promise<{ moved: number; error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { moved: 0, error: "You must be logged in" };
  const input = checked(matchMovesInput, sent);
  if ("error" in input) return { moved: 0, error: input.error };
  if (!(await organises(db, tournamentId, user.id))) {
    return {
      moved: 0,
      error: "Only the tournament's organisers can change its times",
    };
  }

  // As a tournament's matches are made: of two organisers' times at once some
  // of each would stand, two matches on one pitch at the same time.
  const { moved, failed } = await inTurn(db, `matches-${tournamentId}`, () =>
    moveAll(db, tournamentId, input.value),
  );
  revalidatePath("/matches");
  revalidatePath(`/tournaments/${tournamentId}`);
  if (failed) {
    return { moved, error: "Not all of them were moved. Please try again" };
  }
  return { moved, error: moved ? null : "These matches have begun already" };
}

/**
 * Who scores every match of a tournament (`tournaments.scorer_ids`).
 *
 * Nothing asks that list who may do what. Each match goes on naming its own
 * scorers (`matches.match_admins`), and whoever is on the list is put into
 * every match that is not over and into every one made later. So the list
 * gives the scoring of the matches and nothing more: not the tournament, and
 * no match to delete or to move.
 */

import { assertMayAdd, blockersOf } from "~/lib/blocks/store";
import { FINISHED_STATUSES } from "~/lib/team-record";
import { askingAgain } from "../after-save";
import { chunk, type DataSource, type Doc } from "../datasource";
import { DbQueryError, newId } from "../query-builder";
import { runScoringTransaction } from "../scoring/tx";
import type { MatchesRow, TournamentsRow, UsersRow } from "../types";
import { normaliseEmail, userIdsByEmail } from "../user-private";
import { mayOrganise } from "../who-may";
import { isClubAdmin, isTournamentOrganiser } from "./auth-helpers";
import { addToPendingInvite } from "./streamers";

export const ORGANISERS_ONLY = "Only the tournament's organisers can change who scores it";

/** Matches changed in one go. A ball of one that is being played waits for it. */
const PORTION = 20;

const isOver = (match: { status?: unknown }) => FINISHED_STATUSES.includes(String(match.status));

/**
 * Makes matches of a tournament agree with its list as it is then, about
 * these people: whoever is on it scores them, whoever is not does not. Not a
 * match that is over, and never about who made it. Answers which of them
 * changed.
 */
async function followScorerList(
  ds: DataSource,
  tournamentId: string,
  matchIds: string[],
  people: string[],
): Promise<string[]> {
  const changed: string[] = [];
  for (const ids of chunk(matchIds, PORTION)) {
    const some = await runScoringTransaction({ ds }, async (t) => {
      const [tournament, matches] = await Promise.all([
        t.doc<TournamentsRow>("tournaments", tournamentId),
        t.docs<MatchesRow>("matches", ids),
      ]);
      const list = tournament?.scorer_ids ?? [];
      return matches.filter((match) => {
        if (isOver(match) || match.tournament_id !== tournamentId) return false;
        const now = match.match_admins ?? [];
        const others = people.filter((id) => id !== match.created_by);
        const come = others.filter((id) => list.includes(id) && !now.includes(id));
        const go = others.filter((id) => !list.includes(id) && now.includes(id));
        if (come.length + go.length === 0) return false;
        t.patch("matches", match.id, {
          match_admins: [...now.filter((id) => !go.includes(id)), ...come],
          updated_at: new Date().toISOString(),
        });
        return true;
      });
    });
    changed.push(...some.map((match) => match.id));
  }
  return changed;
}

/**
 * A match that came into a tournament, read after that: whoever is on its
 * list scores this one too, but for those who blocked its maker, who can
 * make them a scorer no longer.
 */
export async function beginWithScorers(
  ds: DataSource,
  match: Doc,
  tournament: Doc,
): Promise<void> {
  const list = (tournament.scorer_ids ?? []) as string[];
  if (list.length === 0) return;
  const blockers = await blockersOf(ds, String(match.created_by));
  const people = list.filter((id) => !blockers.has(id));
  await askingAgain(() => followScorerList(ds, tournament.id, [match.id], people));
}

/**
 * Puts `userId` on the list, or takes them off it, and the matches follow.
 * The list first: of two people who change it at once each finds what the
 * other did, and a match made meanwhile finds it too. Said again it changes
 * nothing, but does what a server that stopped half way has left. `by`: who
 * asks, who must organise the tournament.
 */
export async function changeTournamentScorer(
  ds: DataSource,
  tournamentId: string,
  userId: string,
  scores: boolean,
  by?: string | null,
): Promise<{ already: boolean; matches: string[] }> {
  const already = await runScoringTransaction({ ds }, async (t) => {
    const tournament = await t.doc<TournamentsRow>("tournaments", tournamentId);
    if (by !== undefined) {
      const may = !!by && (await mayOrganise(tournament, by, (clubId) => isClubAdmin(ds, clubId, by)));
      if (!may) throw new DbQueryError(ORGANISERS_ONLY, "42501");
    }
    if (scores && by) await assertMayAdd(t, by, userId);
    const list = tournament?.scorer_ids ?? [];
    if (!tournament || list.includes(userId) === scores) return true;
    t.patch("tournaments", tournamentId, {
      scorer_ids: scores ? [...list, userId] : list.filter((id) => id !== userId),
      updated_at: new Date().toISOString(),
    });
    return false;
  });
  const matches = await ds.query("matches", [
    { field: "tournament_id", op: "==", value: tournamentId },
  ]);
  const open = matches.filter((m) => !isOver(m)).map((m) => m.id);
  return { already, matches: await followScorerList(ds, tournamentId, open, [userId]) };
}

export type TournamentInviteStatus =
  | "invited"
  | "already_invited"
  | "added_scorer"
  | "already_scorer";

/**
 * Invites an email to score every match of a tournament, for its organisers.
 * Somebody with an account is put on the list at once; anyone else gets a
 * pending invite, or theirs gains the tournament, and is put there when they
 * first sign in (`acceptInvitations`). `matches`: those that changed.
 */
export async function inviteTournamentScorer(
  ds: DataSource,
  callerId: string | null,
  rawEmail: string,
  tournamentId: string,
): Promise<{ status: TournamentInviteStatus; name?: string | null; matches?: string[] }> {
  if (!callerId || !(await ds.getById("users", callerId))) {
    throw new DbQueryError("Authentication required", "42501");
  }
  const email = normaliseEmail(rawEmail);
  if (!email) throw new DbQueryError("Enter a valid email address", "22023");
  if (!(await isTournamentOrganiser(ds, tournamentId, callerId))) {
    throw new DbQueryError(ORGANISERS_ONLY, "42501");
  }

  const [memberId] = await userIdsByEmail(ds, email);
  const member = memberId
    ? ((await ds.getById("users", memberId)) as unknown as UsersRow | null)
    : null;
  if (member) {
    const { already, matches } = await changeTournamentScorer(ds, tournamentId, member.id, true, callerId);
    return { status: already ? "already_scorer" : "added_scorer", name: member.full_name, matches };
  }

  if (await addToPendingInvite(ds, email, "scorer_tournament_ids", tournamentId)) {
    return { status: "already_invited" };
  }

  const now = new Date().toISOString();
  await ds.insert("invitations", [
    {
      id: newId(),
      email,
      invited_by: callerId,
      status: "pending",
      accepted_by: null,
      scorer_match_ids: [],
      scorer_tournament_ids: [tournamentId],
      created_at: now,
      updated_at: now,
    },
  ]);
  return { status: "invited" };
}

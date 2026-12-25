/**
 * Who may do what: each rule written once, with no reads of its own.
 * `permissions.ts` (server actions, over the query builder) and
 * `rpc/auth-helpers.ts` (the procedures and the browser, over a DataSource)
 * bring what they read. `who-may.test.ts` holds both to the same answers.
 */

/** The roles that run a club (its owner does whatever their role says). */
export const CLUB_ADMIN_ROLES = ["owner", "admin"];

type Maybe<T> = T | null | undefined;

/** Whether a membership runs its club: an active owner or admin. */
export function membershipRunsClub(
  membership: Maybe<{ role?: Maybe<string>; status?: Maybe<string> }>,
): boolean {
  return (
    membership?.status === "active" &&
    CLUB_ADMIN_ROLES.includes(membership.role ?? "")
  );
}

/** A team's creator, captain and vice-captain. */
export function leadsTeam(
  team: Maybe<{
    created_by?: Maybe<string>;
    captain_id?: Maybe<string>;
    vice_captain_id?: Maybe<string>;
  }>,
  userId: string,
): boolean {
  return (
    !!team &&
    (team.created_by === userId ||
      team.captain_id === userId ||
      team.vice_captain_id === userId)
  );
}

interface TournamentRights {
  created_by?: Maybe<string>;
  club_id?: Maybe<string>;
}

export interface MatchRights {
  created_by?: Maybe<string>;
  match_admins?: Maybe<string[]>;
  club_id?: Maybe<string>;
  tournament_id?: Maybe<string>;
}

/** What the rules about matches and tournaments need read for them. */
export interface RightsReads {
  /** Whether the user runs the club (its owner, or `membershipRunsClub`). */
  runsClub: (clubId: string) => Promise<boolean>;
  tournament: (id: string) => Promise<TournamentRights | null>;
}

/** A tournament's organisers: its creator, and whoever runs its club. */
export async function mayOrganise(
  tournament: Maybe<TournamentRights>,
  userId: string,
  runsClub: RightsReads["runsClub"],
): Promise<boolean> {
  if (!tournament) return false;
  if (tournament.created_by === userId) return true;
  return tournament.club_id ? runsClub(tournament.club_id) : false;
}

/**
 * Who may delete a team: its creator, and whoever runs its club. A captain
 * who did neither may not. The same people run it without being in its squad.
 */
export const mayDeleteTeam = mayOrganise;

/**
 * Asks one after another and stops at the first "yes" (this runs for every
 * ball). A check that could not be made does not hide a later "yes"; without
 * one it is thrown, never taken as "no".
 */
async function anyYes(checks: (() => Promise<boolean>)[]): Promise<boolean> {
  const failures: unknown[] = [];
  for (const check of checks) {
    try {
      if (await check()) return true;
    } catch (err) {
      failures.push(err);
    }
  }
  if (failures.length) throw failures[0];
  return false;
}

/**
 * Who may delete a match: its creator, whoever runs its club, and its
 * tournament's organisers. Stricter than scoring: its other scorers may not.
 */
export async function mayDeleteMatch(
  match: MatchRights,
  userId: string,
  reads: RightsReads,
): Promise<boolean> {
  if (match.created_by === userId) return true;
  const { club_id, tournament_id } = match;
  return anyYes([
    async () => (club_id ? reads.runsClub(club_id) : false),
    async () =>
      tournament_id
        ? mayOrganise(
            await reads.tournament(tournament_id),
            userId,
            // The match's own club was asked about above (2 reads saved).
            async (id) => (id === club_id ? false : reads.runsClub(id)),
          )
        : false,
  ]);
}

/** Who may score a match: its scorers, and whoever may delete it. */
export async function mayScoreMatch(
  match: MatchRights,
  userId: string,
  reads: RightsReads,
): Promise<boolean> {
  if ((match.match_admins ?? []).includes(userId)) return true;
  return mayDeleteMatch(match, userId, reads);
}

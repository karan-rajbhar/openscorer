/**
 * Whose a player without an account is.
 *
 * A scorer adds somebody by name, and from then on anybody may pick that same
 * player for a team of theirs: a match at the ground cannot wait for another
 * team's yes, and a second profile would split the figures. What the player is
 * called, and whose their matches become, is another matter. That stays with
 * the teams they are from: a team that only took them along has them as a
 * guest (`team_players.guest`), and a guest gives no say.
 */

import { blockersOf } from "~/lib/blocks/store";
import type { DataSource, Doc } from "../datasource";
import { DbQueryError } from "../query-builder";
import { PLAYER_MATCHES_COLLECTION, type PlayerMatchesRow } from "../scorecard";
import { SQUAD_LEAVERS } from "../squad-leavers";
import type { MatchesRow, TeamsRow } from "../types";
import { leadsTeam } from "../who-may";
import { isClubAdmin } from "./auth-helpers";

/** Refusal of `assertHasSay`, for the actions to word. */
export const PLACEHOLDER_IN_OTHER_TEAMS = "placeholder_in_other_teams";

const byPlayer = (playerId: string) => [
  { field: "user_id", op: "==" as const, value: playerId },
];
const teamIdsOf = (rows: Doc[]) => [...new Set(rows.map((r) => String(r.team_id)))];
const isGuest = (row: Doc) => row.guest === true;

/** Whether somebody runs a team: its creator, captain or vice-captain, or an admin of its club. */
export const runsTeam = async (ds: DataSource, team: Doc, uid: string): Promise<boolean> =>
  leadsTeam(team as unknown as TeamsRow, uid) ||
  isClubAdmin(ds, (team as unknown as TeamsRow).club_id, uid);

/** The teams whose squads have the player, as a guest too. */
export const squadTeamsOf = async (ds: DataSource, playerId: string): Promise<string[]> =>
  teamIdsOf(await ds.query("team_players", byPlayer(playerId)));

/**
 * The teams a player has played for, from their match records: the
 * batting side of each innings they batted in, the other side of each they
 * bowled in (fielding alone names no innings). Reads their records (or takes
 * those `known`), then those innings and matches.
 */
export async function teamsPlayedFor(
  ds: DataSource,
  userId: string,
  known?: Doc[],
): Promise<string[]> {
  const records = (known ??
    (await ds.query(PLAYER_MATCHES_COLLECTION, byPlayer(userId)))) as unknown as PlayerMatchesRow[];
  const batted = new Set(records.flatMap((r) => r.batting ?? []).map((b) => b.innings_id));
  const bowled = new Set(records.flatMap((r) => r.bowling ?? []).map((b) => b.innings_id));
  if (!batted.size && !bowled.size) return [];
  const [innings, matches] = await Promise.all([
    ds.getByIds("innings", [...new Set([...batted, ...bowled])]),
    ds.getByIds("matches", [...new Set(records.map((r) => r.match_id))]),
  ]);
  const sides = new Map(matches.map((m) => [m.id, [m.team1_id, m.team2_id]]));
  const teams = new Set<unknown>();
  for (const inn of innings) {
    if (batted.has(inn.id)) teams.add(inn.team_id);
    if (bowled.has(inn.id)) {
      teams.add(sides.get(String(inn.match_id))?.find((t) => t !== inn.team_id));
    }
  }
  return [...teams].filter((t): t is string => typeof t === "string" && !!t);
}

/**
 * The teams that say who a player is, the one that has had them longest first:
 * those they are in, not as a guest; else those they played for, not as a
 * guest; and only when there is none of these, whoever has them as one. A team
 * that is gone has no say. `played`: where they played, when that was worked
 * out before.
 */
export async function teamsWithSay(
  ds: DataSource,
  playerId: string,
  played?: string[],
): Promise<Doc[]> {
  const squads = (await ds.query("team_players", byPlayer(playerId))).sort((a, b) =>
    String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")),
  );
  const own = await ds.getByIds("teams", teamIdsOf(squads.filter((r) => !isGuest(r))));
  if (own.length) return own;
  const [left, playedFor] = await Promise.all([
    ds.query(SQUAD_LEAVERS, byPlayer(playerId)),
    played ?? teamsPlayedFor(ds, playerId),
  ]);
  const has = teamIdsOf(squads);
  const guestOf = new Set(teamIdsOf([...squads, ...left].filter(isGuest)));
  const teams = await ds.getByIds("teams", [...new Set([...has, ...playedFor])]);
  const from = teams.filter((t) => !guestOf.has(t.id));
  if (from.length) return from;
  const here = teams.filter((t) => has.includes(t.id));
  return here.length ? here : teams;
}

/**
 * Hands a player on (a merge, an invitation by email) or puts their name
 * right: only who runs each (`every`) or one of the teams with a say. A squad
 * anybody can put them in gives none.
 */
export async function assertHasSay(
  ds: DataSource,
  callerId: string,
  playerId: string,
  { every }: { every: boolean },
): Promise<void> {
  const teams = await teamsWithSay(ds, playerId);
  const runs = await Promise.all(teams.map((team) => runsTeam(ds, team, callerId)));
  if (every ? !runs.includes(false) : runs.includes(true)) return;
  throw new DbQueryError(`not_authorized: ${PLACEHOLDER_IN_OTHER_TEAMS}`, "42501");
}

/**
 * Whose say the caller acts with when they add somebody to `teamId`: their
 * own and, for a scorer the creator of `matchId` invited (`match_admins`, a
 * match `teamId` plays in), the creator's too. Club admins and organisers who
 * may also score keep their own.
 */
async function actingFor(
  ds: DataSource,
  callerId: string,
  teamId: string,
  matchId: string | null | undefined,
): Promise<string[]> {
  const match = matchId
    ? ((await ds.getById("matches", matchId)) as unknown as MatchesRow | null)
    : null;
  const creator = match?.created_by;
  return creator &&
    creator !== callerId &&
    [match.team1_id, match.team2_id].includes(teamId) &&
    match.match_admins?.includes(callerId)
    ? [callerId, creator]
    : [callerId];
}

/** Players without an account who are other people's, each with the teams they are from. */
export type OthersPlayers = ReadonlyMap<string, Doc[]>;

/**
 * Which of these players without an account are somebody else's: from a team,
 * but from none of `teams`, and none that one of `people` runs.
 */
export async function playersOfOthers(
  ds: DataSource,
  playerIds: readonly string[],
  { people, teams = [] }: { people: readonly string[]; teams?: readonly string[] },
): Promise<OthersPlayers> {
  const others = await Promise.all(
    playerIds.map(async (id): Promise<[string, Doc[]][]> => {
      const from = await teamsWithSay(ds, id);
      if (!from.length || from.some((team) => teams.includes(team.id))) return [];
      const runs = await Promise.all(from.flatMap((t) => people.map((who) => runsTeam(ds, t, who))));
      return runs.includes(true) ? [] : [[id, from]];
    }),
  );
  return new Map(others.flat());
}

/**
 * Which of these players without an account join `teamId` as a guest. Not one
 * from another team of somebody who runs this one: the caller, or who made the
 * match they score (`actingFor`).
 */
export async function guestsIn(
  ds: DataSource,
  callerId: string,
  teamId: string,
  playerIds: readonly string[],
  matchId?: string | null,
): Promise<OthersPlayers> {
  if (playerIds.length === 0) return new Map();
  const [team, people] = await Promise.all([
    ds.getById("teams", teamId),
    actingFor(ds, callerId, teamId, matchId),
  ]);
  const runs = await Promise.all(people.map((who) => team && runsTeam(ds, team, who)));
  return playersOfOthers(ds, playerIds, {
    people: people.filter((_, i) => runs[i]),
    teams: [teamId],
  });
}

/**
 * Whom the caller cannot add to anything: who blocked them, and a player
 * without an account of a team that is led by somebody who did.
 */
export async function keptFrom(
  ds: DataSource,
  callerId: string,
  playerIds: readonly string[],
  others: () => Promise<OthersPlayers> | OthersPlayers,
): Promise<Set<string>> {
  const asked = playerIds.filter((id) => id !== callerId);
  const blocked = asked.length > 0 ? await blockersOf(ds, callerId) : new Set<unknown>();
  if (blocked.size === 0) return new Set();
  const from = await others();
  const leads = (id: string) =>
    ((from.get(id) ?? []) as unknown as TeamsRow[]).flatMap((t) => [
      t.created_by,
      t.captain_id,
      t.vice_captain_id,
    ]);
  return new Set(asked.filter((id) => [id, ...leads(id)].some((who) => blocked.has(who))));
}

/**
 * Before a player gets an account: from then on they are nobody's guest. What
 * a team gave its guest does not come along, as nobody of it said who they
 * are: it does not find itself led by somebody it never chose. The squad goes
 * on saying they were its captain.
 */
export async function noLongerGuest(ds: DataSource, playerId: string): Promise<void> {
  for (const row of (await ds.query("team_players", byPlayer(playerId))).filter(isGuest)) {
    const team = (await ds.getById("teams", String(row.team_id))) as unknown as TeamsRow | null;
    const led = (["captain_id", "vice_captain_id"] as const).filter((lead) => team?.[lead] === playerId);
    if (led.length) {
      await ds.update("teams", String(row.team_id), Object.fromEntries(led.map((lead) => [lead, null])));
    }
    await ds.update("team_players", row.id, { guest: false });
  }
}

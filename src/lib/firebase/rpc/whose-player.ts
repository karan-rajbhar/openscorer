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

import { poolOf, resultsOf } from "~/lib/auction/parse";
import { AUCTION_POOL, AUCTION_RESULTS } from "~/lib/auction/types";
import { blockersOf } from "~/lib/blocks/store";
import type { NamedTeam } from "~/lib/claims/types";
import type { DataSource, Doc } from "../datasource";
import { DbQueryError } from "../query-builder";
import { PLAYER_MATCHES_COLLECTION, type PlayerMatchesRow } from "../scorecard";
import { LEAVERS_NOTED_SINCE, noteLeaver, SQUAD_LEAVERS } from "../squad-leavers";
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

/** Which of these somebody runs. A club is asked about once, however many of its teams there are. */
export async function runBy(ds: DataSource, teams: Doc[], uid: string): Promise<Doc[]> {
  const clubs = new Map<unknown, Promise<boolean>>();
  const does = await Promise.all(
    (teams as unknown as TeamsRow[]).map((team) => {
      if (leadsTeam(team, uid)) return true;
      const admin = clubs.get(team.club_id) ?? isClubAdmin(ds, team.club_id, uid);
      clubs.set(team.club_id, admin);
      return admin;
    }),
  );
  return teams.filter((_, i) => does[i]);
}

/** One of those with a say, as others are told of it. */
export const named = (team: Doc): NamedTeam => ({
  id: team.id,
  name: String(team.name ?? ""),
  ...(team.cup === true && { cup: true }),
});

/** A tournament among those with a say: who organises it runs it, as others run a team. */
const asCup = (tournament: Doc): Doc => ({ ...tournament, cup: true });

/** Those with a say by their ids, as a claim keeps them. */
export async function withSayOf(ds: DataSource, ids: string[]): Promise<Doc[]> {
  const teams = await ds.getByIds("teams", ids);
  const rest = ids.filter((id) => !teams.some((t) => t.id === id));
  return rest.length ? [...teams, ...(await ds.getByIds("tournaments", rest)).map(asCup)] : teams;
}

/** The teams whose squads have the player, as a guest too. */
export const squadTeamsOf = async (ds: DataSource, playerId: string): Promise<string[]> =>
  teamIdsOf(await ds.query("team_players", byPlayer(playerId)));

/**
 * The teams a player has played for, from their match records: the
 * batting side of each innings they batted in, the other side of each they
 * bowled in (fielding alone names no innings). Reads their records (or takes
 * those `known`), then those innings and matches.
 */
export const teamsPlayedFor = async (
  ds: DataSource,
  userId: string,
  known?: Doc[],
): Promise<string[]> => [...(await playedSince(ds, userId, known)).keys()];

/** The same teams, each with when the first of those matches was made. */
async function playedSince(
  ds: DataSource,
  userId: string,
  known?: Doc[],
): Promise<Map<string, string>> {
  const records = (known ??
    (await ds.query(PLAYER_MATCHES_COLLECTION, byPlayer(userId)))) as unknown as PlayerMatchesRow[];
  const batted = new Set(records.flatMap((r) => r.batting ?? []).map((b) => b.innings_id));
  const bowled = new Set(records.flatMap((r) => r.bowling ?? []).map((b) => b.innings_id));
  if (!batted.size && !bowled.size) return new Map();
  const [innings, matches] = await Promise.all([
    ds.getByIds("innings", [...new Set([...batted, ...bowled])]),
    ds.getByIds("matches", [...new Set(records.map((r) => r.match_id))]),
  ]);
  const matchOf = new Map(matches.map((m) => [m.id, m]));
  const since = new Map<string, string>();
  for (const inn of innings) {
    const match = matchOf.get(String(inn.match_id));
    const made = String(match?.created_at ?? "");
    const played = (team: unknown) => {
      if (typeof team === "string" && team && !(made > (since.get(team) ?? "~"))) since.set(team, made);
    };
    if (batted.has(inn.id)) played(inn.team_id);
    if (bowled.has(inn.id)) {
      played([match?.team1_id, match?.team2_id].find((t) => t !== inn.team_id));
    }
  }
  return since;
}

/**
 * Whose a player is whom an auction made: the team's that bought them there,
 * and before that its organisers'. Not every auction's that lists them.
 */
async function fromAuction(ds: DataSource, playerId: string): Promise<Doc[]> {
  const pools = await ds.query(AUCTION_POOL, [
    { field: "player_ids", op: "array-contains", value: playerId },
  ]);
  const made = pools.find((pool) =>
    poolOf(pool)?.players.some((p) => p.id === playerId && p.added_new),
  );
  if (!made) return [];
  const sales = resultsOf(await ds.getById(AUCTION_RESULTS, made.id))?.sales;
  const sale = sales?.find((s) => s.player_id === playerId);
  const team = sale && (await ds.getById("teams", sale.team_id));
  if (team) return [team];
  return (await ds.getByIds("tournaments", [made.id])).map(asCup);
}

/**
 * Who says who a player is: the first of these there is, each surer than the
 * next. A team that is gone has no say.
 * 1. The teams that have them, not as a guest: the one that has had them
 *    longest comes first.
 * 2. Those that let them go, where they played if they did. Out of a squad,
 *    they are not the next one's to name.
 * 3. The auction they were made for (`fromAuction`).
 * 4. Those they played for, not as a guest, before a squad noted who left it
 *    (`LEAVERS_NOTED_SINCE`). Since then a match alone says nothing: a scorer
 *    can take somebody along whom the squad never had.
 * 5. The one team that has had them longest as a guest.
 *
 * One of these alone, never two together: whoever has a say can take a player
 * to a team of theirs, which then has them as its own.
 * `played`: where they played, when that was worked out before.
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
  const [left, since] = await Promise.all([
    ds.query(SQUAD_LEAVERS, byPlayer(playerId)),
    played ? new Map(played.map((id) => [id, ""])) : playedSince(ds, playerId),
  ]);
  const playedFor = [...since.keys()];
  const had = teamIdsOf(left.filter((r) => !isGuest(r)));
  const has = teamIdsOf(squads);
  const guestOf = teamIdsOf([...squads, ...left].filter(isGuest));
  const teams = new Map(
    (await ds.getByIds("teams", [...new Set([...had, ...has, ...playedFor])])).map((t) => [t.id, t]),
  );
  const of = (ids: string[]) => ids.flatMap((id) => teams.get(id) ?? []);
  const home = of(had.filter((id) => playedFor.includes(id)));
  if (home.length) return home;
  if (of(had).length) return of(had);
  const sold = await fromAuction(ds, playerId);
  if (sold.length) return sold;
  const from = of(
    playedFor.filter((id) => !guestOf.includes(id) && since.get(id)! < LEAVERS_NOTED_SINCE),
  );
  if (from.length) return from;
  return of(has).length ? of(has).slice(0, 1) : of(playedFor);
}

/**
 * Keeps on record that a player is from these, where no squad and no note of
 * who left one says so any more: before the matches of somebody else's come
 * to them.
 */
export async function noteWhose(ds: DataSource, playerId: string, from: Doc[]): Promise<void> {
  const rows = await Promise.all(
    ["team_players", SQUAD_LEAVERS].map((table) => ds.query(table, byPlayer(playerId))),
  );
  const known = teamIdsOf(rows.flat());
  for (const team of from.filter((t) => !known.includes(t.id) && t.cup !== true)) {
    await noteLeaver(ds, { id: "", team_id: team.id, user_id: playerId });
  }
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
  const runs = await runBy(ds, teams, callerId);
  if (every ? runs.length === teams.length : runs.length > 0) return;
  throw new DbQueryError(`not_authorized: ${PLACEHOLDER_IN_OTHER_TEAMS}`, "42501");
}

/**
 * Who made the match the caller adds somebody for, where they invited the
 * caller to score it (`match_admins`) and `teamId` plays in it: their say
 * counts as well. Club admins and organisers who may also score keep their own.
 */
async function invitedBy(
  ds: DataSource,
  callerId: string,
  teamId: string,
  matchId: string | null | undefined,
): Promise<string | null> {
  const match = matchId
    ? ((await ds.getById("matches", matchId)) as unknown as MatchesRow | null)
    : null;
  return match?.created_by &&
    match.created_by !== callerId &&
    [match.team1_id, match.team2_id].includes(teamId) &&
    match.match_admins?.includes(callerId)
    ? match.created_by
    : null;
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
  const say = await Promise.all(
    playerIds.map(async (id) => [id, await teamsWithSay(ds, id)] as const),
  );
  const all = [...new Map(say.flatMap(([, from]) => from).map((team) => [team.id, team])).values()];
  const run = await Promise.all(people.map((who) => runBy(ds, all, who)));
  const theirs = new Set([...teams, ...run.flat().map((team) => team.id)]);
  return new Map(
    say.filter(([, from]) => from.length > 0 && !from.some((team) => theirs.has(team.id))),
  );
}

/**
 * Which of these players without an account join `teamId` as a guest. Not one
 * from another team of somebody whose team this is too: the caller, who runs
 * it, or who made the match they score (`invitedBy`) and this team. That one
 * may be its captain without having been asked.
 */
export async function guestsIn(
  ds: DataSource,
  callerId: string,
  teamId: string,
  playerIds: readonly string[],
  matchId?: string | null,
): Promise<OthersPlayers> {
  if (playerIds.length === 0) return new Map();
  const [team, maker] = await Promise.all([
    ds.getById("teams", teamId),
    invitedBy(ds, callerId, teamId, matchId),
  ]);
  const people: string[] = [];
  if (team && (await runsTeam(ds, team, callerId))) people.push(callerId);
  if (maker && team?.created_by === maker) people.push(maker);
  return playersOfOthers(ds, playerIds, { people, teams: [teamId] });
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

/** Nobody leads a squad they are not in: before a player leaves it, or as below. */
export async function noLongerLeads(ds: DataSource, teamId: string, playerId: string): Promise<void> {
  const team = await ds.getById("teams", teamId);
  const led = ["captain_id", "vice_captain_id"].filter((lead) => team?.[lead] === playerId);
  if (led.length) await ds.update("teams", teamId, Object.fromEntries(led.map((lead) => [lead, null])));
}

/**
 * Before a player gets an account: from then on they are nobody's guest. What
 * a team gave its guest does not come along, as nobody of it said who they
 * are: it does not find itself led by somebody it never chose. The squad goes
 * on saying they were its captain.
 */
export async function noLongerGuest(ds: DataSource, playerId: string): Promise<void> {
  for (const row of (await ds.query("team_players", byPlayer(playerId))).filter(isGuest)) {
    await noLongerLeads(ds, String(row.team_id), playerId);
    await ds.update("team_players", row.id, { guest: false });
  }
}

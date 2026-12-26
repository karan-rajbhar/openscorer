/**
 * Whose a player without an account is.
 *
 * A scorer adds somebody by name, and from then on anybody may pick that same
 * player for a team of theirs: a match at the ground cannot wait for another
 * team's yes, and a second profile would split the figures. What the player is
 * called, and whose their matches become, is another matter. That stays with
 * the team they were made for: it is written on the player as they are made
 * (`users.home_ids`), and on one from before that the first time anybody puts
 * them in one more squad. From then on no squad, match, merge or auction says
 * anything of it, as anybody can have those name any player.
 */

import { poolOf, resultsOf } from "~/lib/auction/parse";
import { AUCTION_POOL, AUCTION_RESULTS, AUCTIONS } from "~/lib/auction/types";
import { blockersOf } from "~/lib/blocks/store";
import type { NamedTeam } from "~/lib/claims/types";
import type { DataSource, Doc } from "../datasource";
import { DbQueryError } from "../query-builder";
import { PLAYER_MATCHES_COLLECTION, type PlayerMatchesRow } from "../scorecard";
import { runScoringTransaction } from "../scoring/tx";
import { SQUAD_LEAVERS } from "../squad-leavers";
import type { TeamsRow } from "../types";
import { leadsTeam } from "../who-may";
import { isClubAdmin } from "./auth-helpers";

/** Refusal of `assertHasSay`, for the actions to word. */
export const PLACEHOLDER_IN_OTHER_TEAMS = "placeholder_in_other_teams";

/**
 * Whoever has joined one more squad since then has it written on them whose they
 * are. On whom nothing is written, no match made later says so: a scorer can
 * name somebody no squad of theirs has.
 */
const WRITTEN_SINCE = "2026-12-29T00:00:00.000Z";

const byPlayer = (playerId: string) => [
  { field: "user_id", op: "==" as const, value: playerId },
];
const teamIdsOf = (rows: Doc[]) => [...new Set(rows.map((r) => String(r.team_id)))];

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

/** Those with a say by their ids, as a claim keeps them. One that is gone has none. */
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
 * those `known`), then those innings and matches. `before`: only in matches made
 * before it.
 */
export async function teamsPlayedFor(
  ds: DataSource,
  userId: string,
  { known, before }: { known?: Doc[]; before?: string } = {},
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
  const sides = new Map(
    matches
      .filter((m) => !before || String(m.created_at ?? "") < before)
      .map((m) => [m.id, [m.team1_id, m.team2_id]]),
  );
  const teams = new Set<unknown>();
  for (const inn of innings.filter((i) => sides.has(String(i.match_id)))) {
    if (batted.has(inn.id)) teams.add(inn.team_id);
    if (bowled.has(inn.id)) {
      teams.add(sides.get(String(inn.match_id))?.find((t) => t !== inn.team_id));
    }
  }
  return [...teams].filter((t): t is string => typeof t === "string" && !!t);
}

/** Whose a player is, as it is written on them: teams, or the tournament whose auction made them. */
export const homeOf = (player: Doc | null | undefined): string[] =>
  Array.isArray(player?.home_ids) ? player.home_ids.map(String) : [];

/** The teams whose squads have a player: not as a guest first, and whoever has had them longest. */
async function whoHas(ds: DataSource, playerId: string): Promise<Doc[]> {
  const squads = await ds.query("team_players", byPlayer(playerId));
  const place = (row: Doc) => `${row.guest === true ? 1 : 0}${String(row.created_at ?? "")}`;
  return ds.getByIds("teams", teamIdsOf(squads.sort((a, b) => place(a).localeCompare(place(b)))));
}

/** The auctions read so far, each once for all of the players it made. */
type Auctions = Map<string, Promise<(Doc | null)[]>>;

/**
 * Whom an auction made is the team's that has bought them there, and its
 * organisers' as long as it goes on. Left over at the end, they are whoever's
 * takes them first.
 */
async function fromAuction(
  ds: DataSource,
  cup: Doc,
  playerId: string,
  seen: Auctions,
): Promise<Doc> {
  const read =
    seen.get(cup.id) ??
    Promise.all([AUCTIONS, AUCTION_RESULTS].map((table) => ds.getById(table, cup.id)));
  seen.set(cup.id, read);
  const [auction, results] = await read;
  const sale = resultsOf(results)?.sales.find((s) => s.player_id === playerId);
  const team = sale && (await ds.getById("teams", sale.team_id));
  if (team) return team;
  if (auction && auction.status !== "finished") return cup;
  return (await whoHas(ds, playerId))[0] ?? cup;
}

/** The auctions that made a player: not every one that lists them. */
const madeBy = async (ds: DataSource, playerId: string): Promise<string[]> =>
  (
    await ds.query(AUCTION_POOL, [
      { field: "player_ids", op: "array-contains", value: playerId },
    ])
  )
    .filter((pool) => poolOf(pool)?.players.some((p) => p.id === playerId && p.added_new))
    .map((pool) => pool.id);

/**
 * Whose a player is on whom nothing is written: the teams whose squads have
 * them say who they are (`say`), and in no squad those that `had` them, by a
 * note of their leaving, a match (`played`, when that was worked out before) or
 * the auction that made them.
 */
async function whoHad(
  ds: DataSource,
  playerId: string,
  played?: string[],
): Promise<{ say: Doc[]; had: string[] }> {
  const [say, notes] = await Promise.all([
    whoHas(ds, playerId),
    ds.query(SQUAD_LEAVERS, byPlayer(playerId)),
  ]);
  const left = teamIdsOf(notes);
  if (say.length) return { say, had: [...new Set([...say.map((team) => team.id), ...left])] };
  const before = played ?? (await teamsPlayedFor(ds, playerId, { before: WRITTEN_SINCE }));
  let had = await withSayOf(ds, [...new Set([...left, ...before])]);
  if (!had.length) had = await withSayOf(ds, await madeBy(ds, playerId));
  return { say: had, had: had.map((one) => one.id) };
}

/** Whose a player is. */
interface Whose {
  /** Those who say who they are. */
  say: Doc[];
  /** What is written on them. */
  written: string[];
  /** What is to be: the same, unless nothing is, or nobody of it is left. */
  home: string[];
}

async function whoseIs(
  ds: DataSource,
  playerId: string,
  player: Doc | null,
  { played, seen = new Map() }: { played?: string[]; seen?: Auctions } = {},
): Promise<Whose> {
  const written = homeOf(player);
  const bought = (ones: Doc[]) =>
    Promise.all(ones.map((one) => (one.cup ? fromAuction(ds, one, playerId, seen) : one)));
  const theirs = await bought(await withSayOf(ds, written));
  if (!theirs.length) {
    const { say, had } = await whoHad(ds, playerId, played);
    if (!written.length) return { say: await bought(say), written, home: had };
    // They are gone: the one team that has had them longest.
    const next = say.slice(0, 1);
    return { say: await bought(next), written, home: next.map((one) => one.id) };
  }
  if (theirs.length === 1) return { say: theirs, written, home: written };
  // Several had them before it was written down: those that have them still.
  const squads = await squadTeamsOf(ds, playerId);
  const still = theirs.filter((team) => squads.includes(team.id));
  return { say: still.length ? still : theirs, written, home: written };
}

/**
 * Who says who a player without an account is. Each of them alone may put the
 * name right; giving the player away takes every one (`assertHasSay`).
 */
export const teamsWithSay = async (
  ds: DataSource,
  playerId: string,
  played?: string[],
): Promise<Doc[]> => (await whoseIs(ds, playerId, await ds.getById("users", playerId), { played })).say;

/** Whose each of some players without an account is, by the player. */
export type WhoseAre = ReadonlyMap<string, Whose>;

/** Whose these are, those with an account left out: they say themselves who they are. */
export async function whoseAre(ds: DataSource, players: readonly Doc[]): Promise<WhoseAre> {
  const seen: Auctions = new Map();
  return new Map(
    await Promise.all(
      players
        .filter((player) => player.is_placeholder === true)
        .map(async (player) => [player.id, await whoseIs(ds, player.id, player, { seen })] as const),
    ),
  );
}

/**
 * Before players join `teamId`, whoever puts them there: writes on each whose
 * they are, where that is not written yet, so that this squad says nothing of
 * it. Nobody's are this team's from now on, or `nobodys`: the tournament's whose
 * auction places them. Answers who of them is a guest in it (`team_players.guest`,
 * so that its pages know of whom to ask whose they are).
 */
export async function settleWhose(
  ds: DataSource,
  whose: WhoseAre,
  teamId: string,
  nobodys = teamId,
): Promise<Set<string>> {
  const guests = new Set<string>();
  await Promise.all(
    [...whose].map(async ([playerId, { say, written, home }]) => {
      const now =
        home === written
          ? home
          : await runScoringTransaction({ ds }, async (t) => {
              const player = await t.getById("users", playerId);
              // Another team was quicker. Theirs holds: it was written before they had them.
              if (!player || String(homeOf(player)) !== String(written)) return homeOf(player);
              const home_ids = home.length ? home : [nobodys];
              t.patch("users", playerId, { home_ids });
              return home_ids;
            });
      const own =
        now.includes(say.length ? teamId : nobodys) || say.some((team) => team.id === teamId);
      if (!own) guests.add(playerId);
    }),
  );
  return guests;
}

/**
 * Hands a player on (a merge, an invitation by email) or puts their name
 * right: only who runs each (`every`) or one of those with a say. A squad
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

/** Players without an account who are other people's, each with those who have the say. */
export type OthersPlayers = ReadonlyMap<string, Doc[]>;

/** Which of these are somebody else's: from a team, but from none of `teams`, and none that one of `people` runs. */
export async function othersAmong(
  ds: DataSource,
  whose: WhoseAre,
  { people, teams = [] }: { people: readonly string[]; teams?: readonly string[] },
): Promise<OthersPlayers> {
  const say = [...whose].map(([id, { say }]) => [id, say] as const);
  const all = [...new Map(say.flatMap(([, from]) => from).map((team) => [team.id, team])).values()];
  const run = await Promise.all(people.map((who) => runBy(ds, all, who)));
  const theirs = new Set([...teams, ...run.flat().map((team) => team.id)]);
  return new Map(
    say.filter(([, from]) => from.length > 0 && !from.some((team) => theirs.has(team.id))),
  );
}

/** The same, by their ids. */
export const playersOfOthers = async (
  ds: DataSource,
  playerIds: readonly string[],
  who: { people: readonly string[]; teams?: readonly string[] },
): Promise<OthersPlayers> =>
  othersAmong(ds, await whoseAre(ds, await ds.getByIds("users", [...playerIds])), who);

/**
 * Whom the caller cannot add to anything: who blocked them, and a player
 * without an account of a team that is led by somebody who did.
 */
export async function keptFrom(
  ds: DataSource,
  callerId: string,
  playerIds: readonly string[],
  others: () => Promise<OthersPlayers>,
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

const LEADS = ["captain_id", "vice_captain_id"];

/** Nobody leads a squad they are not in: before a player leaves it, or as below. */
export async function noLongerLeads(ds: DataSource, teamId: string, playerId: string): Promise<void> {
  const team = await ds.getById("teams", teamId);
  const led = LEADS.filter((lead) => team?.[lead] === playerId);
  if (led.length) await ds.update("teams", teamId, Object.fromEntries(led.map((lead) => [lead, null])));
}

/** Whether a team is run by those who run one of `home`: of one club, or led by one of them. */
async function inSameHands(ds: DataSource, team: Doc, home: Doc[], playerId: string): Promise<boolean> {
  if (home.some((one) => one.club_id && one.club_id === team.club_id)) return true;
  for (const who of new Set([team.created_by, team.captain_id, team.vice_captain_id])) {
    if (typeof who === "string" && who !== playerId && (await runBy(ds, home, who)).length) return true;
  }
  return false;
}

/**
 * Before a player gets an account. What a team gave its guest does not come
 * along, as nobody of it said who they are: it does not find itself led by
 * somebody it never chose. The squad goes on saying they were its captain.
 */
export async function noLongerGuest(ds: DataSource, playerId: string): Promise<void> {
  const [led, home] = await Promise.all([
    Promise.all(LEADS.map((field) => ds.query("teams", [{ field, op: "==", value: playerId }]))),
    teamsWithSay(ds, playerId),
  ]);
  const others = new Map(led.flat().map((team) => [team.id, team]));
  for (const team of home) others.delete(team.id);
  for (const team of others.values()) {
    if (!(await inSameHands(ds, team, home, playerId))) await noLongerLeads(ds, team.id, playerId);
  }
}

/**
 * As a team or an auction is deleted: writes on whoever is from there (`goneId`)
 * whose they are from now on. That is who `next` says (another team of whoever
 * deleted theirs, the one that had bought them), and if nobody, the team that
 * has them.
 */
export async function handOn(
  ds: DataSource,
  goneId: string,
  next: (playerId: string, has: Doc[]) => Promise<Doc[]>,
): Promise<void> {
  const theirs = await ds.query("users", [
    { field: "home_ids", op: "array-contains", value: goneId },
  ]);
  await Promise.all(
    theirs.map(async (player) => {
      let home_ids = homeOf(player).filter((id) => id !== goneId);
      if (!home_ids.length) {
        const has = await whoHas(ds, player.id);
        const to = await next(player.id, has);
        home_ids = (to.length ? to : has.slice(0, 1)).map((team) => team.id);
      }
      if (home_ids.length) await ds.update("users", player.id, { home_ids });
    }),
  );
}

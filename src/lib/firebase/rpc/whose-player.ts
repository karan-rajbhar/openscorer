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

import { auctionOf, poolOf, resultsOf } from "~/lib/auction/parse";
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
import { mergeOf } from "./claim-docs";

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

type Read = (table: string, ids: readonly string[]) => Promise<Doc[]>;

/** Reads each document once, however many of the players asked about share it. */
function readOnce(ds: DataSource): Read {
  const seen = new Map<string, Promise<Doc | null>>();
  return async (table, ids) => {
    const fresh = ids.filter((id) => !seen.has(`${table}/${id}`));
    const docs = fresh.length ? ds.getByIds(table, fresh) : Promise.resolve([]);
    for (const id of fresh) {
      seen.set(`${table}/${id}`, docs.then((all) => all.find((doc) => doc.id === id) ?? null));
    }
    const all = await Promise.all(ids.map((id) => seen.get(`${table}/${id}`)!));
    return all.filter((doc): doc is Doc => doc !== null);
  };
}

/** Those with a say by their ids, as a claim keeps them. One that is gone has none. */
export async function withSayOf(ds: DataSource, ids: string[], read = readOnce(ds)): Promise<Doc[]> {
  const teams = await read("teams", ids);
  const rest = ids.filter((id) => !teams.some((t) => t.id === id));
  return rest.length ? [...teams, ...(await read("tournaments", rest)).map(asCup)] : teams;
}

/** In whose hands a team is. */
const handsOf = (team: Doc) =>
  [team.created_by, team.club_id, team.captain_id, team.vice_captain_id]
    .map((one) => String(one ?? ""))
    .join(" ");

/** Of the teams in the same hands one, the first: whoever makes a side a weekend is one to ask, not forty. */
const oneOfEach = (teams: Doc[]): Doc[] =>
  teams.filter((team, i) => teams.findIndex((one) => handsOf(one) === handsOf(team)) === i);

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
async function whoHas(ds: DataSource, playerId: string, read: Read): Promise<Doc[]> {
  const squads = await ds.query("team_players", byPlayer(playerId));
  const place = (row: Doc) => `${row.guest === true ? 1 : 0}${String(row.created_at ?? "")}`;
  return read("teams", teamIdsOf(squads.sort((a, b) => place(a).localeCompare(place(b)))));
}

/**
 * Whom an auction made is the team's that has bought them there, and its
 * organisers' as long as it goes on. Null: it is over, and they are left over.
 */
async function fromAuction(cup: Doc, playerId: string, read: Read): Promise<Doc | null> {
  const [[auction], [results]] = await Promise.all(
    [AUCTIONS, AUCTION_RESULTS].map((table) => read(table, [cup.id])),
  ) as [Doc[], Doc[]];
  const sale = resultsOf(results ?? null)?.sales.find((s) => s.player_id === playerId);
  const [team] = sale ? await read("teams", [sale.team_id]) : [];
  return team ?? (auction && auction.status !== "finished" ? cup : null);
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
  read: Read,
  played?: string[],
): Promise<{ say: Doc[]; had: Doc[] }> {
  // One after the other: whoever leaves is noted before they are out of it.
  const say = await whoHas(ds, playerId, read);
  const left = teamIdsOf(await ds.query(SQUAD_LEAVERS, byPlayer(playerId)));
  if (say.length) return { say, had: [...say, ...(await read("teams", left))] };
  const before = played ?? (await teamsPlayedFor(ds, playerId, { before: WRITTEN_SINCE }));
  let had = await withSayOf(ds, [...new Set([...left, ...before])], read);
  if (!had.length) had = await withSayOf(ds, await madeBy(ds, playerId), read);
  return { say: had, had };
}

/** Whose a player is. */
interface Whose {
  /** Those who say who they are. */
  say: Doc[];
  /** What is written on them. */
  written: string[];
  /** What is to be: the same, unless nothing is, or nobody of it is left. Empty: whoever's takes them now. */
  home: string[];
  /** Left over by an auction while others had them along: its teams, which can still take them. */
  open?: string[];
}

async function whoseIs(
  ds: DataSource,
  playerId: string,
  player: Doc | null,
  { played, read = readOnce(ds) }: { played?: string[]; read?: Read } = {},
): Promise<Whose> {
  const written = homeOf(player);
  const bought = async (ones: Doc[]) =>
    (
      await Promise.all(ones.map((one) => (one.cup ? fromAuction(one, playerId, read) : one)))
    ).filter((one): one is Doc => one !== null);
  const from = await withSayOf(ds, written, read);
  const theirs = await bought(from);
  if (theirs.length > 1) {
    // Several had them before it was written down: whoever has them still.
    const has = new Set((await whoHas(ds, playerId, read)).map(handsOf));
    const still = theirs.filter((team) => has.has(handsOf(team)));
    return { say: still.length ? still : theirs, written, home: written };
  }
  if (theirs.length) return { say: theirs, written, home: written };
  const { say, had } = await whoHad(ds, playerId, read, played);
  if (!from.length) {
    // Nobody of what is written is left: the one team that has had them longest.
    const next = written.length ? say.slice(0, 1) : say;
    const now = await bought(next);
    const home = (written.length ? next : oneOfEach(had)).map((one) => one.id);
    if (now.length || !next.length) return { say: now, written, home };
  }
  // Left over by an auction: of its own teams the one that has them or let them go.
  const cup = (from[0] ?? say[0])!;
  const open = auctionOf((await read(AUCTIONS, [cup.id]))[0])?.teams.map((team) => team.id) ?? [];
  const teams = had.filter((one) => !one.cup);
  const first = teams.filter((team) => open.includes(team.id)).slice(0, 1);
  if (first.length) return { say: first, written, home: first.map((team) => team.id) };
  // Else its organisers' until a team takes them. Nobody who took them along
  // before it was over is that team, so then it can only be one of its own.
  return teams.length
    ? { say: [cup], written, home: [cup.id], open }
    : { say: [cup], written, home: [] };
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
  const read = readOnce(ds);
  return new Map(
    await Promise.all(
      players
        .filter((player) => player.is_placeholder === true)
        .map(async (player) => [player.id, await whoseIs(ds, player.id, player, { read })] as const),
    ),
  );
}

/**
 * Before another player becomes one with them: whom an auction sold is for good
 * the team's that has bought them. The matches that come along are not to go
 * wherever a sale does that is taken back.
 */
export const forGood = (whose: WhoseAre): WhoseAre =>
  new Map(
    [...whose].map(([id, one]) => {
      const sold = one.home.length > 0 && !one.say.some((from) => from.cup || one.home.includes(from.id));
      return [id, sold ? { ...one, home: one.say.map((team) => team.id) } : one];
    }),
  );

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
    [...whose].map(async ([playerId, { say, written, home, open }]) => {
      const home_ids = open?.includes(teamId) ? [teamId] : home.length ? home : [nobodys];
      const now =
        String(home_ids) === String(written)
          ? written
          : await runScoringTransaction({ ds }, async (t) => {
              const player = await t.getById("users", playerId);
              // Another team was quicker. Theirs holds: it was written before they had them.
              if (!player || String(homeOf(player)) !== String(written)) return homeOf(player);
              t.patch("users", playerId, { home_ids });
              return home_ids;
            });
      const own = home.length
        ? now.includes(teamId) || say.some((team) => team.id === teamId)
        : now.includes(nobodys);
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

/**
 * Before a player gets an account. They go on to lead the teams of their club
 * and of those whose yes it was, and none else: what another gave its guest does
 * not come along, as nobody of it said who they are, and it would find itself led
 * by somebody it never chose. The squad goes on saying they were its captain.
 */
export async function noLongerGuest(ds: DataSource, playerId: string): Promise<void> {
  const [led, home, merge] = await Promise.all([
    Promise.all(LEADS.map((field) => ds.query("teams", [{ field, op: "==", value: playerId }]))),
    teamsWithSay(ds, playerId),
    mergeOf(ds, playerId),
  ]);
  const others = new Map(led.flat().map((team) => [team.id, team]));
  for (const team of home) others.delete(team.id);
  // Nothing says who invited them by email: each of those who can have done it.
  const from = home[0];
  const can = !from || from.cup || from.club_id ? [] : [from.created_by, ...LEADS.map((lead) => from[lead])];
  const yes = merge?.by.length ? merge.by : can.flatMap((who) => (who && who !== playerId ? [String(who)] : []));
  for (const team of others.values()) {
    if (team.club_id && home.some((one) => one.club_id === team.club_id)) continue;
    const runs = await Promise.all(yes.map((who) => runsTeam(ds, team, who)));
    if (merge?.by.length ? runs.some(Boolean) : runs.length > 0 && runs.every(Boolean)) continue;
    await noLongerLeads(ds, team.id, playerId);
  }
}

const playersFrom = (ds: DataSource, id: string): Promise<Doc[]> =>
  ds.query("users", [{ field: "home_ids", op: "array-contains", value: id }]);

/**
 * Before a team or an auction is deleted: whose each player from there
 * (`goneId`) is then, where somebody has them. That is who `next` says of those
 * (another team of whoever deletes theirs), and if nobody, the one that has had
 * them longest.
 */
export async function heirsOf(
  ds: DataSource,
  goneId: string,
  next: (has: Doc[]) => Promise<Doc[]>,
): Promise<Map<string, string[]>> {
  const read = readOnce(ds);
  const heirs = await Promise.all(
    (await playersFrom(ds, goneId)).map(async (player): Promise<[string, string[]]> => {
      const rest = homeOf(player).filter((id) => id !== goneId);
      if (rest.length) return [player.id, rest];
      const has = (await whoHas(ds, player.id, read)).filter((team) => team.id !== goneId);
      const to = oneOfEach(await next(has));
      return [player.id, (to.length ? to : has.slice(0, 1)).map((team) => team.id)];
    }),
  );
  return new Map(heirs.filter(([, home]) => home.length > 0));
}

/**
 * Before an auction goes: whose those it made are then, as if it were over. That
 * is the team that bought them there, or the one of its teams that has them.
 */
export async function leftBy(ds: DataSource, id: string): Promise<Map<string, string[]>> {
  const all = readOnce(ds);
  const read: Read = async (table, ids) => {
    const docs = await all(table, ids);
    return table === AUCTIONS ? docs.map((one) => (one.id === id ? { ...one, status: "finished" } : one)) : docs;
  };
  const left = await Promise.all(
    (await playersFrom(ds, id)).map(async (player): Promise<[string, string[]]> => {
      const { say } = await whoseIs(ds, player.id, player, { read });
      return [player.id, say.filter((one) => !one.cup).map((team) => team.id)];
    }),
  );
  return new Map(left.filter(([, home]) => home.length > 0));
}

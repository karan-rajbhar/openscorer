/**
 * The auction on the server: every write to its documents (`./types`).
 *
 * Live commands (`runCommand`) read what the engine asks for, run one
 * `step` and write its documents, all in one transaction: two phones
 * bidding in the same moment cannot both win, and a command sent twice is
 * applied once. Setup changes (rules, teams, pool, early placements) and
 * what follows the bidding (trades, squads) are functions of their own
 * with the same organiser check.
 *
 * Functions take a `DataSource`, so tests run them on the in-memory one;
 * expected refusals are thrown as `AuctionError` (a message to show) or
 * `AuctionRefusal` (a code, worded by `auctionMessage`).
 */

import { createHash } from "node:crypto";
import {
  blockersOf,
  CANNOT_BE_ADDED,
  hasBlocked,
  renameInBlocks,
} from "~/lib/blocks/store";
import { chunk, type DataSource, type Doc } from "~/lib/firebase/datasource";
import { canonicalJson } from "~/lib/firebase/derive.mjs";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { DbQueryError, newId } from "~/lib/firebase/query-builder";
import { isTournamentOrganiser } from "~/lib/firebase/rpc/auth-helpers";
import {
  playerLeftover,
  stillReferenced,
} from "~/lib/firebase/rpc/merge-player";
import {
  assertMayActForPlaceholder,
  assertMayAddPlayers,
  createPlaceholderProfile,
} from "~/lib/firebase/rpc/profiles";
import { isWaiting } from "~/lib/firebase/rpc/streamers";
import { followKey, renameFollowTarget } from "~/lib/follows/store";
import { isHere } from "~/lib/former-player";
import { CAREER_COLLECTION } from "~/lib/firebase/stats.mjs";
import {
  runScoringTransaction,
  type DocReader,
  type ScoringTx,
} from "~/lib/firebase/scoring/tx";
import type {
  ClubMembershipsRow,
  InvitationsRow,
  TeamsRow,
  TournamentsRow,
  UsersRow,
} from "~/lib/firebase/types";
import { USERS_PRIVATE, userIdsByEmail } from "~/lib/firebase/user-private";
import { similarNamePlayer } from "~/lib/player-search";
import {
  BATTING_HANDS,
  BOWLING_STYLES,
  PLAYING_ROLES,
} from "~/lib/player-profile";
import { typedEmail } from "~/lib/typed-email";
import {
  emptyResults,
  lotId,
  needsOf,
  step,
  type StepContext,
  type StepResult,
} from "./engine";
import { auctionMessage } from "./errors";
import { withoutContact } from "./names";
import { addOwner, ownerKey } from "./owner-invites";
import { auctionOf, liveOf, lotOf, poolOf, resultsOf } from "./parse";
import { auctionRow, poolRow } from "./rows";
import {
  changedRules,
  defaultRules,
  holdRefusal,
  MAX_AMOUNT,
  MAX_OWNERS,
  OWNERS_FULL,
  teamTotals,
  tooDear,
  tooPoor,
} from "./rules";
import { applyTrade, type TradeInput } from "./trade";
import {
  AUCTION_LIVE,
  AUCTION_LOTS,
  AUCTION_POOL,
  AUCTION_REGISTRATIONS,
  AUCTION_RESULTS,
  AUCTIONS,
  AuctionError,
  AuctionRefusal,
  MAX_LISTED_DECIDED,
  MAX_LISTED_WAITING,
  MAX_REGISTRATION_NAME,
  MAX_REGISTRATION_NOTE,
  type Actor,
  type AuctionCommand,
  type AuctionDoc,
  type AuctionRegistration,
  type AuctionRules,
  type AuctionStatus,
  type AuctionTeam,
  type LiveDoc,
  type PoolDoc,
  type PoolPlayer,
  type PoolStats,
  type ResultsDoc,
  type Sale,
  type TradeSide,
} from "./types";

export const MAX_POOL = 400;
/** Players added to the pool in one go. */
export const MAX_ADD = 100;
/** Registrations that may wait for a decision at once. */
export const MAX_REGISTRATIONS = 500;

const NOT_ORGANISER = "Only the tournament's organisers can change the auction";
const NO_AUCTION = "This tournament has no auction yet";

const iso = () => new Date().toISOString();

function tx<R>(ds: DataSource, fn: (t: ScoringTx) => Promise<R>): Promise<R> {
  return runScoringTransaction({ ds }, fn);
}

async function assertOrganiser(
  ds: DataSource,
  id: string,
  uid: string | null | undefined,
): Promise<string> {
  if (!uid || !(await isTournamentOrganiser(ds, id, uid))) {
    throw new AuctionError(NOT_ORGANISER);
  }
  return uid;
}

async function auctionIn(t: ScoringTx, id: string): Promise<AuctionDoc> {
  const auction = auctionOf(await t.getById(AUCTIONS, id));
  if (!auction) throw new AuctionError(NO_AUCTION);
  return auction;
}

async function resultsIn(t: ScoringTx, id: string): Promise<ResultsDoc> {
  return resultsOf(await t.getById(AUCTION_RESULTS, id)) ?? emptyResults(id);
}

async function poolIn(t: ScoringTx, id: string): Promise<PoolDoc> {
  return (
    poolOf(await t.getById(AUCTION_POOL, id)) ?? {
      id,
      players: [],
      version: 0,
      updated_at: null,
    }
  );
}

function putAuction(
  t: ScoringTx,
  auction: AuctionDoc,
  now: string,
): AuctionDoc {
  const next = { ...auction, version: auction.version + 1, updated_at: now };
  t.put(AUCTIONS, next.id, auctionRow(next));
  return next;
}

function putPool(t: ScoringTx, pool: PoolDoc, now: string): PoolDoc {
  const next = { ...pool, version: pool.version + 1, updated_at: now };
  t.put(AUCTION_POOL, next.id, poolRow(next));
  return next;
}

function putResults(
  t: ScoringTx,
  results: ResultsDoc,
  now: string,
): ResultsDoc {
  const next = { ...results, version: results.version + 1, updated_at: now };
  t.put(AUCTION_RESULTS, next.id, next);
  return next;
}

/**
 * Copies the auction's status onto its tournament (`auction_status`), which
 * the tournament page reads anyway: it then knows whether to offer the
 * Auction tab without another read. Null once it has none. Only a tournament
 * that still exists is written (a patch would otherwise create a stub).
 */
async function stageTournamentStatus(
  t: ScoringTx,
  id: string,
  status: AuctionStatus | null,
): Promise<void> {
  const tournament = await t.getById("tournaments", id);
  if (tournament && (tournament.auction_status ?? null) !== status) {
    t.patch("tournaments", id, { auction_status: status });
  }
}

export async function loadAuction(
  ds: DataSource,
  id: string,
): Promise<AuctionDoc | null> {
  return auctionOf(await ds.getById(AUCTIONS, id));
}

/** The tournament's confirmed teams, as the auction lists them. */
export async function confirmedTeams(
  ds: DataSource,
  tournamentId: string,
): Promise<AuctionTeam[]> {
  const registrations = await ds.query("tournament_registrations", [
    { field: "tournament_id", op: "==", value: tournamentId },
  ]);
  const ids = registrations
    .filter((r) => r.status === "confirmed" && typeof r.team_id === "string")
    .map((r) => r.team_id as string);
  if (ids.length === 0) return [];
  const teams = (await ds.getByIds("teams", ids)) as unknown as TeamsRow[];
  return teams
    .map((team) => ({
      id: team.id,
      name: team.name,
      short_name: team.short_name ?? null,
      logo_url: team.logo_url ?? null,
      primary_color: team.primary_color ?? null,
      owners: [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Sets the tournament's auction up (default rules, its confirmed teams,
 * an empty pool), or answers the one it has.
 */
export async function createAuction(
  ds: DataSource,
  uid: string | null,
  tournamentId: string,
): Promise<AuctionDoc> {
  const by = await assertOrganiser(ds, tournamentId, uid);
  const tournament = (await ds.getById(
    "tournaments",
    tournamentId,
  )) as unknown as TournamentsRow | null;
  if (!tournament) throw new AuctionError("Tournament not found");
  if (tournament.status === "completed" || tournament.status === "cancelled") {
    throw new AuctionError("This tournament is over");
  }
  const teams = await confirmedTeams(ds, tournamentId);
  const now = iso();
  return tx(ds, async (t) => {
    const existing = auctionOf(await t.getById(AUCTIONS, tournamentId));
    if (existing) return existing;
    const auction: AuctionDoc = {
      id: tournamentId,
      tournament_id: tournamentId,
      name: tournament.name,
      status: "setup",
      rules: defaultRules(),
      teams,
      registration_open: false,
      squads_synced_at: null,
      run: 1,
      created_by: by,
      created_at: now,
      updated_at: now,
      version: 1,
    };
    t.put(AUCTIONS, tournamentId, auctionRow(auction));
    t.put(
      AUCTION_POOL,
      tournamentId,
      poolRow({ id: tournamentId, players: [], version: 1, updated_at: now }),
    );
    t.put(AUCTION_RESULTS, tournamentId, {
      ...emptyResults(tournamentId),
      version: 1,
      updated_at: now,
    });
    await stageTournamentStatus(t, tournamentId, "setup");
    return auction;
  });
}

/**
 * Saves a change to the rules (`RulesChange`): any time until the auction
 * finishes, with nobody on the block. It may not leave a team beyond the
 * new purse or squad size.
 */
export async function saveRules(
  ds: DataSource,
  uid: string | null,
  id: string,
  change: unknown,
): Promise<AuctionDoc> {
  await assertOrganiser(ds, id, uid);
  const now = iso();
  return tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    // Mid-auction too, between players: a need can come up on the day.
    if (auction.status === "finished") {
      throw new AuctionError("Reopen the auction to change its rules");
    }
    // A bid standing on the block was taken under the old rules: a
    // smaller purse or squad could be sold straight past.
    const live = liveOf(await t.getById(AUCTION_LIVE, id));
    if (live?.lot) {
      throw new AuctionError(
        "Sell or pass the player on the block first, then change the rules",
      );
    }
    const rules = changedRules(auction.rules, change);
    const results = await resultsIn(t, id);
    assertTeamsFit(auction, rules, results);
    // Players of a category the rules no longer have are in none.
    const known = new Set(rules.categories.map((c) => c.id));
    const pool = await poolIn(t, id);
    // As `changedRules` asks of the categories, for a price of their own.
    const sold = new Set(results.sales.map((sale) => sale.player_id));
    const poor = pool.players.find(
      ({ id: playerId, base_price: base }) =>
        base !== null &&
        tooDear(base, rules) &&
        !tooDear(base, auction.rules) &&
        !sold.has(playerId),
    );
    if (poor) {
      throw new AuctionError(tooPoor(poor.name, poor.base_price!, rules));
    }
    const lost = (p: PoolPlayer) =>
      p.category_id !== null && !known.has(p.category_id);
    if (pool.players.some(lost)) {
      putPool(
        t,
        {
          ...pool,
          players: pool.players.map((p) =>
            lost(p) ? { ...p, category_id: null } : p,
          ),
        },
        now,
      );
    }
    // Another order starts from its own first group, not from the category
    // last chosen under the old one.
    if (live?.draw_from && rules.order !== auction.rules.order) {
      t.put(AUCTION_LIVE, id, {
        ...live,
        draw_from: null,
        version: live.version + 1,
        updated_at: now,
      });
    }
    return putAuction(t, { ...auction, rules }, now);
  });
}

/** Refuses rules that a team's squad as it stands already breaks. */
function assertTeamsFit(
  auction: AuctionDoc,
  rules: AuctionRules,
  results: ResultsDoc,
): void {
  for (const team of teamTotals(
    results,
    auction.teams.map((x) => x.id),
  )) {
    const name = auction.teams.find((x) => x.id === team.id)?.name ?? "A team";
    if (team.spent > rules.purse) {
      throw new AuctionError(`${name} has already spent more than this purse`);
    }
    if (team.count > rules.max_squad) {
      throw new AuctionError(
        `${name} already has more players than this squad size`,
      );
    }
    for (const category of rules.categories) {
      const held = team.cats[category.id] ?? 0;
      if (category.max_per_team !== null && held > category.max_per_team) {
        throw new AuctionError(
          `${name} already has ${held} ${category.name} players, more than this limit`,
        );
      }
    }
  }
}

/**
 * Which of the tournament's confirmed teams take part (before the start).
 * A team left out gives back the players placed in it.
 */
export async function setTeams(
  ds: DataSource,
  uid: string | null,
  id: string,
  teamIds: string[],
): Promise<AuctionDoc> {
  await assertOrganiser(ds, id, uid);
  const confirmed = await confirmedTeams(ds, id);
  const wanted = new Set(teamIds);
  const chosen = confirmed.filter((team) => wanted.has(team.id));
  if (chosen.length !== wanted.size) {
    throw new AuctionError(
      "Only teams confirmed in the tournament can take part",
    );
  }
  const now = iso();
  return tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    if (auction.status !== "setup") {
      throw new AuctionError("Teams are fixed once the auction has started");
    }
    const owners = new Map(auction.teams.map((x) => [x.id, x.owners]));
    const teams = chosen.map((team) => ({
      ...team,
      owners: owners.get(team.id) ?? [],
    }));
    const results = await resultsIn(t, id);
    const kept = results.sales.filter((sale) => wanted.has(sale.team_id));
    if (kept.length !== results.sales.length) {
      putResults(t, { ...results, sales: kept }, now);
    }
    return putAuction(t, { ...auction, teams }, now);
  });
}

/** Opens or closes the registration link. */
export async function setRegistrationOpen(
  ds: DataSource,
  uid: string | null,
  id: string,
  open: boolean,
): Promise<AuctionDoc> {
  await assertOrganiser(ds, id, uid);
  const now = iso();
  return tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    if (auction.registration_open === open) return auction;
    return putAuction(t, { ...auction, registration_open: open }, now);
  });
}

// ---------------------------------------------------------------------------
// Owners: who may bid for a team from their own phone
// ---------------------------------------------------------------------------

export type OwnerInviteStatus =
  | "added_owner"
  | "already_owner"
  | "invited"
  | "already_invited";

/** The invitations to own one of the auction's teams, not taken up yet. */
async function ownerInvites(
  ds: DataSource,
  id: string,
): Promise<InvitationsRow[]> {
  const invites = (await ds.query("invitations", [
    { field: "auction_ids", op: "array-contains", value: id },
  ])) as unknown as InvitationsRow[];
  return invites.filter((invite) => invite.status === "pending");
}

/**
 * Names the person with this email an owner of the team. Someone already
 * on OpenScorer becomes one at once; anyone else gets a pending app invite
 * (as scorers and streamers do) and becomes one when they first sign in.
 */
export async function inviteOwner(
  ds: DataSource,
  uid: string | null,
  id: string,
  teamId: string,
  rawEmail: string,
): Promise<{ status: OwnerInviteStatus; name?: string | null }> {
  const by = await assertOrganiser(ds, id, uid);
  const email = typedEmail(rawEmail);
  if (!email) throw new AuctionError("This is not a whole email address");
  const auction = await loadAuction(ds, id);
  if (!auction) throw new AuctionError(NO_AUCTION);
  const team = auction.teams.find((x) => x.id === teamId);
  if (!team) throw new AuctionError(auctionMessage("unknown_team"));

  const key = ownerKey(id, teamId);
  const [[memberId], invites] = await Promise.all([
    userIdsByEmail(ds, email),
    ownerInvites(ds, id),
  ]);
  // By any of the organisers: two of them asking one person ask once.
  const asked = new Set(
    invites
      .filter((invite) => invite.auction_owner_keys?.includes(key))
      .map((invite) => invite.email),
  );
  // Those who were asked have a place too: one too many would sign in and
  // own nothing, without a word.
  if (
    !asked.has(email) &&
    !team.owners.some((owner) => owner.id === memberId) &&
    team.owners.length + asked.size >= MAX_OWNERS
  ) {
    throw new AuctionError(OWNERS_FULL);
  }
  if (memberId) {
    const owns = team.owners.some((owner) => owner.id === memberId);
    if (!owns && (await hasBlocked(ds, memberId, by))) {
      throw new AuctionError(CANNOT_BE_ADDED);
    }
    const result = await addOwner(ds, id, teamId, memberId);
    if (result !== "missing") {
      const member = (await ds.getById(
        "users",
        memberId,
      )) as unknown as UsersRow | null;
      return {
        status: result === "added" ? "added_owner" : "already_owner",
        name: member?.full_name ?? null,
      };
    }
  }

  if (asked.has(email)) return { status: "already_invited" };

  const now = iso();
  const pending = (
    (await ds.query("invitations", [
      { field: "email", op: "==", value: email },
    ])) as unknown as InvitationsRow[]
  )
    // Their own invite only: adding to someone else's would hand this
    // auction's organisers a say over that person's invite.
    .find((invite) => isWaiting(invite) && invite.invited_by === by);
  if (pending) {
    await ds.update("invitations", pending.id, {
      auction_owner_keys: [...(pending.auction_owner_keys ?? []), key],
      auction_ids: [...new Set([...(pending.auction_ids ?? []), id])],
      updated_at: now,
    });
    return { status: "invited" };
  }
  await ds.insert("invitations", [
    {
      id: newId(),
      email,
      invited_by: by,
      status: "pending",
      accepted_by: null,
      scorer_match_ids: [],
      streamer_match_ids: [],
      auction_owner_keys: [key],
      auction_ids: [id],
      created_at: now,
      updated_at: now,
    },
  ]);
  return { status: "invited" };
}

export async function removeOwner(
  ds: DataSource,
  uid: string | null,
  id: string,
  teamId: string,
  ownerId: string,
): Promise<AuctionDoc> {
  await assertOrganiser(ds, id, uid);
  const now = iso();
  return tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    return putAuction(
      t,
      {
        ...auction,
        teams: auction.teams.map((team) =>
          team.id === teamId
            ? { ...team, owners: team.owners.filter((o) => o.id !== ownerId) }
            : team,
        ),
      },
      now,
    );
  });
}

export interface PendingOwner {
  invite_id: string;
  team_id: string;
  email: string;
}

/** Owners invited by email who have not signed in yet (organisers only). */
export async function pendingOwners(
  ds: DataSource,
  uid: string | null,
  id: string,
): Promise<PendingOwner[]> {
  await assertOrganiser(ds, id, uid);
  const prefix = `${id}|`;
  return (await ownerInvites(ds, id)).flatMap((invite) =>
    (invite.auction_owner_keys ?? [])
      .filter((key) => key.startsWith(prefix))
      .map((key) => ({
        invite_id: invite.id,
        team_id: key.slice(prefix.length),
        email: invite.email,
      })),
  );
}

/** Takes a pending owner off a team; their app invite itself stays. */
export async function cancelOwnerInvite(
  ds: DataSource,
  uid: string | null,
  id: string,
  inviteId: string,
  teamId: string,
): Promise<void> {
  await assertOrganiser(ds, id, uid);
  const invite = (await ds.getById(
    "invitations",
    inviteId,
  )) as unknown as InvitationsRow | null;
  if (!invite) return;
  const keys = (invite.auction_owner_keys ?? []).filter(
    (key) => key !== ownerKey(id, teamId),
  );
  const stillHere = keys.some((key) => key.startsWith(`${id}|`));
  await ds.update("invitations", inviteId, {
    auction_owner_keys: keys,
    auction_ids: (invite.auction_ids ?? []).filter(
      (auctionId) => auctionId !== id || stillHere,
    ),
    updated_at: iso(),
  });
}

// ---------------------------------------------------------------------------
// The pool
// ---------------------------------------------------------------------------

const OTHER_TEAMS_PLAYER =
  "Plays for a team you do not run: ask that team to put them forward";

/**
 * Which of these players without an account the organiser may put
 * forward: one in an auction team's squad, one whose team the organiser
 * has a say over (the rule for adding one to a squad), or one nobody has:
 * in no squad and with no match played. Their squads are read together,
 * not player by player.
 */
async function poolablePlaceholders(
  ds: DataSource,
  uid: string,
  userIds: string[],
  teamIds: string[],
): Promise<Set<string>> {
  const rows = (
    await Promise.all(
      chunk(userIds, 30).map((ids) =>
        ds.query("team_players", [{ field: "user_id", op: "in", value: ids }]),
      ),
    )
  ).flat();
  const squadsOf = new Map<string, string[]>();
  for (const row of rows) {
    const user = String(row.user_id);
    squadsOf.set(user, [...(squadsOf.get(user) ?? []), String(row.team_id)]);
  }
  const checks = await Promise.all(
    userIds.map(async (userId): Promise<[string, boolean]> => {
      const squads = squadsOf.get(userId) ?? [];
      if (squads.some((teamId) => teamIds.includes(teamId))) {
        return [userId, true];
      }
      try {
        await assertMayActForPlaceholder(ds, uid, userId, {
          every: false,
          known: "",
        });
        return [userId, true];
      } catch (err) {
        // Only a refusal is an answer; anything else is a failure.
        if (!(err instanceof DbQueryError && err.code === "42501")) throw err;
      }
      if (squads.length > 0) return [userId, false];
      const played = await ds.query(
        "player_matches",
        [{ field: "user_id", op: "==", value: userId }],
        { limit: 1 },
      );
      return [userId, played.length === 0];
    }),
  );
  return new Set(checks.filter(([, may]) => may).map(([userId]) => userId));
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function rateOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** A player's career document as the figures their card shows. */
function careerFiguresOf(stats: Doc): PoolStats {
  const acc = (stats.acc ?? {}) as { hs?: { no?: unknown } | null };
  return {
    matches: num(stats.total_matches),
    runs: num(stats.total_runs),
    wickets: num(stats.total_wickets),
    strike_rate: rateOf(stats.strike_rate),
    economy: rateOf(stats.economy_rate),
    innings: num(stats.total_innings_batted),
    not_outs: num(stats.not_outs),
    highest: rateOf(stats.highest_score),
    highest_not_out: acc.hs?.no === true,
    average: rateOf(stats.batting_average),
    fours: num(stats.total_fours),
    sixes: num(stats.total_sixes),
    fifties: num(stats.half_centuries),
    hundreds: num(stats.centuries),
    bowling_innings: num(stats.total_innings_bowled),
    overs: num(stats.total_overs_bowled),
    best:
      typeof stats.best_bowling_figures === "string" &&
      stats.best_bowling_figures
        ? stats.best_bowling_figures
        : null,
    bowling_average: rateOf(stats.bowling_average),
    five_fors: num(stats.five_wicket_hauls),
    catches: num(stats.total_catches),
    stumpings: num(stats.total_stumpings),
    run_outs: num(stats.total_run_outs),
  };
}

function poolPlayerOf(user: UsersRow, stats: Doc | undefined): PoolPlayer {
  return {
    id: user.id,
    name: user.full_name || "Player",
    username: user.username ?? null,
    avatar_url: user.avatar_url ?? null,
    role: user.playing_role ?? null,
    batting_hand: user.batting_hand ?? null,
    bowling_style: user.bowling_style ?? null,
    category_id: null,
    base_price: null,
    stats: stats ? careerFiguresOf(stats) : null,
  };
}

/**
 * `held`, the auction's card of a player, with what their profile says now.
 * The name the auction knows them by, their category and their price stay,
 * and so do the figures held when the profile has none to give.
 */
function freshCard(
  held: PoolPlayer,
  user: UsersRow,
  stats: Doc | undefined,
): PoolPlayer {
  const card = poolPlayerOf(user, stats);
  return {
    ...held,
    username: card.username,
    avatar_url: card.avatar_url,
    role: card.role,
    batting_hand: card.batting_hand,
    bowling_style: card.bowling_style,
    stats: card.stats ?? held.stats,
  };
}

/**
 * The players' photos as the transaction sees them. A replaced photo's file
 * is deleted, so a link read any earlier may be to nothing by now.
 */
async function photosIn(
  t: ScoringTx,
  ids: string[],
): Promise<Map<string, string | null>> {
  const users = (await t.getByIds("users", ids)) as unknown as UsersRow[];
  return new Map(users.map((u) => [u.id, u.avatar_url ?? null]));
}

export interface PoolAddResult {
  added: number;
  skipped: Array<{ id: string; name: string; reason: string }>;
}

/**
 * Puts existing players into the pool, with their career figures as they
 * stand. `trusted`: a player the organiser has just created (an approved
 * registration), whom no team has yet. `sentIn`: the registration this one
 * player is approved for.
 */
export async function addPoolPlayers(
  ds: DataSource,
  uid: string | null,
  id: string,
  playerIds: string[],
  { trusted = false, sentIn }: { trusted?: boolean; sentIn?: string } = {},
): Promise<PoolAddResult> {
  const by = await assertOrganiser(ds, id, uid);
  const ids = [...new Set(playerIds.filter((p) => typeof p === "string" && p))];
  if (ids.length === 0) return { added: 0, skipped: [] };
  if (ids.length > MAX_ADD) {
    throw new AuctionError(`Add up to ${MAX_ADD} players at a time`);
  }
  const auction = await loadAuction(ds, id);
  if (!auction) throw new AuctionError(NO_AUCTION);
  if (auction.status === "finished") {
    throw new AuctionError("The auction has finished");
  }
  const [found, stats] = await Promise.all([
    ds.getByIds("users", ids) as unknown as Promise<UsersRow[]>,
    ds.getByIds("player_career_stats", ids),
  ]);
  const users = found.filter(isHere);
  const statsOf = new Map(stats.map((row) => [row.id, row]));
  const teamIds = auction.teams.map((team) => team.id);
  const skipped: PoolAddResult["skipped"] = [];
  const ready: PoolPlayer[] = [];
  const unsigned = trusted
    ? []
    : users.filter((u) => u.is_placeholder === true).map((u) => u.id);
  const poolable =
    unsigned.length > 0
      ? await poolablePlaceholders(ds, by, unsigned, teamIds)
      : new Set<string>();
  // Not of those who sent in their name themselves.
  const blockedBy =
    trusted || sentIn || unsigned.length === users.length
      ? new Set<string>()
      : await blockersOf(ds, by);
  for (const user of users) {
    const allowed =
      trusted || user.is_placeholder !== true || poolable.has(user.id);
    if (blockedBy.has(user.id)) {
      skipped.push({
        id: user.id,
        name: user.full_name || "Player",
        reason: CANNOT_BE_ADDED,
      });
    } else if (allowed) {
      const card = poolPlayerOf(user, statsOf.get(user.id));
      // A profile the auction has just made may later be merged into the
      // player it turns out to be (`mergePoolPlayer`).
      ready.push(trusted ? { ...card, added_new: true } : card);
    } else {
      skipped.push({
        id: user.id,
        name: user.full_name || "Player",
        reason: OTHER_TEAMS_PLAYER,
      });
    }
  }
  // Merged or removed since the screen found them: never "added".
  const there = new Set(users.map((user) => user.id));
  for (const gone of ids.filter((playerId) => !there.has(playerId))) {
    skipped.push({
      id: gone,
      name: "A player",
      reason: "Their page is no longer on OpenScorer",
    });
  }

  const now = iso();
  return tx(ds, async (t) => {
    const pool = await poolIn(t, id);
    const have = new Set(pool.players.map((p) => p.id));
    const fresh = ready.filter((p) => !have.has(p.id));
    const result = {
      added: fresh.length,
      // Who is in it already is not refused, whoever put them there.
      skipped: skipped.filter((p) => !have.has(p.id)),
    };
    if (sentIn && (fresh.length > 0 || have.has(ids[0]!))) {
      await decideRegistration(t, id, sentIn, by, {
        status: "approved",
        player_id: ids[0],
      });
    }
    if (fresh.length === 0) return result;
    assertRoomFor(pool, fresh.length);
    const current = await photosIn(
      t,
      fresh.map((p) => p.id),
    );
    const players = fresh.map((p) => ({
      ...p,
      avatar_url: current.get(p.id) ?? null,
    }));
    putPool(t, { ...pool, players: [...pool.players, ...players] }, now);
    return result;
  });
}

/**
 * An id worked out from what it names, shaped like any other: the same
 * parts give the same id, so a thing made twice is one thing.
 */
function stableId(...parts: string[]): string {
  const hex = createHash("sha256").update(parts.join(":")).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

/**
 * The profile id of a player added by name: worked out here from the
 * auction and the screen's request id, never the request id itself. What
 * the screen sends must not be able to name an existing profile, or it
 * would be a way to pool anyone, past the rule for players without an
 * account. The same request still gives the same id (one player).
 */
function newPlayerIdOf(auctionId: string, requestId: string): string {
  return stableId("auction-new-player", auctionId, requestId);
}

function assertRoomFor(pool: PoolDoc | null, more: number): void {
  if ((pool?.players.length ?? 0) + more > MAX_POOL) {
    throw new AuctionError(`The pool holds up to ${MAX_POOL} players`);
  }
}

/** A new player's name, as the organiser types it. */
export const MAX_PLAYER_NAME = 60;

/**
 * Adds someone who is not on OpenScorer to the pool by name: a profile
 * without an account, as a squad's "add as a new player" makes. The
 * screen searches first and asks twice for a name that is already taken;
 * this only makes the player. `requestId` is the screen's id for this one
 * addition: the same request sent twice (a slow answer, a second press) is
 * one player.
 */
export async function createPoolPlayer(
  ds: DataSource,
  uid: string | null,
  id: string,
  rawName: string,
  requestId: string,
): Promise<PoolAddResult> {
  const by = await assertOrganiser(ds, id, uid);
  const name = withoutContact(clip(rawName, MAX_PLAYER_NAME));
  if (name.length < 2) throw new AuctionError("Enter the player's name");
  if (!/^[\w-]{8,64}$/.test(requestId)) {
    throw new AuctionError("Could not add the player. Try again");
  }
  const auction = await loadAuction(ds, id);
  if (!auction) throw new AuctionError(NO_AUCTION);
  if (auction.status === "finished") {
    throw new AuctionError("The auction has finished");
  }
  // Asked before the profile is made: a full pool leaves nobody behind.
  const pool = poolOf(await ds.getById(AUCTION_POOL, id));
  assertRoomFor(pool, 1);
  const created = await createPlaceholderProfile(
    derivedFieldsDataSource(ds),
    name,
    {},
    newPlayerIdOf(id, requestId),
  );
  return addPoolPlayers(ds, by, id, [created.userId], { trusted: true });
}

/**
 * Takes every pool player's figures, photo and role again from their
 * profile, as they stand now: a pool is often made weeks before the
 * auction. A profile that has gone keeps the card it had.
 */
async function takeFreshFigures(
  ds: DataSource,
  id: string,
): Promise<{ updated: number }> {
  const pool = poolOf(await ds.getById(AUCTION_POOL, id));
  const ids = pool?.players.map((p) => p.id) ?? [];
  if (ids.length === 0) return { updated: 0 };
  const [users, stats] = await Promise.all([
    ds.getByIds("users", ids) as unknown as Promise<UsersRow[]>,
    ds.getByIds("player_career_stats", ids),
  ]);
  const statsOf = new Map(stats.map((row) => [row.id, row]));
  const userOf = new Map(users.map((user) => [user.id, user]));
  const now = iso();
  return tx(ds, async (t) => {
    const current = await poolIn(t, id);
    const photos = await photosIn(t, [...userOf.keys()]);
    let updated = 0;
    const players = current.players.map((player) => {
      const user = userOf.get(player.id);
      if (!user) return player;
      updated += 1;
      return {
        ...freshCard(player, user, statsOf.get(player.id)),
        avatar_url: photos.get(player.id) ?? null,
      };
    });
    putPool(t, { ...current, players }, now);
    return { updated };
  });
}

/** {@link takeFreshFigures} for an organiser, before or during the auction. */
export async function refreshPoolFigures(
  ds: DataSource,
  uid: string | null,
  id: string,
): Promise<{ updated: number }> {
  await assertOrganiser(ds, id, uid);
  const auction = await loadAuction(ds, id);
  if (!auction) throw new AuctionError(NO_AUCTION);
  if (auction.status === "finished") {
    throw new AuctionError("The auction has finished");
  }
  return takeFreshFigures(ds, id);
}

/**
 * The card of the player coming up, brought up to date with their profile
 * in the transaction that puts them on the block, so nobody bids on old
 * figures. The pool, which every screen follows, is written only when
 * something on the card changed.
 */
async function freshenOnBlock(
  t: ScoringTx,
  pool: PoolDoc,
  playerId: string,
  now: string,
): Promise<void> {
  const held = pool.players.find((p) => p.id === playerId);
  const [user, stats] = await Promise.all([
    t.getById("users", playerId),
    t.getById("player_career_stats", playerId),
  ]);
  if (!held || !user) return;
  const card = freshCard(
    held,
    user as unknown as UsersRow,
    stats ?? undefined,
  );
  if (canonicalJson(card) === canonicalJson(held)) return;
  putPool(
    t,
    { ...pool, players: pool.players.map((p) => (p === held ? card : p)) },
    now,
  );
}

/**
 * Merges a player the auction added as new into the player on OpenScorer
 * they turn out to be: the auction's place, price and outcome go to that
 * player, an approved registration names them, and the profile the
 * auction made is removed, all in one transaction. Only such a profile
 * with nothing else to it: one in a squad, with matches or in another
 * auction is merged from its team's page, where its matches move too.
 * Refused while either is on the block, when both came up in the auction
 * (one outcome would be lost), and into another team's player without an
 * account (`poolablePlaceholders`, as when they are added).
 */
export async function mergePoolPlayer(
  ds: DataSource,
  uid: string | null,
  id: string,
  from: string,
  to: string,
): Promise<{ name: string }> {
  const by = await assertOrganiser(ds, id, uid);
  if (!from || !to || from === to) {
    throw new AuctionError("Choose the player they are");
  }
  const auction = await loadAuction(ds, id);
  if (!auction) throw new AuctionError(NO_AUCTION);
  const pool = poolOf(await ds.getById(AUCTION_POOL, id));
  const entry = pool?.players.find((p) => p.id === from);
  if (!entry) throw new AuctionError("That player is not in the pool");
  const name = entry.name;
  if (entry.added_new !== true) {
    throw new AuctionError(
      `${name} was not added as a new player: only a player the auction made can be merged here`,
    );
  }
  const keeper = (await ds.getById("users", to)) as unknown as UsersRow | null;
  if (!isHere(keeper)) throw new AuctionError("That player is no longer on OpenScorer");
  const keeperIn = pool!.players.some((p) => p.id === to);
  if (!keeperIn && keeper.is_placeholder === true) {
    const teamIds = auction.teams.map((team) => team.id);
    const may = await poolablePlaceholders(ds, by, [to], teamIds);
    if (!may.has(to)) throw new AuctionError(OTHER_TEAMS_PLAYER);
  }
  if (!keeperIn && (await hasBlocked(ds, to, by))) {
    throw new AuctionError(CANNOT_BE_ADDED);
  }
  const [leftover, squads, pools, registrations, career] = await Promise.all([
    playerLeftover(ds, from),
    ds.query("team_players", [{ field: "user_id", op: "==", value: from }], {
      limit: 1,
    }),
    ds.query(AUCTION_POOL, [
      { field: "player_ids", op: "array-contains", value: from },
    ]),
    ds.query(AUCTION_REGISTRATIONS, [
      { field: "player_id", op: "==", value: from },
    ]),
    ds.getByIds(CAREER_COLLECTION, [to]),
  ]);
  if (!leftover.placeholder) {
    throw new AuctionError(
      `${name} has their own account now, so they cannot be merged away`,
    );
  }
  if (leftover.otherMatches > 0) {
    throw new AuctionError(
      `${name} has played matches since. Merge them from their team's page, where the matches move too`,
    );
  }
  if (squads.length > 0) {
    throw new AuctionError(
      `${name} is in a team's squad now. Merge them from the team's page`,
    );
  }
  if (pools.some((other) => other.id !== id)) {
    throw new AuctionError(`${name} is in another auction too`);
  }
  if (await stillReferenced(ds, from)) {
    throw new AuctionError(
      `${name} is named elsewhere on OpenScorer, so they cannot be merged here`,
    );
  }
  const card = poolPlayerOf(keeper, career[0]);
  const now = iso();

  await tx(ds, async (t) => {
    const current = await poolIn(t, id);
    const results = await resultsIn(t, id);
    const live = liveOf(await t.getById(AUCTION_LIVE, id));
    const lots = await t.query(AUCTION_LOTS, [
      { field: "auction_id", op: "==", value: id },
      { field: "player_id", op: "==", value: from },
    ]);
    // Checked again here: a lot may have opened since.
    const block = live?.lot?.player_id;
    if (block === from || block === to) {
      throw new AuctionError("Finish with the player on the block first");
    }
    const outcome = (player: string) =>
      results.sales.some((sale) => sale.player_id === player) ||
      results.unsold.some((row) => row.player_id === player);
    if (outcome(from) && outcome(to)) {
      throw new AuctionError(
        `${name} and ${card.name} both came up in the auction. Put one of them back first`,
      );
    }

    // One place in the pool: the player's own when they had one, with
    // the category and price set for the new name where theirs are unset.
    const made = current.players.find((p) => p.id === from);
    const own = current.players.find((p) => p.id === to);
    // Whoever of the two is in a team stays in the category of that sale.
    const sold = [made, own].find((p) =>
      results.sales.some((sale) => sale.player_id === p?.id),
    );
    const kept: PoolPlayer = {
      ...card,
      category_id: sold
        ? sold.category_id
        : (own?.category_id ?? made?.category_id ?? null),
      base_price: own?.base_price ?? made?.base_price ?? null,
    };
    putPool(
      t,
      {
        ...current,
        players: own
          ? current.players
              .filter((p) => p.id !== from)
              .map((p) => (p.id === to ? kept : p))
          : current.players.map((p) => (p.id === from ? kept : p)),
      },
      now,
    );

    // Their outcome and trades under the player's id and name.
    const swap = (player: string) => (player === from ? to : player);
    const touched =
      outcome(from) ||
      results.trades.some((trade) =>
        [...trade.a.player_ids, ...trade.b.player_ids].includes(from),
      );
    let resultsVersion = results.version;
    if (touched) {
      const named = <T extends { player_id: string; name: string }>(row: T) =>
        row.player_id === from
          ? { ...row, player_id: to, name: card.name }
          : row;
      const side = (s: TradeSide): TradeSide => ({
        ...s,
        player_ids: s.player_ids.map(swap),
      });
      resultsVersion = putResults(
        t,
        {
          ...results,
          sales: results.sales.map(named),
          unsold: results.unsold.map(named),
          trades: results.trades.map((trade) => ({
            ...trade,
            a: side(trade.a),
            b: side(trade.b),
          })),
        },
        now,
      ).version;
    }
    if (live && (touched || live.last?.player_id === from)) {
      // Paired with the results it was written with (`results_version`).
      t.put(AUCTION_LIVE, id, {
        ...live,
        last:
          live.last?.player_id === from
            ? { ...live.last, player_id: to, name: card.name }
            : live.last,
        results_version: resultsVersion,
        version: live.version + 1,
        updated_at: now,
      });
    }
    for (const lot of lots) {
      const was = lot.was_unsold as Doc | null | undefined;
      t.patch(AUCTION_LOTS, lot.id, {
        player_id: to,
        name: card.name,
        ...(was ? { was_unsold: { ...was, player_id: to } } : {}),
      });
    }
    for (const row of registrations) {
      t.patch(AUCTION_REGISTRATIONS, row.id, {
        player_id: to,
        updated_at: now,
      });
    }
    // The profile the auction made, with nothing left naming it.
    t.delete(USERS_PRIVATE, from);
    t.delete(CAREER_COLLECTION, from);
    t.delete("users", from);
  });
  // Anyone who followed the new name follows the player.
  await renameFollowTarget(
    ds,
    followKey("player", from),
    followKey("player", to),
  );
  await renameInBlocks(ds, from, to);
  return { name: card.name };
}

/** New players added from one pasted list. */
export const MAX_NEW_AT_ONCE = 50;
/** Names looked up on OpenScorer at the same moment. */
const LOOK_UPS_AT_ONCE = 5;

export interface NewPlayersResult {
  /** The names added as new players. */
  added: string[];
  /** Names not added, each with why: the organiser decides those singly. */
  held: Array<{ name: string; reason: string }>;
}

/**
 * Adds several people who are not on OpenScorer from a list of names. A
 * list is the one place a name is not looked at by a person first, so it
 * only makes the players nobody could be mistaken for: a name that is, or
 * sounds like, someone in the pool, earlier in the list or on OpenScorer
 * (`similarTo`, which answers that person's name) is held back with the
 * reason, to be added by search or singly, where a second tap is asked.
 * `similarTo` must throw when it could not look: that is never "nobody".
 */
export async function createPoolPlayers(
  ds: DataSource,
  uid: string | null,
  id: string,
  rawNames: string[],
  similarTo: (name: string) => Promise<string | null>,
  /** Takes them from the caller's allowance for today, or throws. */
  spend: (count: number) => Promise<void> = async () => undefined,
): Promise<NewPlayersResult> {
  const by = await assertOrganiser(ds, id, uid);
  const names = (Array.isArray(rawNames) ? rawNames : [])
    .map((name) => withoutContact(clip(name, MAX_PLAYER_NAME)))
    .filter((name) => name.length >= 2);
  if (names.length === 0) throw new AuctionError("Enter at least one name");
  if (names.length > MAX_NEW_AT_ONCE) {
    throw new AuctionError(`Add up to ${MAX_NEW_AT_ONCE} names at a time`);
  }
  // Now that it is an organiser's real list; each name costs a look-up.
  await spend(names.length);
  const auction = await loadAuction(ds, id);
  if (!auction) throw new AuctionError(NO_AUCTION);
  if (auction.status === "finished") {
    throw new AuctionError("The auction has finished");
  }
  const pool = poolOf(await ds.getById(AUCTION_POOL, id));
  const inPool = (pool?.players ?? []).map((p) => ({ id: p.id, name: p.name }));
  // First what needs no look-up: someone in the pool, or earlier in the list.
  const reasons = new Map<string, string>();
  const candidates: Array<{ id: string; name: string }> = [];
  for (const name of names) {
    const here = similarNamePlayer(name, inPool);
    const earlier = here ? null : similarNamePlayer(name, candidates);
    if (here) {
      reasons.set(name, `${here.name} is already in the pool`);
    } else if (earlier) {
      reasons.set(name, `Sounds like ${earlier.name}, earlier in the list`);
    } else {
      candidates.push({
        id: newPlayerIdOf(id, `list:${name.toLowerCase()}`),
        name,
      });
    }
  }
  // Then everyone else is looked up on OpenScorer, a few at a time.
  for (let i = 0; i < candidates.length; i += LOOK_UPS_AT_ONCE) {
    await Promise.all(
      candidates.slice(i, i + LOOK_UPS_AT_ONCE).map(async ({ name }) => {
        const twin = await similarTo(name);
        if (twin) {
          reasons.set(
            name,
            `${twin} is already on OpenScorer: add them by search, or this name on its own if it is someone else`,
          );
        }
      }),
    );
  }
  const fresh = candidates.filter(({ name }) => !reasons.has(name));
  assertRoomFor(pool, fresh.length);
  const dds = derivedFieldsDataSource(ds);
  for (const player of fresh) {
    await createPlaceholderProfile(dds, player.name, {}, player.id);
  }
  if (fresh.length > 0) {
    await addPoolPlayers(
      ds,
      by,
      id,
      fresh.map((player) => player.id),
      { trusted: true },
    );
  }
  return {
    added: fresh.map((player) => player.name),
    held: names.flatMap((name) => {
      const reason = reasons.get(name);
      return reason ? [{ name, reason }] : [];
    }),
  };
}

/** Takes a player out of the pool, unless the auction has placed them. */
export async function removePoolPlayer(
  ds: DataSource,
  uid: string | null,
  id: string,
  playerId: string,
): Promise<void> {
  await assertOrganiser(ds, id, uid);
  const now = iso();
  await tx(ds, async (t) => {
    const pool = await poolIn(t, id);
    const player = pool.players.find((p) => p.id === playerId);
    if (!player) return;
    const results = await resultsIn(t, id);
    const live = liveOf(await t.getById(AUCTION_LIVE, id));
    if (results.sales.some((sale) => sale.player_id === playerId)) {
      throw new AuctionError(
        `${player.name} is in a team already. Take them out of it first`,
      );
    }
    if (
      results.unsold.some((u) => u.player_id === playerId) ||
      live?.lot?.player_id === playerId
    ) {
      throw new AuctionError(
        `${player.name} has come up in the auction. Put them back in the pool first`,
      );
    }
    putPool(
      t,
      { ...pool, players: pool.players.filter((p) => p.id !== playerId) },
      now,
    );
  });
}

/**
 * Whether Undo would bring this player back up. It does so in the category
 * and at the base price they had, so it ends when their category changes.
 */
const undoBrings = (live: LiveDoc | null, playerId: string): live is LiveDoc =>
  !!live && live.undo !== null && live.last?.player_id === playerId;

/**
 * A player's category and own base price (null: the category's). The
 * category stays for a player in a team or on the block, as in
 * {@link setPlayersCategory}.
 */
export async function updatePoolPlayer(
  ds: DataSource,
  uid: string | null,
  id: string,
  playerId: string,
  change: { category_id?: string | null; base_price?: number | null },
): Promise<void> {
  await assertOrganiser(ds, id, uid);
  const now = iso();
  await tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    if (auction.status === "finished") {
      throw new AuctionError("The auction has finished");
    }
    const pool = await poolIn(t, id);
    const player = pool.players.find((p) => p.id === playerId);
    if (!player) throw new AuctionError(auctionMessage("unknown_player"));
    const next = { ...player };
    if (change.category_id !== undefined) {
      const category = change.category_id || null;
      if (
        category !== null &&
        !auction.rules.categories.some((c) => c.id === category)
      ) {
        throw new AuctionError("The rules have no such category");
      }
      if (category !== player.category_id) {
        const results = await resultsIn(t, id);
        const live = liveOf(await t.getById(AUCTION_LIVE, id));
        const where = results.sales.some((sale) => sale.player_id === playerId)
          ? "already in a team"
          : live?.lot?.player_id === playerId
            ? "on the block"
            : null;
        if (where) {
          throw new AuctionError(
            `${player.name} is ${where}, so their category stays`,
          );
        }
        if (undoBrings(live, playerId)) {
          t.put(AUCTION_LIVE, id, liveAfter(live, auction, results, now));
        }
      }
      next.category_id = category;
    }
    if (change.base_price !== undefined) {
      const base = change.base_price;
      if (
        base !== null &&
        !(Number.isInteger(base) && base > 0 && base <= MAX_AMOUNT)
      ) {
        throw new AuctionError(auctionMessage("bad_amount"));
      }
      const dear =
        base !== null &&
        base !== player.base_price &&
        tooDear(base, auction.rules);
      if (dear) throw new AuctionError(dear);
      next.base_price = base;
    }
    putPool(
      t,
      {
        ...pool,
        players: pool.players.map((p) => (p.id === playerId ? next : p)),
      },
      now,
    );
  });
}

/**
 * Puts several pool players in a category at once, or in none (`null`).
 * A player already in a team keeps the category they were bought in (the
 * team's count of it was taken then), and so does the player on the block
 * (their lot was opened under it): both are left out, with why.
 */
export async function setPlayersCategory(
  ds: DataSource,
  uid: string | null,
  id: string,
  playerIds: string[],
  categoryId: string | null,
): Promise<{
  updated: number;
  skipped: Array<{ id: string; name: string; reason: string }>;
}> {
  await assertOrganiser(ds, id, uid);
  const wanted = new Set(playerIds.filter((p) => typeof p === "string"));
  if (wanted.size > MAX_POOL) {
    throw new AuctionError(`Change up to ${MAX_POOL} players at a time`);
  }
  const now = iso();
  return tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    if (auction.status === "finished") {
      throw new AuctionError("The auction has finished");
    }
    if (
      categoryId !== null &&
      !auction.rules.categories.some((c) => c.id === categoryId)
    ) {
      throw new AuctionError("The rules have no such category");
    }
    const pool = await poolIn(t, id);
    const results = await resultsIn(t, id);
    const live = liveOf(await t.getById(AUCTION_LIVE, id));
    const placed = new Set(results.sales.map((sale) => sale.player_id));
    const skipped: Array<{ id: string; name: string; reason: string }> = [];
    let updated = 0;
    const players = pool.players.map((player) => {
      if (!wanted.has(player.id)) return player;
      if (placed.has(player.id)) {
        skipped.push({
          id: player.id,
          name: player.name,
          reason: "Already in a team",
        });
        return player;
      }
      if (live?.lot?.player_id === player.id) {
        skipped.push({
          id: player.id,
          name: player.name,
          reason: "On the block",
        });
        return player;
      }
      if (player.category_id === categoryId) return player;
      updated += 1;
      if (undoBrings(live, player.id)) {
        t.put(AUCTION_LIVE, id, liveAfter(live, auction, results, now));
      }
      return { ...player, category_id: categoryId };
    });
    if (updated > 0) putPool(t, { ...pool, players }, now);
    return { updated, skipped };
  });
}

export type PoolSource = { kind: "club" } | { kind: "team"; team_id: string };

/**
 * People the organiser can put forward in one go: the members of the
 * tournament's club, or the squad of one of the auction's teams. Those
 * already in the pool are left out.
 */
export async function poolCandidates(
  ds: DataSource,
  uid: string | null,
  id: string,
  source: PoolSource,
): Promise<Array<{ id: string; name: string }>> {
  await assertOrganiser(ds, id, uid);
  const auction = await loadAuction(ds, id);
  if (!auction) throw new AuctionError(NO_AUCTION);
  const pool = poolOf(await ds.getById(AUCTION_POOL, id));
  const have = new Set(pool?.players.map((p) => p.id) ?? []);
  let people: Array<{ id: string; name: string }> = [];
  if (source.kind === "team") {
    if (!auction.teams.some((team) => team.id === source.team_id)) {
      throw new AuctionError(auctionMessage("unknown_team"));
    }
    const team = (await ds.getById(
      "teams",
      source.team_id,
    )) as unknown as TeamsRow | null;
    people = (team?.roster ?? [])
      .filter((entry) => typeof entry.user_id === "string")
      .map((entry) => ({
        id: entry.user_id as string,
        name: entry.user?.full_name || "Player",
      }));
  } else {
    const tournament = (await ds.getById(
      "tournaments",
      id,
    )) as unknown as TournamentsRow | null;
    if (!tournament?.club_id) return [];
    const members = (await ds.query("club_memberships", [
      { field: "club_id", op: "==", value: tournament.club_id },
    ])) as unknown as ClubMembershipsRow[];
    people = members
      .filter((m) => m.status === "active" && typeof m.user_id === "string")
      .map((m) => ({
        id: m.user_id as string,
        name: m.user_snapshot?.full_name || "Player",
      }));
  }
  return people
    .filter((person) => !have.has(person.id))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// Placing players before the auction starts (captains, retained players)
// ---------------------------------------------------------------------------

const AFTER_START = "Once the auction has started, do this from its screen";

/** Puts a pool player in a team at a price (0 allowed), before the start. */
export async function placePlayer(
  ds: DataSource,
  uid: string | null,
  id: string,
  playerId: string,
  teamId: string,
  price: number,
): Promise<void> {
  await assertOrganiser(ds, id, uid);
  const now = iso();
  await tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    if (auction.status !== "setup") throw new AuctionError(AFTER_START);
    const pool = await poolIn(t, id);
    const player = pool.players.find((p) => p.id === playerId);
    if (!player) throw new AuctionError(auctionMessage("unknown_player"));
    const results = await resultsIn(t, id);
    if (results.sales.some((sale) => sale.player_id === playerId)) {
      throw new AuctionError(auctionMessage("already_sold"));
    }
    const team = teamTotals(
      results,
      auction.teams.map((x) => x.id),
    ).find((x) => x.id === teamId);
    if (!team) throw new AuctionError(auctionMessage("unknown_team"));
    if (!Number.isInteger(price) || price < 0 || price > MAX_AMOUNT) {
      throw new AuctionError(auctionMessage("bad_amount"));
    }
    const refusal = holdRefusal(auction.rules, team, player.category_id, price);
    if (refusal) throw new AuctionError(auctionMessage(refusal));
    const sale: Sale = {
      player_id: player.id,
      name: player.name,
      team_id: teamId,
      price,
      lot: null,
      kind: "pre",
      category_id: player.category_id,
      at: now,
    };
    putResults(t, { ...results, sales: [...results.sales, sale] }, now);
  });
}

/** Takes an early placement back, before the start. */
export async function unplacePlayer(
  ds: DataSource,
  uid: string | null,
  id: string,
  playerId: string,
): Promise<void> {
  await assertOrganiser(ds, id, uid);
  const now = iso();
  await tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    if (auction.status !== "setup") throw new AuctionError(AFTER_START);
    const results = await resultsIn(t, id);
    const sales = results.sales.filter((sale) => sale.player_id !== playerId);
    if (sales.length !== results.sales.length) {
      putResults(t, { ...results, sales }, now);
    }
  });
}

// ---------------------------------------------------------------------------
// Live commands
// ---------------------------------------------------------------------------

/**
 * Runs one command for `actor` in a transaction: what the engine needs is
 * read, one step is taken and its documents are written together. Throws
 * `AuctionRefusal` when the rules refuse it. Players' figures are brought
 * up to date on the way: everybody's at the start, and those of whoever
 * comes up.
 */
export async function runCommand(
  ds: DataSource,
  actor: Actor,
  id: string,
  command: AuctionCommand,
  ctx: Partial<StepContext> = {},
): Promise<StepResult> {
  const now = ctx.now ?? iso();
  const outcome = await tx(ds, async (t) => {
    const auction = auctionOf(await t.getById(AUCTIONS, id));
    if (!auction) throw new AuctionRefusal("not_started");
    const live = liveOf(await t.getById(AUCTION_LIVE, id));
    const needs = needsOf(command, live);
    const [results, pool, lot] = await Promise.all([
      needs.results ? resultsIn(t, id) : null,
      needs.pool ? poolIn(t, id) : null,
      needs.lot === null
        ? null
        : t
            .getById(AUCTION_LOTS, lotId(id, needs.lot, auction.run))
            .then(lotOf),
    ]);
    const result = step({ auction, live, results, pool, lot }, command, actor, {
      now,
      random: ctx.random ?? Math.random,
    });
    if (result.status === "applied") {
      const { writes } = result;
      t.put(AUCTION_LIVE, id, writes.live);
      if (writes.auction) {
        t.put(AUCTIONS, id, auctionRow(writes.auction));
        await stageTournamentStatus(t, id, writes.auction.status);
      }
      if (writes.results) t.put(AUCTION_RESULTS, id, writes.results);
      if (writes.lot) t.put(AUCTION_LOTS, writes.lot.id, writes.lot);
      if (command.type === "next" && pool && writes.lot) {
        await freshenOnBlock(t, pool, writes.lot.player_id, now);
      }
    }
    return result;
  });
  if (command.type === "start" && outcome.status === "applied") {
    try {
      await takeFreshFigures(ds, id);
    } catch (err) {
      // The auction is on: whoever comes up is brought up to date then.
      console.error("Updating the players' figures at the start failed:", err);
    }
  }
  return outcome;
}

/** The live document after a change made outside the engine. */
function liveAfter(
  live: LiveDoc,
  auction: AuctionDoc,
  results: ResultsDoc,
  now: string,
): LiveDoc {
  return {
    ...live,
    teams: teamTotals(
      results,
      auction.teams.map((team) => team.id),
    ),
    undo: null,
    rev: live.rev + 1,
    results_version: results.version,
    version: live.version + 1,
    updated_at: now,
  };
}

/**
 * Records a trade between two teams, once the block is clear. `requestId` is
 * the screen's id for this one trade: sent again after a lost answer it is
 * known by it, as nothing else tells two equal payments apart.
 */
export async function recordTrade(
  ds: DataSource,
  uid: string | null,
  id: string,
  input: TradeInput,
  requestId: string = newId(),
): Promise<ResultsDoc> {
  const by = await assertOrganiser(ds, id, uid);
  if (!/^[\w-]{8,64}$/.test(requestId)) {
    throw new AuctionError("Could not record the trade. Try again");
  }
  const now = iso();
  return tx(ds, async (t) => {
    const auction = await auctionIn(t, id);
    const live = liveOf(await t.getById(AUCTION_LIVE, id));
    if (!live) throw new AuctionError(auctionMessage("not_started"));
    const results = await resultsIn(t, id);
    if (results.trades.some((trade) => trade.id === requestId)) return results;
    if (live.lot) throw new AuctionError(auctionMessage("lot_open"));
    let traded: ResultsDoc;
    try {
      traded = applyTrade(auction, results, input, {
        id: requestId,
        by,
        at: now,
      });
    } catch (err) {
      if (err instanceof AuctionRefusal) {
        throw new AuctionError(auctionMessage(err.code));
      }
      throw err;
    }
    const next = putResults(t, traded, now);
    t.put(AUCTION_LIVE, id, liveAfter(live, auction, next, now));
    return next;
  });
}

// ---------------------------------------------------------------------------
// Squads into teams
// ---------------------------------------------------------------------------

export interface SquadSync {
  added: number;
  removed: number;
  /** Players whose profile no longer exists. */
  missing: string[];
  /** The teams whose squad changed. */
  team_ids: string[];
  /**
   * Teams the organiser has no say over (another club's, say): left as
   * they are, for whoever runs them to copy.
   */
  skipped: Array<{ team_id: string; name: string }>;
  /** How many teams this copy covered: the ones the caller has a say over. */
  covered: number;
}

/** Whether `uid` may add players to the team (the rule for any squad). */
async function mayAddTo(
  ds: DataSource,
  uid: string,
  teamId: string,
): Promise<boolean> {
  try {
    await assertMayAddPlayers(ds, uid, teamId, null);
    return true;
  } catch (err) {
    if (err instanceof DbQueryError) return false;
    throw err;
  }
}

/**
 * Copies the auction's squads to the teams: every placed player joins
 * their team's standing squad, and a player a trade moved leaves the
 * auction team they were in. Safe to run again: it only adds what is
 * missing.
 *
 * Each squad is written only by someone who may add players to that team
 * (its creator, captains, its club's admins: the rule for any squad). An
 * organiser copies every team they have that say over and is told which
 * they have not; whoever runs one of those copies their own.
 */
export async function syncSquads(
  ds: DataSource,
  uid: string | null,
  id: string,
): Promise<SquadSync> {
  if (!uid) throw new AuctionError(NOT_ORGANISER);
  const by = uid;
  const auction = await loadAuction(ds, id);
  if (!auction) throw new AuctionError(NO_AUCTION);
  const [organiser, say] = await Promise.all([
    isTournamentOrganiser(ds, id, by),
    Promise.all(auction.teams.map((team) => mayAddTo(ds, by, team.id))),
  ]);
  const mine = auction.teams.filter((_, i) => say[i]);
  if (!organiser && mine.length === 0) {
    throw new AuctionError(
      "Only the tournament's organisers or whoever runs a team can copy its squad",
    );
  }
  const live = liveOf(await ds.getById(AUCTION_LIVE, id));
  if (live?.lot) throw new AuctionError(auctionMessage("lot_open"));
  const results = resultsOf(await ds.getById(AUCTION_RESULTS, id));
  if (!results || results.sales.length === 0) {
    throw new AuctionError("No player has a team yet");
  }

  const dds = derivedFieldsDataSource(ds);
  const holder = new Map(results.sales.map((s) => [s.player_id, s.team_id]));
  const profiles = await ds.getByIds("users", [...holder.keys()]);
  const known = new Set(profiles.filter(isHere).map((user) => user.id));
  const traded = new Set(
    results.trades.flatMap((trade) => [
      ...trade.a.player_ids,
      ...trade.b.player_ids,
    ]),
  );
  const mineIds = new Set(mine.map((team) => team.id));
  const sync: SquadSync = {
    added: 0,
    removed: 0,
    missing: results.sales
      .filter((sale) => mineIds.has(sale.team_id) && !known.has(sale.player_id))
      .map((sale) => sale.name),
    team_ids: [],
    covered: mine.length,
    skipped: organiser
      ? auction.teams
          .filter((_, i) => !say[i])
          .map((team) => ({ team_id: team.id, name: team.name }))
      : [],
  };
  const now = iso();

  for (const team of mine) {
    const rows = await ds.query("team_players", [
      { field: "team_id", op: "==", value: team.id },
    ]);
    const inSquad = new Map(rows.map((row) => [String(row.user_id), row]));
    const joining = results.sales.filter(
      (sale) =>
        sale.team_id === team.id &&
        known.has(sale.player_id) &&
        !inSquad.has(sale.player_id),
    );
    if (joining.length > 0) {
      await dds.insert(
        "team_players",
        joining.map((sale) => ({
          // The same row whoever copies, and however many at once: an
          // organiser and the team's own manager tapping together write
          // one row, not two.
          id: stableId("auction-squad", team.id, sale.player_id),
          team_id: team.id,
          user_id: sale.player_id,
          jersey_number: null,
          batting_order: null,
          is_playing_xi: false,
          role_in_team: "player",
          added_by: by,
          created_at: now,
        })),
      );
    }
    // Only players a trade took elsewhere leave: nobody else is touched.
    const leaving = [...traded].filter(
      (playerId) =>
        inSquad.has(playerId) &&
        holder.has(playerId) &&
        holder.get(playerId) !== team.id,
    );
    for (const playerId of leaving) {
      await dds.delete("team_players", inSquad.get(playerId)!.id);
    }
    if (leaving.length > 0) await clearLeads(dds, team.id, leaving);
    if (joining.length + leaving.length > 0) sync.team_ids.push(team.id);
    sync.added += joining.length;
    sync.removed += leaving.length;
  }

  // Marked as copied only when this copy reached a team: an organiser
  // with a say over none has copied nothing.
  if (organiser && mine.length > 0) {
    await tx(ds, async (t) => {
      const current = await auctionIn(t, id);
      putAuction(t, { ...current, squads_synced_at: now }, now);
    });
  }
  return sync;
}

/** A captain or vice-captain who left the squad no longer leads it. */
async function clearLeads(
  ds: DataSource,
  teamId: string,
  gone: string[],
): Promise<void> {
  const team = (await ds.getById(
    "teams",
    teamId,
  )) as unknown as TeamsRow | null;
  if (!team) return;
  const patch: Record<string, unknown> = {};
  if (team.captain_id && gone.includes(team.captain_id)) {
    patch.captain_id = null;
  }
  if (team.vice_captain_id && gone.includes(team.vice_captain_id)) {
    patch.vice_captain_id = null;
  }
  if (Object.keys(patch).length > 0) {
    await ds.update("teams", teamId, { ...patch, updated_at: iso() });
  }
}

// ---------------------------------------------------------------------------
// Starting over, and deleting
// ---------------------------------------------------------------------------

/** Deletes documents a few at a time, together (no hooks to wait for). */
async function deleteAll(
  ds: DataSource,
  table: string,
  ids: string[],
): Promise<void> {
  for (const group of chunk(ids, 25)) {
    await Promise.all(group.map((docId) => ds.delete(table, docId)));
  }
}

/** Deletes the auction's lots, or only those of runs before `beforeRun`. */
async function deleteLots(
  ds: DataSource,
  id: string,
  beforeRun = Number.POSITIVE_INFINITY,
): Promise<void> {
  const lots = await ds.query(AUCTION_LOTS, [
    { field: "auction_id", op: "==", value: id },
  ]);
  await deleteAll(
    ds,
    AUCTION_LOTS,
    lots
      .filter((lot) => (Number(lot.run) || 1) < beforeRun)
      .map((lot) => lot.id),
  );
}

/**
 * Back to before the start: the bidding's results and log go; the rules,
 * teams, pool and early placements stay. Squads already copied to the
 * teams are not touched.
 */
export async function resetAuction(
  ds: DataSource,
  uid: string | null,
  id: string,
): Promise<AuctionDoc> {
  await assertOrganiser(ds, id, uid);
  const now = iso();
  const auction = await tx(ds, async (t) => {
    const current = await auctionIn(t, id);
    const results = await resultsIn(t, id);
    putResults(
      t,
      {
        ...emptyResults(id),
        version: results.version,
        // The trades go too: back to the team that first gave them away.
        sales: results.sales
          .filter((sale) => sale.kind === "pre")
          .map((sale) => {
            const from = results.trades
              .flatMap((trade) => [trade.a, trade.b])
              .find((side) => side.player_ids.includes(sale.player_id));
            return from ? { ...sale, team_id: from.team_id } : sale;
          }),
      },
      now,
    );
    t.delete(AUCTION_LIVE, id);
    await stageTournamentStatus(t, id, "setup");
    // A new run: its lots take ids of their own, so the old log can be
    // cleared afterwards without meeting a lot of the run that follows.
    // The squads in the teams stay, but they are not this run's.
    return putAuction(
      t,
      {
        ...current,
        status: "setup",
        run: current.run + 1,
        squads_synced_at: null,
      },
      now,
    );
  });
  await deleteLots(ds, id, auction.run);
  return auction;
}

/** The auction's documents of its tournament's own id. */
const OWN_DOCS = [AUCTION_LIVE, AUCTION_RESULTS, AUCTION_POOL, AUCTIONS];

/** What there can be hundreds of: each player's lot, each name sent in. */
async function deleteLists(ds: DataSource, id: string): Promise<void> {
  await deleteLots(ds, id);
  const registrations = await ds.query(AUCTION_REGISTRATIONS, [
    { field: "auction_id", op: "==", value: id },
  ]);
  await deleteAll(
    ds,
    AUCTION_REGISTRATIONS,
    registrations.map((row) => row.id),
  );
}

/** Removes everything of the auction (with its tournament). */
export async function deleteAuction(ds: DataSource, id: string): Promise<void> {
  await deleteLists(ds, id);
  for (const table of OWN_DOCS) await ds.delete(table, id);
}

/**
 * Takes an auction that has not begun off its tournament again. Gone already
 * is no error: on a weak signal the same tap comes twice, and the second one
 * clears away what the first may have left.
 */
export async function discardAuction(
  ds: DataSource,
  uid: string | null,
  id: string,
): Promise<void> {
  await assertOrganiser(ds, id, uid);
  await tx(ds, async (t) => {
    const auction = auctionOf(await t.getById(AUCTIONS, id));
    if (auction && auction.status !== "setup") {
      throw new AuctionError("The auction has begun, so it cannot be removed");
    }
    await stageTournamentStatus(t, id, null);
    for (const table of OWN_DOCS) t.delete(table, id);
  });
  // The next auction may be set up by now: from here on only what it cannot
  // have yet. Whoever was named by email and has not signed in would get a
  // team in it without being named again.
  for (const owner of await pendingOwners(ds, uid, id)) {
    await cancelOwnerInvite(ds, uid, id, owner.invite_id, owner.team_id);
  }
  await deleteLists(ds, id);
}

// ---------------------------------------------------------------------------
// Registrations: players putting themselves forward
// ---------------------------------------------------------------------------

function oneOf(
  options: readonly (readonly [string, string])[],
  value: unknown,
): string | null {
  return options.some(([key]) => key === value) ? (value as string) : null;
}

function clip(value: unknown, max: number): string {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

/**
 * A registration from the public form. No account and no profile is made:
 * it waits for an organiser, who matches it to a player or adds a new one.
 */
export async function submitRegistration(
  ds: DataSource,
  id: string,
  raw: Record<string, unknown>,
): Promise<AuctionRegistration> {
  const auction = await loadAuction(ds, id);
  if (!auction || !auction.registration_open || auction.status === "finished") {
    throw new AuctionError("Registration is closed", "closed");
  }
  const name = withoutContact(clip(raw.name, MAX_REGISTRATION_NAME));
  if (name.length < 2) throw new AuctionError("Enter your name");
  const details = {
    role: oneOf(PLAYING_ROLES, raw.role),
    batting_hand: oneOf(BATTING_HANDS, raw.batting_hand),
    bowling_style: oneOf(BOWLING_STYLES, raw.bowling_style),
    note: clip(raw.note, MAX_REGISTRATION_NOTE) || null,
  };
  const ofAuction = { field: "auction_id", op: "==" as const, value: id };
  // The very same request sent twice (a double tap, a second try) is one.
  // Two people of one name are two: the organiser tells them apart. Found
  // by the name's key, so a submit never reads the whole list.
  const sameName = (await ds.query(AUCTION_REGISTRATIONS, [
    ofAuction,
    { field: "name_key", op: "==", value: name.toLowerCase() },
  ])) as unknown as AuctionRegistration[];
  const same = sameName.find(
    (r) =>
      r.status === "pending" &&
      (r.role ?? null) === details.role &&
      (r.batting_hand ?? null) === details.batting_hand &&
      (r.bowling_style ?? null) === details.bowling_style &&
      (r.note ?? null) === details.note,
  );
  if (same) return same;
  // Only those still waiting count: deciding them makes room again.
  const waiting = await ds.count(AUCTION_REGISTRATIONS, [
    ofAuction,
    { field: "status", op: "==", value: "pending" },
  ]);
  if (waiting >= MAX_REGISTRATIONS) {
    throw new AuctionError("Registration is full. Ask the organiser");
  }
  const now = iso();
  const registration: AuctionRegistration = {
    id: newId(),
    auction_id: id,
    name,
    name_key: name.toLowerCase(),
    ...details,
    status: "pending",
    player_id: null,
    decided_by: null,
    created_at: now,
    updated_at: now,
  };
  await ds.insert(AUCTION_REGISTRATIONS, [{ ...registration }]);
  return registration;
}

/**
 * The auction's registrations for its organisers: those waiting first
 * (up to 200), then up to 50 already decided, each newest first.
 */
export async function listRegistrations(
  ds: DataSource,
  uid: string | null,
  id: string,
): Promise<AuctionRegistration[]> {
  await assertOrganiser(ds, id, uid);
  const ofAuction = { field: "auction_id", op: "==" as const, value: id };
  // Two bounded reads, never the whole list: who is waiting, and some of
  // those decided (not promised to be the latest: ordering the query by
  // time would need a composite index).
  const [waiting, decided] = (await Promise.all([
    ds.query(
      AUCTION_REGISTRATIONS,
      [ofAuction, { field: "status", op: "==", value: "pending" }],
      { limit: MAX_LISTED_WAITING },
    ),
    ds.query(
      AUCTION_REGISTRATIONS,
      [
        ofAuction,
        { field: "status", op: "in", value: ["approved", "rejected"] },
      ],
      { limit: MAX_LISTED_DECIDED },
    ),
  ])) as unknown as [AuctionRegistration[], AuctionRegistration[]];
  const latestFirst = (a: AuctionRegistration, b: AuctionRegistration) =>
    b.created_at.localeCompare(a.created_at);
  // Some were sent in with a phone number, before it was left out. The
  // organiser looks each up by this name, and with a number finds nobody.
  return [...waiting.sort(latestFirst), ...decided.sort(latestFirst)].map(
    (r) => ({ ...r, name: withoutContact(r.name) || r.name }),
  );
}

async function pendingRegistration(
  ds: Pick<DocReader, "getById">,
  id: string,
  registrationId: string,
): Promise<AuctionRegistration> {
  const row = (await ds.getById(
    AUCTION_REGISTRATIONS,
    registrationId,
  )) as unknown as AuctionRegistration | null;
  if (!row || row.auction_id !== id) {
    throw new AuctionError("Registration not found");
  }
  if (row.status !== "pending") {
    throw new AuctionError("This registration was already decided");
  }
  return row;
}

/**
 * Writes what was decided about a name in the transaction that does it: the
 * second of two organisers at one name hears that it was, and does nothing.
 */
async function decideRegistration(
  t: ScoringTx,
  id: string,
  registrationId: string,
  by: string,
  decided: { status: "approved" | "rejected"; player_id?: string },
): Promise<void> {
  await pendingRegistration(t, id, registrationId);
  t.patch(AUCTION_REGISTRATIONS, registrationId, {
    ...decided,
    decided_by: by,
    updated_at: iso(),
  });
}

/**
 * Approves a registration into the pool: as the existing player the
 * organiser matched it to (`player_id`), or as a new player made from it.
 */
export async function approveRegistration(
  ds: DataSource,
  uid: string | null,
  id: string,
  registrationId: string,
  choice: { player_id: string } | { create: true; name?: string },
): Promise<PoolAddResult> {
  const by = await assertOrganiser(ds, id, uid);
  const registration = await pendingRegistration(ds, id, registrationId);
  let result: PoolAddResult;
  if ("player_id" in choice) {
    result = await addPoolPlayers(ds, by, id, [choice.player_id], {
      sentIn: registrationId,
    });
    if (result.skipped.length > 0) {
      throw new AuctionError(result.skipped[0]!.reason);
    }
    const pool = poolOf(await ds.getById(AUCTION_POOL, id));
    if (!pool?.players.some((p) => p.id === choice.player_id)) {
      throw new AuctionError("Player not found");
    }
  } else {
    // Sent in by an older page it can be a number: the organiser types a name.
    const name = withoutContact(
      clip(choice.name, MAX_PLAYER_NAME) || registration.name,
    );
    if (!name) {
      throw new AuctionError(
        "That is a number or an address, not a name. Add them by their name under Players",
      );
    }
    // Asked before the profile is made, as for a name an organiser types: a
    // full pool, or an auction that is over, leaves nobody behind.
    const auction = await loadAuction(ds, id);
    if (!auction) throw new AuctionError(NO_AUCTION);
    if (auction.status === "finished") {
      throw new AuctionError("The auction has finished");
    }
    const pool = poolOf(await ds.getById(AUCTION_POOL, id));
    // In it since a try that ended half way, they need no more room.
    const isIn = pool?.players.some((p) => p.id === registration.id);
    if (!isIn) assertRoomFor(pool, 1);
    // Under the registration's own id: approving twice (a double tap, a
    // retry after a failure) answers the same player, never a second one.
    const created = await createPlaceholderProfile(
      derivedFieldsDataSource(ds),
      name,
      {
        playing_role: registration.role,
        batting_hand: registration.batting_hand,
        bowling_style: registration.bowling_style,
      },
      registration.id,
    );
    result = await addPoolPlayers(ds, by, id, [created.userId], {
      trusted: true,
      sentIn: registrationId,
    });
  }
  return result;
}

export async function rejectRegistration(
  ds: DataSource,
  uid: string | null,
  id: string,
  registrationId: string,
): Promise<void> {
  const by = await assertOrganiser(ds, id, uid);
  await tx(ds, (t) =>
    decideRegistration(t, id, registrationId, by, { status: "rejected" }),
  );
}

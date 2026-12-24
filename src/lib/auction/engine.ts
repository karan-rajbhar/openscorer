/**
 * The auction engine: one pure step from the documents as stored and a
 * command to the documents to write. The server runs it inside a
 * transaction (`~/lib/auction/store`), tests run it on plain objects.
 *
 * - A command carries an id and the state it was entered against (`rev`):
 *   the same id is applied once, and a command entered against an older
 *   state is refused (`stale`), so two screens never act on each other's
 *   leftovers: a sale tapped as a new bid lands does not sell at that bid.
 * - The lot's document is the log. What the screens follow
 *   (`LiveDoc.lot`) is rebuilt from it after every bid and every undo, and
 *   the teams' totals are counted again from the results after every
 *   change to them: nothing is patched in place.
 * - Nothing loaded is modified: a retried transaction reads afresh.
 */

import {
  basePriceOf,
  bidRefusal,
  holdRefusal,
  MAX_AMOUNT,
  teamTotals,
} from "./rules";
import { drawChoices, nextDraw } from "./draw";
import {
  AUCTION_SCREENS,
  AuctionRefusal,
  type Actor,
  type AuctionAction,
  type AuctionCommand,
  type AuctionDoc,
  type AuctionRules,
  type AuctionStatus,
  type LiveDoc,
  type LiveLast,
  type LiveLot,
  type LotDoc,
  type PoolDoc,
  type PoolPlayer,
  type ResultsDoc,
  type Sale,
  type UnsoldEntry,
} from "./types";

/** Command ids remembered, so a repeated send is applied once. */
export const RECENT_COMMANDS = 30;
/** Bids of the current lot shown on the screens. */
export const RECENT_BIDS = 6;

/** The documents a step works from; null where it did not ask for one. */
export interface Loaded {
  auction: AuctionDoc;
  live: LiveDoc | null;
  results: ResultsDoc | null;
  pool: PoolDoc | null;
  lot: LotDoc | null;
}

/** What a step needs loaded besides the auction and its live document. */
export interface Needs {
  results: boolean;
  pool: boolean;
  /** The lot to load, by number. */
  lot: number | null;
}

/** The documents a step changed, whole. */
export interface Writes {
  live: LiveDoc;
  auction?: AuctionDoc;
  results?: ResultsDoc;
  lot?: LotDoc;
}

export type StepResult =
  | { status: "duplicate" }
  | { status: "applied"; writes: Writes };

export interface StepContext {
  /** Server time, ISO. */
  now: string;
  /** 0 <= n < 1, for the random order. */
  random: () => number;
}

/**
 * A lot's document id. The first run keeps the plain form; a later run
 * (after the organiser started over) names itself, so its lots never share
 * an id with the run before.
 */
export function lotId(auctionId: string, seq: number, run = 1): string {
  return run > 1 ? `${auctionId}_r${run}_${seq}` : `${auctionId}_${seq}`;
}

export function emptyResults(id: string): ResultsDoc {
  return {
    id,
    sales: [],
    unsold: [],
    trades: [],
    adjustments: {},
    version: 0,
    updated_at: null,
  };
}

/** The teams `uid` may bid for from their own phone. */
export function ownedTeamIds(
  auction: Pick<AuctionDoc, "teams">,
  uid: string | null | undefined,
): string[] {
  if (!uid) return [];
  return auction.teams
    .filter((team) => team.owners.some((owner) => owner.id === uid))
    .map((team) => team.id);
}

export function needsOf(action: AuctionAction, live: LiveDoc | null): Needs {
  const open = live?.lot?.seq ?? null;
  switch (action.type) {
    case "start":
    case "next":
    case "assign":
      return { results: true, pool: true, lot: null };
    case "release":
      return { results: true, pool: false, lot: null };
    case "bid":
      return { results: false, pool: false, lot: open };
    case "sell":
    case "unsold":
    case "close":
      return { results: true, pool: false, lot: open };
    case "undo":
      return { results: true, pool: false, lot: open ?? live?.undo ?? null };
    default:
      return { results: false, pool: false, lot: null };
  }
}

function refuse(code: string): never {
  throw new AuctionRefusal(code);
}

/** A document the step asked for through {@link needsOf}. */
function loadedOf<T>(doc: T | null, what: string): T {
  if (doc === null) throw new Error(`auction step: ${what} was not loaded`);
  return doc;
}

function assertAllowed(
  action: AuctionAction,
  actor: Actor,
  mine: string[],
  rules: AuctionRules,
): void {
  if (actor.organiser) return;
  if (mine.length === 0) refuse("not_allowed");
  if (action.type === "close") return;
  if (action.type !== "bid") refuse("not_allowed");
  if (!rules.owner_bidding) refuse("owner_bidding_off");
  if (!mine.includes(action.team_id)) refuse("not_your_team");
}

function deadlineOf(
  rules: AuctionRules,
  status: AuctionStatus,
  now: string,
): string | null {
  if (!rules.timer_seconds || status !== "live") return null;
  return new Date(Date.parse(now) + rules.timer_seconds * 1_000).toISOString();
}

/** The lot as the screens follow it, rebuilt from its log. */
function liveLotOf(lot: LotDoc, deadline: string | null): LiveLot {
  const standing = lot.bids[lot.bids.length - 1];
  return {
    seq: lot.seq,
    player_id: lot.player_id,
    name: lot.name,
    category_id: lot.category_id,
    base: lot.base,
    reoffer: lot.reoffer,
    bids: lot.bids.length,
    amount: standing?.amount ?? null,
    team_id: standing?.team_id ?? null,
    deadline,
    opened_at: lot.opened_at,
    recent: lot.bids
      .slice(-RECENT_BIDS)
      .map((bid) => ({ team_id: bid.team_id, amount: bid.amount })),
  };
}

function teamIdsOf(auction: AuctionDoc): string[] {
  return auction.teams.map((team) => team.id);
}

function withStatus(
  auction: AuctionDoc,
  live: LiveDoc,
  status: AuctionStatus,
  now: string,
): Writes {
  return {
    auction: { ...auction, status },
    live: {
      ...live,
      status,
      lot: live.lot && {
        ...live.lot,
        deadline: deadlineOf(auction.rules, status, now),
      },
    },
  };
}

function start(loaded: Loaded): Writes {
  const { auction } = loaded;
  if (auction.status !== "setup") refuse("already_started");
  if (auction.teams.length < 2) refuse("need_teams");
  const pool = loadedOf(loaded.pool, "the pool");
  if (pool.players.length === 0) refuse("need_players");
  const results = loadedOf(loaded.results, "the results");
  return {
    auction: { ...auction, status: "live" },
    live: {
      id: auction.id,
      status: "live",
      lot: null,
      last: null,
      undo: null,
      teams: teamTotals(results, teamIdsOf(auction)),
      lots: 0,
      draw_from: null,
      screen: "auto",
      rev: 0,
      results_version: results.version,
      version: 0,
      recent_command_ids: [],
      updated_at: null,
    },
  };
}

function pickAmong(players: PoolPlayer[], random: () => number): PoolPlayer {
  const index = Math.min(
    players.length - 1,
    Math.floor(random() * players.length),
  );
  return players[index]!;
}

/**
 * One player at random from the group the auctioneer chose (`from`), or,
 * with none named, from whichever the rules' order comes to.
 */
function pickNext(
  rules: AuctionRules,
  players: PoolPlayer[],
  sold: Set<string>,
  unsold: Map<string, UnsoldEntry>,
  from: string | null,
  random: () => number,
): PoolPlayer {
  if (from === null && rules.order === "manual") refuse("pick_player");
  const choices = drawChoices(
    rules,
    players,
    (id) => sold.has(id),
    (id) => unsold.has(id),
  );
  const group = nextDraw(rules.order, choices, from);
  if (!group) refuse("no_players_left");
  // Never somebody from another group than the one that was tapped.
  if (from !== null && group.id !== from) refuse("group_empty");
  return pickAmong(group.players, random);
}

function next(
  loaded: Loaded,
  live: LiveDoc,
  action: Extract<AuctionAction, { type: "next" }>,
  actor: Actor,
  ctx: StepContext,
): Writes {
  if (live.status !== "live") refuse("not_live");
  if (live.lot) refuse("lot_open");
  const { rules } = loaded.auction;
  const pool = loadedOf(loaded.pool, "the pool");
  const results = loadedOf(loaded.results, "the results");
  const sold = new Set(results.sales.map((sale) => sale.player_id));
  const unsold = new Map(results.unsold.map((u) => [u.player_id, u]));

  const from = action.from ?? null;
  let player: PoolPlayer;
  if (action.player_id) {
    const named = pool.players.find((p) => p.id === action.player_id);
    if (!named) refuse("unknown_player");
    if (sold.has(named.id)) refuse("already_sold");
    if (unsold.has(named.id) && !rules.reoffer_unsold) refuse("reoffer_off");
    player = named;
  } else {
    player = pickNext(rules, pool.players, sold, unsold, from, ctx.random);
  }

  const was = unsold.get(player.id) ?? null;
  const seq = live.lots + 1;
  const lot: LotDoc = {
    id: lotId(loaded.auction.id, seq, loaded.auction.run),
    auction_id: loaded.auction.id,
    run: loaded.auction.run,
    seq,
    player_id: player.id,
    name: player.name,
    category_id: player.category_id,
    base: basePriceOf(rules, player, was !== null),
    reoffer: was !== null,
    was_unsold: was,
    opened_by: actor.uid,
    opened_at: ctx.now,
    bids: [],
    removed: [],
    outcome: null,
  };
  return {
    lot,
    live: {
      ...live,
      lots: seq,
      undo: null,
      draw_from: from ?? live.draw_from,
      lot: liveLotOf(lot, deadlineOf(rules, live.status, ctx.now)),
    },
  };
}

function bid(
  loaded: Loaded,
  live: LiveDoc,
  command: Extract<AuctionCommand, { type: "bid" }>,
  actor: Actor,
  ctx: StepContext,
): Writes {
  if (live.status !== "live") refuse("not_live");
  if (!live.lot) refuse("no_lot");
  const { rules } = loaded.auction;
  const team = live.teams.find((t) => t.id === command.team_id);
  if (!team) refuse("unknown_team");
  // The clock closes the owners' bidding; the auctioneer may still take a
  // bid called in the room.
  const { deadline } = live.lot;
  if (
    !actor.organiser &&
    deadline &&
    Date.parse(ctx.now) > Date.parse(deadline)
  ) {
    refuse("bidding_closed");
  }
  const refusal = bidRefusal(rules, live.lot, team, command.amount);
  if (refusal) refuse(refusal);

  const stored = loadedOf(loaded.lot, "the lot");
  const lot: LotDoc = {
    ...stored,
    bids: [
      ...stored.bids,
      {
        id: command.id,
        team_id: team.id,
        amount: command.amount,
        by: actor.uid,
        at: ctx.now,
      },
    ],
  };
  return {
    lot,
    live: {
      ...live,
      lot: liveLotOf(lot, deadlineOf(rules, live.status, ctx.now)),
    },
  };
}

function cueOf(
  lot: Pick<LotDoc, "player_id" | "name">,
  seq: number | null,
  sale: Pick<Sale, "team_id" | "price"> | null,
  now: string,
): LiveLast {
  return {
    seq,
    player_id: lot.player_id,
    name: lot.name,
    outcome: sale ? "sold" : "unsold",
    team_id: sale?.team_id ?? null,
    price: sale?.price ?? null,
    at: now,
  };
}

/** Ends the lot: sold to the standing bid (`sold`), or passed. */
function settle(
  loaded: Loaded,
  live: LiveDoc,
  sold: boolean,
  actor: Actor,
  ctx: StepContext,
): Writes {
  const open = live.lot;
  if (!open) refuse("no_lot");
  if (sold && open.team_id === null) refuse("no_bid");
  if (!sold && open.bids > 0) refuse("has_bids");
  // Undo brings bids back as they stood, and the rules may be others by now.
  const buyer = sold && live.teams.find((t) => t.id === open.team_id);
  const refusal =
    buyer &&
    holdRefusal(
      loaded.auction.rules,
      buyer,
      open.category_id,
      open.amount ?? 0,
    );
  if (refusal) refuse(refusal);
  const stored = loadedOf(loaded.lot, "the lot");
  const results = loadedOf(loaded.results, "the results");
  const others = results.unsold.filter((u) => u.player_id !== open.player_id);
  const sale: Sale | null =
    sold && open.team_id !== null && open.amount !== null
      ? {
          player_id: open.player_id,
          name: open.name,
          team_id: open.team_id,
          price: open.amount,
          lot: open.seq,
          kind: "bid",
          category_id: open.category_id,
          at: ctx.now,
        }
      : null;
  const next: ResultsDoc = sale
    ? { ...results, sales: [...results.sales, sale], unsold: others }
    : {
        ...results,
        unsold: [
          ...others,
          {
            player_id: open.player_id,
            name: open.name,
            lot: open.seq,
            rounds: (stored.was_unsold?.rounds ?? 0) + 1,
            at: ctx.now,
          },
        ],
      };
  return {
    results: next,
    lot: {
      ...stored,
      outcome: {
        type: sale ? "sold" : "unsold",
        team_id: sale?.team_id ?? null,
        price: sale?.price ?? null,
        by: actor.uid,
        at: ctx.now,
      },
    },
    live: {
      ...live,
      lot: null,
      last: cueOf(open, open.seq, sale, ctx.now),
      undo: open.seq,
      teams: teamTotals(next, teamIdsOf(loaded.auction)),
    },
  };
}

function close(
  loaded: Loaded,
  live: LiveDoc,
  actor: Actor,
  ctx: StepContext,
): Writes {
  if (live.status !== "live") refuse("not_live");
  if (!live.lot) refuse("no_lot");
  const { deadline } = live.lot;
  const ranOut =
    loaded.auction.rules.auto_close &&
    deadline !== null &&
    Date.parse(ctx.now) >= Date.parse(deadline);
  if (!ranOut) refuse("clock_running");
  return settle(loaded, live, live.lot.team_id !== null, actor, ctx);
}

/** Takes the last bid back, or the player off the block when none stands. */
function undoInLot(
  loaded: Loaded,
  live: LiveDoc,
  actor: Actor,
  ctx: StepContext,
): Writes {
  const stored = loadedOf(loaded.lot, "the lot");
  const taken = stored.bids[stored.bids.length - 1];
  if (!taken) {
    return {
      lot: {
        ...stored,
        outcome: {
          type: "withdrawn",
          team_id: null,
          price: null,
          by: actor.uid,
          at: ctx.now,
        },
      },
      live: { ...live, lot: null, undo: null },
    };
  }
  const lot: LotDoc = {
    ...stored,
    bids: stored.bids.slice(0, -1),
    removed: [...stored.removed, taken],
  };
  return {
    lot,
    live: {
      ...live,
      lot: liveLotOf(
        lot,
        deadlineOf(loaded.auction.rules, live.status, ctx.now),
      ),
    },
  };
}

/** Reopens the lot just sold or passed, with its bids as they stood. */
function undoOutcome(loaded: Loaded, live: LiveDoc, ctx: StepContext): Writes {
  const stored = loadedOf(loaded.lot, "the lot");
  const results = loadedOf(loaded.results, "the results");
  const before = stored.was_unsold ? [stored.was_unsold] : [];
  const next: ResultsDoc = {
    ...results,
    sales: results.sales.filter(
      (sale) =>
        !(sale.player_id === stored.player_id && sale.lot === stored.seq),
    ),
    unsold: [
      ...results.unsold.filter((u) => u.player_id !== stored.player_id),
      ...before,
    ],
  };
  const lot: LotDoc = { ...stored, outcome: null };
  return {
    results: next,
    lot,
    live: {
      ...live,
      lot: liveLotOf(
        lot,
        deadlineOf(loaded.auction.rules, live.status, ctx.now),
      ),
      last: null,
      undo: null,
      teams: teamTotals(next, teamIdsOf(loaded.auction)),
    },
  };
}

function undo(
  loaded: Loaded,
  live: LiveDoc,
  actor: Actor,
  ctx: StepContext,
): Writes {
  if (live.status !== "live" && live.status !== "paused") refuse("not_live");
  if (live.lot) return undoInLot(loaded, live, actor, ctx);
  if (live.undo === null) refuse("nothing_to_undo");
  return undoOutcome(loaded, live, ctx);
}

/** Changes by hand wait for a clear block, in a running or paused auction. */
function assertClearBlock(live: LiveDoc): void {
  if (live.status !== "live" && live.status !== "paused") refuse("not_live");
  if (live.lot) refuse("lot_open");
}

function assign(
  loaded: Loaded,
  live: LiveDoc,
  action: Extract<AuctionAction, { type: "assign" }>,
  ctx: StepContext,
): Writes {
  assertClearBlock(live);
  const pool = loadedOf(loaded.pool, "the pool");
  const results = loadedOf(loaded.results, "the results");
  const player = pool.players.find((p) => p.id === action.player_id);
  if (!player) refuse("unknown_player");
  if (results.sales.some((sale) => sale.player_id === player.id)) {
    refuse("already_sold");
  }
  const team = live.teams.find((t) => t.id === action.team_id);
  if (!team) refuse("unknown_team");
  const { price } = action;
  if (!Number.isInteger(price) || price < 0 || price > MAX_AMOUNT) {
    refuse("bad_amount");
  }
  const refusal = holdRefusal(
    loaded.auction.rules,
    team,
    player.category_id,
    price,
  );
  if (refusal) refuse(refusal);

  const sale: Sale = {
    player_id: player.id,
    name: player.name,
    team_id: team.id,
    price,
    lot: null,
    kind: "direct",
    category_id: player.category_id,
    at: ctx.now,
  };
  const next: ResultsDoc = {
    ...results,
    sales: [...results.sales, sale],
    unsold: results.unsold.filter((u) => u.player_id !== player.id),
  };
  return {
    results: next,
    live: {
      ...live,
      last: cueOf(
        { player_id: player.id, name: player.name },
        null,
        sale,
        ctx.now,
      ),
      undo: null,
      teams: teamTotals(next, teamIdsOf(loaded.auction)),
    },
  };
}

function release(
  loaded: Loaded,
  live: LiveDoc,
  action: Extract<AuctionAction, { type: "release" }>,
): Writes {
  assertClearBlock(live);
  const results = loadedOf(loaded.results, "the results");
  const id = action.player_id;
  const placed =
    results.sales.some((sale) => sale.player_id === id) ||
    results.unsold.some((u) => u.player_id === id);
  if (!placed) refuse("not_placed");
  const next: ResultsDoc = {
    ...results,
    sales: results.sales.filter((sale) => sale.player_id !== id),
    unsold: results.unsold.filter((u) => u.player_id !== id),
  };
  return {
    results: next,
    live: {
      ...live,
      last: live.last?.player_id === id ? null : live.last,
      undo: null,
      teams: teamTotals(next, teamIdsOf(loaded.auction)),
    },
  };
}

function finish(loaded: Loaded, live: LiveDoc, ctx: StepContext): Writes {
  if (live.status !== "live" && live.status !== "paused") refuse("not_live");
  if (live.lot) refuse("lot_open");
  const writes = withStatus(loaded.auction, live, "finished", ctx.now);
  return { ...writes, live: { ...writes.live, undo: null } };
}

function run(
  loaded: Loaded,
  command: AuctionCommand,
  actor: Actor,
  ctx: StepContext,
): Writes {
  if (command.type === "start") return start(loaded);
  const { live, auction } = loaded;
  if (!live) refuse("not_started");
  switch (command.type) {
    case "pause":
      if (live.status !== "live") refuse("not_live");
      return withStatus(auction, live, "paused", ctx.now);
    case "resume":
      if (live.status !== "paused") refuse("not_paused");
      return withStatus(auction, live, "live", ctx.now);
    case "finish":
      return finish(loaded, live, ctx);
    case "reopen":
      if (live.status !== "finished") refuse("not_finished");
      return withStatus(auction, live, "paused", ctx.now);
    case "next":
      return next(loaded, live, command, actor, ctx);
    case "bid":
      return bid(loaded, live, command, actor, ctx);
    case "sell":
    case "unsold":
      if (live.status !== "live" && live.status !== "paused") {
        refuse("not_live");
      }
      return settle(loaded, live, command.type === "sell", actor, ctx);
    case "close":
      return close(loaded, live, actor, ctx);
    case "undo":
      return undo(loaded, live, actor, ctx);
    case "assign":
      return assign(loaded, live, command, ctx);
    case "release":
      return release(loaded, live, command);
    case "screen":
      if (!AUCTION_SCREENS.includes(command.screen)) refuse("bad_screen");
      return { live: { ...live, screen: command.screen } };
  }
}

/**
 * Applies `command` for `actor`. Throws {@link AuctionRefusal} when the
 * rules refuse it; answers `duplicate` for a command already applied.
 */
export function step(
  loaded: Loaded,
  command: AuctionCommand,
  actor: Actor,
  ctx: StepContext,
): StepResult {
  const { auction, live } = loaded;
  assertAllowed(
    command,
    actor,
    ownedTeamIds(auction, actor.uid),
    auction.rules,
  );
  // Before the state check, so a send repeated after its reply was lost
  // still reads as applied.
  if (live?.recent_command_ids.includes(command.id)) {
    return { status: "duplicate" };
  }
  const view = command.type === "screen";
  if (!view && command.rev !== (live?.rev ?? 0)) refuse("stale");

  const writes = run(loaded, command, actor, ctx);
  const stamped: Writes = {
    live: {
      ...writes.live,
      rev: view ? writes.live.rev : (live?.rev ?? 0) + 1,
      version: (live?.version ?? 0) + 1,
      recent_command_ids: [
        ...(live?.recent_command_ids ?? []),
        command.id,
      ].slice(-RECENT_COMMANDS),
      updated_at: ctx.now,
    },
  };
  if (writes.lot) stamped.lot = writes.lot;
  if (writes.results) {
    stamped.results = {
      ...writes.results,
      version: writes.results.version + 1,
      updated_at: ctx.now,
    };
    // The screens hold the two documents together by this.
    stamped.live.results_version = stamped.results.version;
  }
  if (writes.auction) {
    stamped.auction = {
      ...writes.auction,
      version: writes.auction.version + 1,
      updated_at: ctx.now,
    };
  }
  return { status: "applied", writes: stamped };
}

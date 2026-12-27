/**
 * Keeps auctions pointing at the right person when a profile changes id:
 * a player without an account who signs in for the first time takes their
 * profile over under their account's id (`remapUserId`), and a duplicate
 * is merged into the real player (`merge_player`). Both go through
 * `rewriteUserReferences`, which calls this. Whoever deletes their account,
 * or had their name taken off, keeps their id there and loses their name
 * (`forgetAuctionUser`).
 *
 * The pool and the auction keep the ids of their players and owners in
 * `player_ids` / `owner_ids`, so the auctions naming someone are found
 * without reading every auction.
 */

import type { DataSource, Doc } from "~/lib/firebase/datasource";
import { runScoringTransaction } from "~/lib/firebase/scoring/tx";
import { FORMER_PLAYER } from "~/lib/former-player";
import { auctionOf, liveOf, poolOf, resultsOf } from "./parse";
import { auctionRow, poolRow } from "./rows";
import { teamTotals } from "./rules";
import {
  AUCTION_LIVE,
  AUCTION_LOTS,
  AUCTION_POOL,
  AUCTION_REGISTRATIONS,
  AUCTION_RESULTS,
  AUCTIONS,
  type ResultsDoc,
  type TradeSide,
} from "./types";

/** The first of each key: after a merge two entries can name one player. */
function firstOf<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function remapPlayer(
  ds: DataSource,
  id: string,
  oldId: string,
  newId: string,
): Promise<void> {
  const swap = (value: string) => (value === oldId ? newId : value);
  const now = new Date().toISOString();
  await runScoringTransaction({ ds }, async (t) => {
    const auction = auctionOf(await t.getById(AUCTIONS, id));
    const pool = poolOf(await t.getById(AUCTION_POOL, id));
    const results = resultsOf(await t.getById(AUCTION_RESULTS, id));
    const live = liveOf(await t.getById(AUCTION_LIVE, id));
    // The lots' logs with the rest, so Undo still finds the sale it made.
    const lots = await t.query(AUCTION_LOTS, [
      { field: "auction_id", op: "==", value: id },
      { field: "player_id", op: "==", value: oldId },
    ]);
    if (pool) {
      // Of two cards the first stays, in the category their sale was made in.
      const sale = results?.sales.find((s) => swap(s.player_id) === newId);
      const sold = pool.players.find((p) => p.id === sale?.player_id);
      const players = firstOf(
        pool.players.map((p) => {
          const card = { ...p, id: swap(p.id) };
          // Who they turned out to be was not made here, or has their own card.
          if (p.id === oldId) delete card.added_new;
          return sold && card.id === newId
            ? { ...card, category_id: sold.category_id }
            : card;
        }),
        (p) => p.id,
      );
      t.put(
        AUCTION_POOL,
        id,
        poolRow({
          ...pool,
          players,
          version: pool.version + 1,
          updated_at: now,
        }),
      );
    }
    let after: ResultsDoc | null = null;
    if (results) {
      const sales = firstOf(
        results.sales.map((s) => ({ ...s, player_id: swap(s.player_id) })),
        (s) => s.player_id,
      );
      const sold = new Set(sales.map((s) => s.player_id));
      const side = (s: TradeSide): TradeSide => ({
        ...s,
        player_ids: s.player_ids.map(swap),
      });
      after = {
        ...results,
        sales,
        unsold: firstOf(
          results.unsold.map((u) => ({ ...u, player_id: swap(u.player_id) })),
          (u) => u.player_id,
        ).filter((u) => !sold.has(u.player_id)),
        trades: results.trades.map((trade) => ({
          ...trade,
          a: side(trade.a),
          b: side(trade.b),
        })),
        version: results.version + 1,
        updated_at: now,
      };
      t.put(AUCTION_RESULTS, id, after);
    }
    if (live) {
      // Two profiles that were one player leave one sale: the teams are
      // counted again from what is left.
      const teamIds = (auction?.teams ?? live.teams).map((team) => team.id);
      t.put(AUCTION_LIVE, id, {
        ...live,
        lot: live.lot && { ...live.lot, player_id: swap(live.lot.player_id) },
        last: live.last && {
          ...live.last,
          player_id: swap(live.last.player_id),
        },
        teams: after ? teamTotals(after, teamIds) : live.teams,
        results_version: after?.version ?? live.results_version,
        version: live.version + 1,
        updated_at: now,
      });
    }
    for (const lot of lots) {
      const was = lot.was_unsold as Doc | null | undefined;
      t.patch(AUCTION_LOTS, lot.id, {
        player_id: newId,
        ...(was ? { was_unsold: { ...was, player_id: newId } } : {}),
      });
    }
  });
}

async function remapOwner(
  ds: DataSource,
  id: string,
  oldId: string,
  newId: string,
): Promise<void> {
  const now = new Date().toISOString();
  await runScoringTransaction({ ds }, async (t) => {
    const auction = auctionOf(await t.getById(AUCTIONS, id));
    if (!auction) return;
    const teams = auction.teams.map((team) => ({
      ...team,
      owners: firstOf(
        team.owners.map((o) => (o.id === oldId ? { ...o, id: newId } : o)),
        (o) => o.id,
      ),
    }));
    t.put(
      AUCTIONS,
      id,
      auctionRow({
        ...auction,
        teams,
        version: auction.version + 1,
        updated_at: now,
      }),
    );
  });
}

/** Points every auction naming `oldId` (as a player or an owner) at `newId`. */
export async function remapAuctionUser(
  ds: DataSource,
  oldId: string,
  newId: string,
): Promise<void> {
  if (oldId === newId) return;
  const pools = await ds.query(AUCTION_POOL, [
    { field: "player_ids", op: "array-contains", value: oldId },
  ]);
  for (const pool of pools) await remapPlayer(ds, pool.id, oldId, newId);
  const owned = await ds.query(AUCTIONS, [
    { field: "owner_ids", op: "array-contains", value: oldId },
  ]);
  for (const auction of owned) await remapOwner(ds, auction.id, oldId, newId);
  // A registration approved as this player names them too.
  const registrations = await ds.query(AUCTION_REGISTRATIONS, [
    { field: "player_id", op: "==", value: oldId },
  ]);
  for (const row of registrations) {
    await ds.update(AUCTION_REGISTRATIONS, row.id, { player_id: newId });
  }
}

/**
 * Who bought them and for how much stays: only what says who they were goes.
 * Whoever deleted their account and has not come up yet leaves the pool, as
 * nobody could play them.
 */
async function forgetPlayer(
  ds: DataSource,
  id: string,
  uid: string,
  name: string,
): Promise<void> {
  const gone = name === FORMER_PLAYER;
  const now = new Date().toISOString();
  const renamed = <T extends { player_id: string; name: string }>(it: T): T =>
    it.player_id === uid ? { ...it, name } : it;
  await runScoringTransaction({ ds }, async (t) => {
    const pool = poolOf(await t.getById(AUCTION_POOL, id));
    const player = pool?.players.find((p) => p.id === uid);
    // All of it is one write: the pool says whether it was made.
    if (!pool || !player || (gone && player.name === name && !player.avatar_url)) return;
    const results = resultsOf(await t.getById(AUCTION_RESULTS, id));
    const live = liveOf(await t.getById(AUCTION_LIVE, id));
    const lots = await t.query(AUCTION_LOTS, [
      { field: "auction_id", op: "==", value: id },
      { field: "player_id", op: "==", value: uid },
    ]);
    const came = [
      live?.lot,
      live?.last,
      ...(results?.sales ?? []),
      ...(results?.unsold ?? []),
    ].some((it) => it?.player_id === uid);
    const nobody = {
      name,
      username: null,
      ...(gone
        ? { avatar_url: null, role: null, batting_hand: null, bowling_style: null }
        : {}),
    };
    t.put(
      AUCTION_POOL,
      id,
      poolRow({
        ...pool,
        players: came || !gone
          ? pool.players.map((p) => (p.id === uid ? { ...p, ...nobody } : p))
          : pool.players.filter((p) => p.id !== uid),
        version: pool.version + 1,
        updated_at: now,
      }),
    );
    const after = results && {
      ...results,
      sales: results.sales.map(renamed),
      unsold: results.unsold.map(renamed),
      version: results.version + 1,
      updated_at: now,
    };
    if (after) t.put(AUCTION_RESULTS, id, after);
    if (live) {
      t.put(AUCTION_LIVE, id, {
        ...live,
        lot: live.lot && renamed(live.lot),
        last: live.last && renamed(live.last),
        results_version: after?.version ?? live.results_version,
        version: live.version + 1,
        updated_at: now,
      });
    }
    for (const lot of lots) {
      const was = lot.was_unsold as Doc | null | undefined;
      t.patch(AUCTION_LOTS, lot.id, {
        name,
        ...(was ? { was_unsold: { ...was, name } } : {}),
      });
    }
  });
}

/**
 * No auction names them. Their account is deleted, and nobody bids as them;
 * or only their name was taken off, and `name` stands there instead.
 */
export async function forgetAuctionUser(
  ds: DataSource,
  uid: string,
  name = FORMER_PLAYER,
): Promise<void> {
  const owned = await ds.query(AUCTIONS, [
    { field: "owner_ids", op: "array-contains", value: uid },
  ]);
  for (const { id } of owned) {
    await runScoringTransaction({ ds }, async (t) => {
      const auction = auctionOf(await t.getById(AUCTIONS, id));
      if (!auction) return;
      const teams = auction.teams.map((team) => ({
        ...team,
        owners:
          name === FORMER_PLAYER
            ? team.owners.filter((o) => o.id !== uid)
            : team.owners.map((o) => (o.id === uid ? { ...o, name } : o)),
      }));
      t.put(
        AUCTIONS,
        id,
        auctionRow({
          ...auction,
          teams,
          version: auction.version + 1,
          updated_at: new Date().toISOString(),
        }),
      );
    });
  }
  const pools = await ds.query(AUCTION_POOL, [
    { field: "player_ids", op: "array-contains", value: uid },
  ]);
  for (const pool of pools) await forgetPlayer(ds, pool.id, uid, name);
}

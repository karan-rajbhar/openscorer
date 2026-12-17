/**
 * The auction and its pool as stored. Both carry the ids of the people
 * they name in a list of their own (`owner_ids`, `player_ids`), so a
 * profile that changes id (claimed or merged, `./remap`) finds its
 * auctions with one query instead of reading every auction.
 */

import type { Doc } from "~/lib/firebase/datasource";
import type { AuctionDoc, PoolDoc } from "./types";

export function auctionRow(auction: AuctionDoc): Doc {
  return {
    ...auction,
    owner_ids: [
      ...new Set(auction.teams.flatMap((t) => t.owners.map((o) => o.id))),
    ],
  };
}

export function poolRow(pool: PoolDoc): Doc {
  return { ...pool, player_ids: pool.players.map((p) => p.id) };
}

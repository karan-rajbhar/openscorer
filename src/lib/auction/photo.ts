/**
 * An auction keeps its own copy of each player's card (`auction_pool`), the
 * photo's link with it. A changed photo's old file is deleted, so the copy
 * has to follow or the auction shows initials.
 */

import type { DataSource } from "~/lib/firebase/datasource";
import { runScoringTransaction } from "~/lib/firebase/scoring/tx";
import { poolOf } from "./parse";
import { poolRow } from "./rows";
import { AUCTION_POOL } from "./types";

/** Puts the player's photo, as their profile has it, on their auction cards. */
export async function refreshAuctionPhoto(
  ds: DataSource,
  userId: string,
): Promise<void> {
  const pools = await ds.query(AUCTION_POOL, [
    { field: "player_ids", op: "array-contains", value: userId },
  ]);
  for (const { id } of pools) {
    await runScoringTransaction({ ds }, async (t) => {
      // The photo is read in here too: of two changes at once, the later
      // one's link is the one that ends up on the card.
      const [pool, user] = await Promise.all([
        t.getById(AUCTION_POOL, id).then(poolOf),
        t.getById("users", userId),
      ]);
      if (!pool || !user) return;
      const url = typeof user.avatar_url === "string" ? user.avatar_url : null;
      if (!pool.players.some((p) => p.id === userId && p.avatar_url !== url)) {
        return;
      }
      t.put(
        AUCTION_POOL,
        id,
        poolRow({
          ...pool,
          players: pool.players.map((p) =>
            p.id === userId ? { ...p, avatar_url: url } : p,
          ),
          version: pool.version + 1,
          updated_at: new Date().toISOString(),
        }),
      );
    });
  }
}

/**
 * An auction keeps its own copy of each player's card (`auction_pool`) and
 * of its teams (`auctions`), the photo's link with it. A player's old file
 * is deleted, and a team's photo is often added once the auction is set up:
 * the copies have to follow, or the auction shows initials.
 */

import type { DataSource } from "~/lib/firebase/datasource";
import { runScoringTransaction } from "~/lib/firebase/scoring/tx";
import { auctionOf, poolOf } from "./parse";
import { auctionRow, poolRow } from "./rows";
import { AUCTION_POOL, AUCTIONS } from "./types";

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

/** Puts the team's photo, as the team has it, in the auctions it is in. */
export async function refreshAuctionTeamPhoto(
  ds: DataSource,
  teamId: string,
): Promise<void> {
  const registrations = await ds.query("tournament_registrations", [
    { field: "team_id", op: "==", value: teamId },
  ]);
  // An auction has its tournament's id.
  const ids = new Set(registrations.map((r) => String(r.tournament_id)));
  for (const id of ids) {
    await runScoringTransaction({ ds }, async (t) => {
      const [auction, team] = await Promise.all([
        t.getById(AUCTIONS, id).then(auctionOf),
        t.getById("teams", teamId),
      ]);
      if (!auction || !team) return;
      const url = typeof team.logo_url === "string" ? team.logo_url : null;
      if (!auction.teams.some((x) => x.id === teamId && x.logo_url !== url)) {
        return;
      }
      t.put(
        AUCTIONS,
        id,
        auctionRow({
          ...auction,
          teams: auction.teams.map((x) =>
            x.id === teamId ? { ...x, logo_url: url } : x,
          ),
          version: auction.version + 1,
          updated_at: new Date().toISOString(),
        }),
      );
    });
  }
}

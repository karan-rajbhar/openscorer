import "server-only";
import { cache } from "react";
import { auctionOf, liveOf, poolOf, resultsOf } from "~/lib/auction/parse";
import {
  AUCTION_LIVE,
  AUCTION_POOL,
  AUCTION_RESULTS,
  AUCTIONS,
  type AuctionData,
} from "~/lib/auction/types";
import { serverDataSource } from "~/lib/firebase/server-ds";

/**
 * The auction's four public documents as they stand (4 reads), for the
 * first paint of a page that then follows them itself (`useAuction`).
 * Read once per request.
 */
export const loadAuctionData = cache(
  async (id: string): Promise<AuctionData> => {
    const ds = serverDataSource();
    const [auction, pool, results, live] = await Promise.all([
      ds.getById(AUCTIONS, id),
      ds.getById(AUCTION_POOL, id),
      ds.getById(AUCTION_RESULTS, id),
      ds.getById(AUCTION_LIVE, id),
    ]);
    return {
      auction: auctionOf(auction),
      pool: poolOf(pool),
      results: resultsOf(results),
      live: liveOf(live),
    };
  },
);

/** The auction's own document alone (1 read): its rules, teams and status. */
export const loadAuctionDoc = cache(async (id: string) =>
  auctionOf(await serverDataSource().getById(AUCTIONS, id)),
);

/**
 * The auction for a page's first paint, with the server's clock when it
 * was read: the screens count a lot's clock by it, not by the phone's.
 */
export async function loadAuctionPage(
  id: string,
): Promise<{ data: AuctionData; serverNow: number }> {
  const data = await loadAuctionData(id);
  return { data, serverNow: Date.now() };
}

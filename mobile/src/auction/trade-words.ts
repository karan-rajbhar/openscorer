import { auctionMessage } from "~/lib/auction/errors";
import { buildAuctionReport } from "~/lib/auction/report";
import type { LiveAuction } from "./use-live-auction";
import { amountOf } from "./words";

/** A trade between two teams, in words and sums. No phone code: tested in `src/lib/app-auction`. */

export { dealKey, dealOf, type Deal, type Trading } from "~/lib/auction/deal";

/** Why no trade can be recorded just now; null when one can. Unlike the other changes by hand it is open after the end too. */
export function tradeWaits({ live, line, sum }: Pick<LiveAuction, "live" | "line" | "sum">): string | null {
  if (line === "none") return "No connection just now";
  if (!live) return auctionMessage("not_started");
  if (live.lot) return auctionMessage("lot_open");
  return sum.sold === 0 ? "Nobody is in a team yet" : null;
}

/** What has been recorded, the latest first. */
export function tradesSoFar(now: Pick<LiveAuction, "auction" | "pool" | "results" | "live">): { id: string; title: string; note: string }[] {
  const trades = buildAuctionReport(now)?.trades ?? [];
  return trades.filter((t) => t.lines.length > 0).map(({ id, lines, note }) => {
    const said = lines.map((l) => (l.kind === "player" ? `${l.name} to ${l.to}` : `${l.from} paid ${amountOf(l.amount, now.auction.rules)}`));
    const { from, to } = lines[0]!;
    return { id, title: [from, to].sort().join(" and "), note: [...said, note].filter(Boolean).join(" · ") };
  }).reverse();
}

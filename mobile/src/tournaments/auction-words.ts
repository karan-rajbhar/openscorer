import { formatAmount, type AmountStyle } from "~/lib/auction/format";
import type { AuctionSummary, SquadPlayer } from "~/lib/auction/summary";
import type { AuctionStatus, AuctionTeam, LiveLast } from "~/lib/auction/types";

/** The player auction in words. No phone code: tested in `src/lib/app-tournaments`. */

/** "12 taken · 30 to come · 2 unsold". Taken, not sold: some were given to a team without a bid. */
export function countsOf({ sold, waiting, unsold }: Pick<AuctionSummary, "sold" | "waiting" | "unsold">, status: AuctionStatus): string {
  return [
    sold || status !== "setup" ? `${sold} taken` : null,
    waiting.length ? `${waiting.length} ${status === "finished" ? "not called" : "to come"}` : null,
    unsold.length ? `${unsold.length} unsold` : null,
  ].filter(Boolean).join(" · ") || "No players yet";
}

/** Between two players: what became of the last one. */
export function lastSaid(last: LiveLast, teams: Pick<AuctionTeam, "id" | "name">[], rules: AmountStyle): string {
  if (last.outcome === "unsold") return `${last.name} went unsold`;
  const team = teams.find((t) => t.id === last.team_id)?.name ?? "a team";
  // A line never ends within "1,200 pts".
  return last.price ? `${last.name} went to ${team} for ${formatAmount(last.price, rules).replace(/ /g, "\u00a0")}` : `${last.name} went to ${team}`;
}

/** What a team paid; one it was given has no price. */
export const priceOf = ({ price }: Pick<SquadPlayer, "price">, rules: AmountStyle): string => (price > 0 ? formatAmount(price, rules) : "Placed");

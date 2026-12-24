import { auctionMessage } from "~/lib/auction/errors";
import { holdRefusal, isAmount } from "~/lib/auction/rules";
import type { SquadSync } from "~/lib/auction/store";
import type { AuctionRules, LiveDoc, PoolPlayer, Sale } from "~/lib/auction/types";
import type { LiveAuction } from "./use-live-auction";
import { amountOf } from "./words";

/** What the ⋯ of the auctioneer's page asks and says. No phone code: tested in `src/lib/app-auction`. */

/** Why the squads cannot be changed by hand just now, nor the auction be finished; null when they can. */
export function waitsFor({ status, live, line }: Pick<LiveAuction, "status" | "live" | "line">): string | null {
  if (line === "none") return "No connection just now";
  if (status !== "live" && status !== "paused") return auctionMessage("not_live");
  return live?.lot ? "Finish with this player first" : null;
}

/** Why a team cannot have this player at that price, by the count the server goes by; null when it can. */
export function placeRefusal({ auction, live }: Pick<LiveAuction, "auction" | "live">, teamId: string, player: Pick<PoolPlayer, "category_id">, price: number | null): string | null {
  const team = live?.teams.find((t) => t.id === teamId);
  if (!team) return "unknown_team";
  if (price !== 0 && !isAmount(price)) return "bad_amount";
  return holdRefusal(auction.rules, team, player.category_id, price);
}

/** A change by hand ends Undo: said before it is made. `putBack`: whom it would take out of a team. */
export function undoEnds(live: LiveDoc | null, putBack?: string): string | null {
  if (!live?.last || live.undo === null) return null;
  // Who was sold last comes back better by Undo.
  return live.last.player_id === putBack ? "Undo brings them up again with all their bids. This does not." : `After this, Undo no longer brings ${live.last.name} back.`;
}

export const putBackSaid = ({ price }: Pick<Sale, "price">, team: string, rules: AuctionRules): string =>
  `They leave ${team}${price > 0 ? `, which gets ${amountOf(price, rules)} back,` : ""} and can come up again.`;

/** `short`: the teams with too few players (`shortSquads`). */
export const finishSaid = (toCome: number, short: string | null): string =>
  [toCome > 0 && `${toCome} ${toCome === 1 ? "player has" : "players have"} not come up.`, short, "You can open it again later."].filter(Boolean).join(" ");

/** How many names were sent in no phone may read. */
export const removeSaid = (players: number): string =>
  `Its rules${players > 0 ? `, the list of ${players} ${players === 1 ? "player" : "players"}` : ""} and any names sent in go with it. The teams and the players' own pages stay.`;

/** After the squads went into the teams: what was done (null: nothing was theirs to do), and whom it left out. */
export function copiedSaid({ added, removed, missing, skipped, covered }: SquadSync): { done: string | null; left: string[] } {
  const names = skipped.map((t) => t.name).join(", ");
  return {
    done: covered === 0 ? null : added + removed === 0 ? "The squads are as the auction left them" : `${added} added to squads${removed ? `, ${removed} moved out` : ""}`,
    left: [
      names && `Not yours to change: ${names}. Whoever runs ${skipped.length === 1 ? "that team" : "one of them"} can do it from the auction's page.`,
      missing.length > 0 && `Their profile is gone: ${missing.join(", ")}.`,
    ].filter((l): l is string => Boolean(l)),
  };
}

import { setupSteps } from "~/lib/auction/summary";
import type { AuctionDoc, PoolDoc } from "~/lib/auction/types";
import type { Part } from "../links";

/** The parts of an auction's set-up in words. No phone code: tested in `src/lib/app-auction`. */

export const PART_TITLE: Record<Part, string> = { rules: "Rules", teams: "Teams and owners", players: "Players", categories: "Categories", registration: "Names sent in" };

/** What there is of a part by now, under its name. */
export function partNote(part: Part, auction: Pick<AuctionDoc, "rules" | "teams" | "registration_open">, pool: Pick<PoolDoc, "players"> | null): string {
  const { categories } = auction.rules;
  switch (part) {
    case "categories": return categories.length ? categories.map((c) => c.name).join(", ") : "None. Give captains or juniors a price of their own";
    case "registration": return auction.registration_open ? "Open: players send in their names by a link" : "Let players send in their names by a link";
    default: return setupSteps(auction, pool).items.find((s) => s.key === part)!.detail;
  }
}

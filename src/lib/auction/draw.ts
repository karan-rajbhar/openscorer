/**
 * Whom "Bring up the next player" can bring up. The engine draws from the
 * first group and the auctioneer's screen names it, so what is announced
 * and what comes up are the same thing.
 */

import type { AuctionRules, PoolPlayer } from "./types";

export interface DrawGroup {
  /**
   * `category`: one of the rules' categories; `uncategorised`: players in
   * none of them; `everyone`: all still to come; `unsold`: players who
   * found no buyer, coming back.
   */
  kind: "category" | "uncategorised" | "everyone" | "unsold";
  /** The category's id, or the kind. */
  id: string;
  /** The category's name; null for the other kinds. */
  name: string | null;
  players: PoolPlayer[];
}

/**
 * The groups players come up from, first to last, without the empty ones;
 * none when the auctioneer names each player, or nobody is left. Inside a
 * group the draw is at random.
 */
export function drawGroups(
  rules: Pick<AuctionRules, "order" | "categories" | "reoffer_unsold">,
  players: readonly PoolPlayer[],
  isSold: (id: string) => boolean,
  isUnsold: (id: string) => boolean,
): DrawGroup[] {
  if (rules.order === "manual") return [];
  const fresh = players.filter((p) => !isSold(p.id) && !isUnsold(p.id));
  const groups: DrawGroup[] = [];
  if (rules.order === "category") {
    for (const { id, name } of rules.categories) {
      groups.push({
        kind: "category",
        id,
        name,
        players: fresh.filter((p) => p.category_id === id),
      });
    }
    const known = new Set(rules.categories.map((c) => c.id));
    groups.push({
      kind: "uncategorised",
      id: "uncategorised",
      name: null,
      players: fresh.filter((p) => !known.has(p.category_id ?? "")),
    });
  } else {
    groups.push({
      kind: "everyone",
      id: "everyone",
      name: null,
      players: fresh,
    });
  }
  if (rules.reoffer_unsold) {
    groups.push({
      kind: "unsold",
      id: "unsold",
      name: null,
      players: players.filter((p) => isUnsold(p.id) && !isSold(p.id)),
    });
  }
  return groups.filter((g) => g.players.length > 0);
}

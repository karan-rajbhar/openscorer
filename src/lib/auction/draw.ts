/**
 * Whom the auctioneer can bring up next, and from which group. The screen
 * offers these groups and the engine draws from the one tapped, so what is
 * chosen and what comes up are the same thing.
 */

import type { AuctionOrder, AuctionRules, PoolPlayer } from "./types";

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
 * The groups a player can come up from, without the empty ones: the
 * categories in the rules' order, players in none, everyone at once where
 * that is not one of those already, and unsold players where they may come
 * back. None when nobody is left.
 */
export function drawChoices(
  rules: Pick<AuctionRules, "categories" | "reoffer_unsold">,
  players: readonly PoolPlayer[],
  isSold: (id: string) => boolean,
  isUnsold: (id: string) => boolean,
): DrawGroup[] {
  const fresh = players.filter((p) => !isSold(p.id) && !isUnsold(p.id));
  const known = new Set(rules.categories.map((c) => c.id));
  const kindOf = (
    kind: Exclude<DrawGroup["kind"], "category">,
    of: PoolPlayer[],
  ): DrawGroup => ({ kind, id: kind, name: null, players: of });

  const named = rules.categories
    .map(
      ({ id, name }): DrawGroup => ({
        kind: "category",
        id,
        name,
        players: fresh.filter((p) => p.category_id === id),
      }),
    )
    .filter((g) => g.players.length > 0);
  const others = fresh.filter((p) => !known.has(p.category_id ?? ""));
  // Nobody left in a category: those in none are simply everyone.
  const apart =
    named.length > 0 ? [...named, kindOf("uncategorised", others)] : [];
  const groups = apart.filter((g) => g.players.length > 0);
  if (groups.length !== 1) groups.push(kindOf("everyone", fresh));
  if (rules.reoffer_unsold) {
    groups.push(
      kindOf(
        "unsold",
        players.filter((p) => isUnsold(p.id) && !isSold(p.id)),
      ),
    );
  }
  return groups.filter((g) => g.players.length > 0);
}

/**
 * The group the next player comes from: the one asked for (`from`) while
 * it has players, otherwise the first by the rules' order. Category by
 * category that is the first category left; else everyone at once.
 */
export function nextDraw(
  order: AuctionOrder,
  choices: readonly DrawGroup[],
  from?: string | null,
): DrawGroup | null {
  return (
    choices.find((g) => g.id === from) ??
    (order === "category"
      ? undefined
      : choices.find((g) => g.kind === "everyone")) ??
    choices[0] ??
    null
  );
}

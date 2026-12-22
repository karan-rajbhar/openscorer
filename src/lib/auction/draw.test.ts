import { describe, expect, it } from "vitest";
import { drawGroups } from "./draw";
import type { AuctionRules, PoolPlayer } from "./types";

const card = (id: string, category_id: string | null = null) =>
  ({ id, name: id, category_id }) as PoolPlayer;
const category = (id: string, name: string) => ({
  id,
  name,
  base_price: 100,
  max_per_team: null,
});
const RULES: Pick<AuctionRules, "order" | "categories" | "reoffer_unsold"> = {
  order: "category",
  categories: [category("bat", "Batters"), category("bowl", "Bowlers")],
  reoffer_unsold: true,
};
const POOL = [
  card("a"),
  card("b", "bowl"),
  card("c", "bowl"),
  card("d", "bat"),
  // Its category was taken out of the rules.
  card("e", "gone"),
  card("f", "bat"),
];

const order = (
  rules: Partial<typeof RULES>,
  sold: string[] = [],
  unsold: string[] = [],
) =>
  drawGroups(
    { ...RULES, ...rules },
    POOL,
    (id) => sold.includes(id),
    (id) => unsold.includes(id),
  ).map((g) => [g.name ?? g.kind, g.players.map((p) => p.id).join("")]);

describe("who can come up next", () => {
  it("is one category after the other, then those in none, then the unsold", () => {
    expect(order({}, [], [])).toEqual([
      ["Batters", "df"],
      ["Bowlers", "bc"],
      ["uncategorised", "ae"],
    ]);
    expect(order({}, ["d", "f"], ["b"])).toEqual([
      ["Bowlers", "c"],
      ["uncategorised", "ae"],
      ["unsold", "b"],
    ]);
  });

  it("is everyone at once in a random order", () => {
    expect(order({ order: "random" }, ["a"], ["b"])).toEqual([
      ["everyone", "cdef"],
      ["unsold", "b"],
    ]);
  });

  it("is nobody when unsold players stay out, or the auctioneer picks", () => {
    const all = POOL.map((p) => p.id);
    expect(order({ reoffer_unsold: false }, [], all)).toEqual([]);
    expect(order({ order: "manual" })).toEqual([]);
  });
});

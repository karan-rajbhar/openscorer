import { describe, expect, it } from "vitest";
import { drawChoices, nextDraw } from "./draw";
import type { AuctionRules, PoolPlayer } from "./types";

const card = (id: string, category_id: string | null = null) =>
  ({ id, name: id, category_id }) as PoolPlayer;
const category = (id: string, name: string) => ({
  id,
  name,
  base_price: 100,
  max_per_team: null,
});
const RULES: Pick<AuctionRules, "categories" | "reoffer_unsold"> = {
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

const choices = (
  sold: string[] = [],
  unsold: string[] = [],
  rules: Partial<typeof RULES> = {},
) =>
  drawChoices(
    { ...RULES, ...rules },
    POOL,
    (id) => sold.includes(id),
    (id) => unsold.includes(id),
  );
const read = (groups: ReturnType<typeof choices>) =>
  groups.map((g) => [g.name ?? g.kind, g.players.map((p) => p.id).join("")]);

describe("where the next player can come from", () => {
  it("is each category with players, those in none, everyone, the unsold", () => {
    expect(read(choices())).toEqual([
      ["Batters", "df"],
      ["Bowlers", "bc"],
      ["uncategorised", "ae"],
      ["everyone", "abcdef"],
    ]);
    expect(read(choices(["d", "f"], ["b"]))).toEqual([
      ["Bowlers", "c"],
      ["uncategorised", "ae"],
      ["everyone", "ace"],
      ["unsold", "b"],
    ]);
  });

  it("never offers the same players twice", () => {
    // One category left and nobody else: that is everyone.
    expect(read(choices(["a", "e", "d", "f"]))).toEqual([["Bowlers", "bc"]]);
    // Nobody in a category any more: "no category" is everyone.
    expect(read(choices(["b", "c", "d", "f"]))).toEqual([["everyone", "ae"]]);
    expect(read(choices([], [], { categories: [] }))).toEqual([
      ["everyone", "abcdef"],
    ]);
  });

  it("is nowhere once everybody is out and unsold players stay out", () => {
    const all = POOL.map((p) => p.id);
    expect(choices([], all, { reoffer_unsold: false })).toEqual([]);
    expect(nextDraw("category", [])).toBeNull();
  });
});

describe("the group the next player comes from", () => {
  it("is the one chosen, for as long as it has players", () => {
    expect(nextDraw("category", choices(), "bowl")?.id).toBe("bowl");
    expect(nextDraw("random", choices(["b"]), "bowl")?.id).toBe("bowl");
    expect(nextDraw("category", choices(["b", "c"]), "bowl")?.id).toBe("bat");
    expect(nextDraw("random", choices(["b", "c"]), "bowl")?.id).toBe(
      "everyone",
    );
  });

  it("goes by the rules' order until one is chosen", () => {
    expect(nextDraw("category", choices())?.id).toBe("bat");
    expect(nextDraw("random", choices())?.id).toBe("everyone");
    expect(nextDraw("manual", choices(), null)?.id).toBe("everyone");
    expect(nextDraw("random", choices(["a", "e", "d", "f"]))?.id).toBe("bowl");
  });
});

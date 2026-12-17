// @vitest-environment node
import { describe, expect, it } from "vitest";
import { standingOf, teamTotals } from "~/lib/auction/rules";
import { summarise } from "~/lib/auction/summary";
import { DEMO_STATES, demoAuction, demoStateOf, demoUnitOf } from "./demo-data";

const NOW = Date.parse("2026-12-16T10:00:00.000Z");

describe("the auction screen's demo", () => {
  it("reads ?state= and ?unit=, falling back to the bidding in money", () => {
    for (const state of DEMO_STATES) expect(demoStateOf(state)).toBe(state);
    expect(demoStateOf(undefined)).toBe("bidding");
    expect(demoStateOf("auction")).toBe("bidding");
    expect(demoUnitOf("points")).toBe("points");
    expect(demoUnitOf(undefined)).toBe("money");
    expect(demoAuction("purses", NOW, "points").auction!.rules.unit).toBe(
      "points",
    );
  });

  it("names every player once", () => {
    const { pool } = demoAuction("bidding", NOW);
    const names = pool!.players.map((p) => p.name);
    expect(names).toHaveLength(160);
    expect(new Set(names).size).toBe(160);
    expect(new Set(pool!.players.map((p) => p.id)).size).toBe(160);
  });

  it.each(DEMO_STATES.filter((state) => state !== "waiting"))(
    "keeps the %s state inside the auction's own rules",
    (state) => {
      const { auction, pool, results, live } = demoAuction(state, NOW);
      const { rules, teams } = auction!;
      const ids = teams.map((team) => team.id);
      // Nobody is sold twice, and nobody sold is also unsold or on the block.
      const sold = results!.sales.map((sale) => sale.player_id);
      expect(new Set(sold).size).toBe(sold.length);
      const elsewhere = [
        ...results!.unsold.map((entry) => entry.player_id),
        ...(live!.lot ? [live!.lot.player_id] : []),
      ];
      expect(elsewhere.filter((id) => sold.includes(id))).toEqual([]);
      // Purses are the sales', and no team is over its purse or its squad.
      expect(live!.teams).toEqual(teamTotals(results!, ids));
      for (const team of live!.teams) {
        const standing = standingOf(rules, team);
        expect(standing.left).toBeGreaterThanOrEqual(0);
        expect(standing.count).toBeLessThanOrEqual(rules.max_squad);
        for (const held of Object.values(team.cats)) {
          expect(held).toBeLessThanOrEqual(2);
        }
      }
      const summary = summarise(auction!, pool, results, live);
      expect(
        summary.sold +
          summary.waiting.length +
          summary.unsold.length +
          (summary.on_block ? 1 : 0),
      ).toBe(160);
    },
  );

  it("times the clock and a fresh outcome from the server's now", () => {
    expect(demoAuction("bidding", NOW).live!.lot!.deadline).toBe(
      new Date(NOW + 24_000).toISOString(),
    );
    expect(demoAuction("paused", NOW).live!.lot!.deadline).toBeNull();
    expect(demoAuction("sold", NOW).live!.last!.at).toBe(
      new Date(NOW).toISOString(),
    );
    // Between lots the last sale is minutes old.
    expect(
      NOW - Date.parse(demoAuction("purses", NOW).live!.last!.at),
    ).toBeGreaterThan(60_000);
  });

  it("has no live state before the auction starts", () => {
    const waiting = demoAuction("waiting", NOW);
    expect(waiting.auction!.status).toBe("setup");
    expect(waiting.live).toBeNull();
  });

  it("ends with ten full squads", () => {
    const { auction, pool, results, live } = demoAuction("squads", NOW);
    expect(live!.status).toBe("finished");
    const summary = summarise(auction!, pool, results, live);
    expect(summary.teams.map((t) => t.players.length)).toEqual(
      Array.from({ length: 10 }, () => 15),
    );
  });
});

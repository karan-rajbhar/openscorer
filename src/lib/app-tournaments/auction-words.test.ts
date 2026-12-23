import { describe, expect, it } from "vitest";
import { countsOf, lastSaid, priceOf } from "../../../mobile/src/tournaments/auction-words";
import type { AuctionSummary } from "~/lib/auction/summary";

const points = { unit: "points", currency: "" } as const;
const counts = (sold: number, waiting: number, unsold: number) => ({ sold, waiting: Array(waiting).fill({}), unsold: Array(unsold).fill({}) }) as unknown as AuctionSummary;

describe("the player auction in words", () => {
  it("counts who is taken, to come and unsold", () => {
    expect(countsOf(counts(12, 30, 2), "live")).toBe("12 taken · 30 to come · 2 unsold");
    expect(countsOf(counts(0, 30, 0), "live")).toBe("0 taken · 30 to come");
    expect(countsOf(counts(0, 42, 0), "setup")).toBe("42 to come");
    expect(countsOf(counts(40, 3, 0), "finished")).toBe("40 taken · 3 not called");
    expect(countsOf(counts(0, 0, 0), "setup")).toBe("No players yet");
  });

  it("says what became of the last player", () => {
    const last = { seq: 1, player_id: "p", name: "Asha Rao", outcome: "sold" as const, team_id: "a", price: 1200, at: "" };
    const teams = [{ id: "a", name: "Lions" }];
    expect(lastSaid(last, teams, points)).toBe("Asha Rao went to Lions for 1,200\u00a0pts");
    expect(lastSaid({ ...last, price: 0 }, teams, points)).toBe("Asha Rao went to Lions");
    expect(lastSaid({ ...last, team_id: "gone" }, teams, points)).toBe("Asha Rao went to a team for 1,200\u00a0pts");
    expect(lastSaid({ ...last, outcome: "unsold", team_id: null, price: null }, teams, points)).toBe("Asha Rao went unsold");
    expect([priceOf({ price: 1200 }, points), priceOf({ price: 0 }, points)]).toEqual(["1,200 pts", "Placed"]);
  });
});

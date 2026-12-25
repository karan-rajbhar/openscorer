import { describe, expect, it } from "vitest";
import { auctionData, lot, player, sale, team, type FixtureOptions } from "~/components/auction/__fixtures__/auction";
import { summarise } from "~/lib/auction/summary";
import type { LiveLast } from "~/lib/auction/types";
import { columnsOf, saleOf, squadsOf, stillSold } from "../../../mobile/src/auction/picture-words";

/** The auction as its pages in the app have it. */
function auction(options: FixtureOptions = {}) {
  const docs = auctionData(options);
  return { ...docs, auction: docs.auction!, sum: summarise(docs.auction!, docs.pool, docs.results, docs.live) };
}

const last = (over: Partial<LiveLast> = {}): LiveLast => ({ seq: 3, player_id: "p1", name: "Asha Rao", outcome: "sold", team_id: "ta", price: 12_500, at: "2026-12-16T10:00:00.000Z", ...over });
const money = { unit: "money", currency: "₹" } as const;

describe("the last sale as a picture", () => {
  it("says who, to whom and for how much, with the photo and the team's logo", () => {
    const [photo, logo] = ["https://pictures.test/noor.webp", "https://pictures.test/lions.webp"];
    const teams = [{ ...team("ta", "Lions"), logo_url: logo, primary_color: "#fde047" }, team("tb", "Tigers")];
    const said = saleOf(auction({ teams, more: [player("p9", "Noor Das", { role: "bowler", avatar_url: photo })], last: last({ player_id: "p9", name: "Noor Das" }) }));
    expect(said).toMatchObject({ tournament: "Summer League", player: "Noor Das", detail: "Bowler", team: "Lions", price: "12,500 pts", colour: "#fde047", photo, logo });
  });

  it("has its price in rupees too, up to crores", () => {
    expect(saleOf(auction({ rules: money, last: last({ price: 97_500_000 }) }))?.price).toBe("₹9.75\u00a0Cr");
    expect(saleOf(auction({ rules: money, last: last({ price: 999_999_999 }) }))?.price).toBe("₹99,99,99,999");
  });

  it.each<[string, FixtureOptions]>([
    ["nobody was up yet", {}],
    ["they went unsold", { last: last({ outcome: "unsold", team_id: null, price: null }) }],
    ["they were put in the team without a bid", { last: last({ price: 0 }) }],
    ["the next one is up", { last: last(), lot: lot({ player_id: "p2", name: "Bala Iyer" }) }],
  ])("is not there when %s", (_, options) => {
    expect(saleOf(auction(options))).toBeNull();
  });
});

describe("a sale somebody is about to share", () => {
  const sold = saleOf(auction({ last: last() }))!;
  const row = sale("p1", "Asha Rao", "ta", 12_500);

  it("stands from the first word of it, and after the next one", () => {
    // The list of all sales comes a moment later.
    expect(stillSold(sold, auction({ last: last() }))).toBe(true);
    const next = { player_id: "p2", name: "Bala Iyer", team_id: "tb", price: 300 };
    expect(stillSold(sold, auction({ sales: [row, sale("p2", "Bala Iyer", "tb", 300)], last: last(next) }))).toBe(true);
    expect(stillSold(sold, auction({ sales: [row], lot: lot({ player_id: "p2", name: "Bala Iyer" }) }))).toBe(true);
  });

  it("does not once it was taken back, also when the player went to somebody else then", () => {
    expect(stillSold(sold, auction({ lot: lot() }))).toBe(false);
    expect(stillSold(sold, auction({ sales: [sale("p1", "Asha Rao", "tb", 12_600)], last: last({ team_id: "tb", price: 12_600 }) }))).toBe(false);
  });
});

describe("all squads as a picture", () => {
  const sales = [sale("p2", "Bala Iyer", "ta", 3_000), sale("p1", "Asha Rao", "ta", 4_000), sale("p4", "Dev Patel", "ta", 0)];

  it("has each team with its players, the dearest first, and what it spent", () => {
    const { name, facts, teams } = squadsOf(auction({ status: "finished", sales, teams: [{ ...team("ta", "Lions"), logo_url: "/lions.webp", primary_color: "#b91c1c" }, team("tb", "Tigers")] }));
    expect([name, facts]).toEqual(["Summer League", "Auction squads · 2 teams · 3 players"]);
    // The unit stands by the total: not behind every price.
    expect(teams).toEqual([
      { id: "ta", name: "Lions", short: "LIO", logo: "/lions.webp", colour: "#b91c1c", spent: "7,000 pts", players: [{ name: "Asha Rao", price: "4,000" }, { name: "Bala Iyer", price: "3,000" }, { name: "Dev Patel", price: "Placed" }] },
      { id: "tb", name: "Tigers", short: "TIG", logo: null, colour: null, spent: "0 pts", players: [] },
    ]);
  });

  it("has them in rupees where that is what they bid", () => {
    const { teams } = squadsOf(auction({ rules: money, status: "finished", sales: [sale("p1", "Asha Rao", "ta", 97_500_000)] }));
    expect([teams[0]!.players[0]!.price, teams[0]!.spent]).toEqual(["₹9.75\u00a0Cr", "₹9.75\u00a0Cr"]);
  });

  it("stands in two columns, and in more where two would be too long for a chat", () => {
    const columns = (teams: number, players: number) => columnsOf(Array.from({ length: teams }, () => players));
    expect([columns(1, 11), columns(2, 11), columns(3, 15), columns(4, 15)]).toEqual([2, 2, 2, 2]);
    expect([columns(6, 11), columns(8, 15), columns(12, 15), columns(20, 25)]).toEqual([3, 3, 4, 4]);
  });
});

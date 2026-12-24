import { describe, expect, it } from "vitest";
import { dealKey, dealOf, tradesSoFar, tradeWaits, type Trading } from "../../../mobile/src/auction/trade-words";
import { auctionData, lot, player, sale, type FixtureOptions } from "~/components/auction/__fixtures__/auction";
import { auctionMessage } from "~/lib/auction/errors";
import { teamTotals } from "~/lib/auction/rules";
import { summarise } from "~/lib/auction/summary";
import { applyTrade } from "~/lib/auction/trade";
import { AuctionRefusal, type Sale } from "~/lib/auction/types";

const SALES = [sale("p1", "Asha Rao", "ta", 4_000), sale("p4", "Dev Patel", "ta", 200), sale("p2", "Bala Iyer", "tb", 3_000)];
const of = (more: FixtureOptions = {}) => {
  const data = auctionData({ status: "finished", sales: SALES, ...more });
  return { ...data, auction: data.auction!, results: data.results!, sum: summarise(data.auction!, data.pool, data.results, data.live) };
};
const trading = (more: Partial<Trading> = {}): Trading => ({ a: "ta", b: "tb", out: {}, payer: "", typed: "", note: "", ...more });
const plain = (lines: string[]) => lines.map((l) => l.replace(/\u00a0/g, " "));

/** The server's own word on the same trade: its refusal, or what each team then has. */
const server = (now: ReturnType<typeof of>, input: ReturnType<typeof dealOf>["input"]) => {
  try {
    const next = applyTrade(now.auction, now.results, input, { id: "request-1", by: "org", at: "" });
    return teamTotals(next, now.auction.teams.map((t) => t.id)).map((t) => [t.id, now.auction.rules.purse - t.spent, t.count]);
  } catch (err) {
    return err instanceof AuctionRefusal ? auctionMessage(err.code) : (err as Error).message;
  }
};
const totals = (deal: ReturnType<typeof dealOf>) => deal.after!.teams.map(({ team, standing }) => [team.id, standing.left, standing.count]);

describe("a trade between two teams", () => {
  it("says who gives whom, and what each team has after it", () => {
    const now = of();
    const deal = dealOf(now, trading({ out: { ta: ["p1"], tb: ["p2"] }, payer: "tb", typed: "500", note: " Both captains agreed " }));
    expect(deal.input).toEqual({ a: { team_id: "ta", player_ids: ["p1"] }, b: { team_id: "tb", player_ids: ["p2"] }, a_pays_b: -500, note: "Both captains agreed" });
    expect(plain(deal.lines)).toEqual(["Lions gives Asha Rao", "Tigers gives Bala Iyer", "Tigers also pays 500 pts"]);
    expect([deal.missing, deal.no]).toEqual([null, []]);
    expect(totals(deal)).toEqual([["ta", 7_300, 2], ["tb", 5_500, 1]]);
    expect(totals(deal)).toEqual(server(now, deal.input));
    // Whom each has then, dearest first as everywhere.
    expect(deal.after!.teams.map((t) => t.players.map((p) => p.name))).toEqual([["Bala Iyer", "Dev Patel"], ["Asha Rao"]]);
  });

  it("can go one way, and can be a payment alone", () => {
    const now = of();
    const given = dealOf(now, trading({ out: { ta: ["p1", "p4"] } }));
    expect(given.lines).toEqual(["Lions gives Asha Rao, Dev Patel", "Tigers gives nobody"]);
    expect(totals(given)).toEqual(server(now, given.input));
    const paid = dealOf(now, trading({ payer: "ta", typed: "1.5k" }));
    expect(plain(paid.lines)).toEqual(["Lions pays Tigers 1,500 pts"]);
    expect(paid.input.a_pays_b).toBe(1_500);
    expect(totals(paid)).toEqual(server(now, paid.input));
  });

  it("only looks at the two teams it is between", () => {
    const three = of({ teams: [...of().auction.teams, { ...of().auction.teams[0]!, id: "tc", name: "Bears" }] });
    expect(dealOf(three, trading({ out: { ta: ["p1"] } })).after!.teams.map((t) => t.team.name)).toEqual(["Lions", "Tigers"]);
  });

  it("says on its button what is still to be chosen", () => {
    const missing = (more: Partial<Trading>) => dealOf(of(), trading(more)).missing;
    expect(missing({})).toBe("Choose players or a payment");
    expect(["", "0", "a lot", "0.5"].map((typed) => missing({ out: { ta: ["p1"] }, payer: "ta", typed }))).toEqual(Array(4).fill("Enter the amount"));
    expect(missing({ payer: "tb", typed: "1" })).toBeNull();
  });

  it("gives nobody a team no longer has: another organiser moved them meanwhile", () => {
    const deal = dealOf(of(), trading({ out: { ta: ["p2", "p1"], tb: ["p1", "p3"] } }));
    expect([deal.input.a.player_ids, deal.input.b.player_ids]).toEqual([["p1"], []]);
    expect(dealOf(of(), trading({ out: { ta: ["p2"] } })).missing).toBe("Choose players or a payment");
  });

  it("is told apart by who and what, not by its note: sent again with another one it is the same trade", () => {
    const key = (more: Partial<Trading>) => dealKey("t1", dealOf(of(), trading(more)).input);
    expect(key({ payer: "ta", typed: "100", note: "Late" })).toBe(key({ payer: "ta", typed: "100" }));
    expect(new Set([key({ payer: "ta", typed: "100" }), key({ payer: "tb", typed: "100" }), key({ out: { ta: ["p1"] } })]).size).toBe(3);
  });
});

describe("a trade that the rules refuse", () => {
  const refused = (now: ReturnType<typeof of>, more: Partial<Trading>) => {
    const deal = dealOf(now, trading(more));
    // Never said of one that the server would take, and in the same words.
    expect([deal.no.join(". "), "Move fewer players in one trade"]).toContain(server(now, deal.input));
    return plain(deal.no);
  };

  it("names the team, by how much, and what the most is", () => {
    const full = of({ rules: { max_squad: 2 } });
    expect(refused(full, { out: { tb: ["p2"] } })).toEqual(["Lions would have 3 players. The most is 2"]);
    expect(refused(of(), { payer: "ta", typed: "6000" })).toEqual(["Lions would be 200 pts short"]);
    const categories = [{ id: "m", name: "Marquee", base_price: 500, max_per_team: 1 }];
    const marquee = (s: Sale) => ({ ...s, category_id: "m" });
    expect(refused(of({ rules: { categories }, sales: [marquee(SALES[0]!), marquee(SALES[2]!)] }), { out: { ta: ["p1"] } })).toEqual(["Tigers would have 2 in Marquee. The most is 1"]);
  });

  it("counts what each team paid the other before", () => {
    const now = of();
    now.results = { ...now.results, adjustments: { ta: 5_700, tb: -5_700 } };
    expect(refused(now, { payer: "ta", typed: "200" })).toEqual(["Lions would be 100 pts short"]);
    expect(dealOf(now, trading({ payer: "ta", typed: "100" })).no).toEqual([]);
  });

  it("says it of both, where both cannot", () => {
    const three = Array.from({ length: 3 }, (_, i) => sale(`q${i}`, `Bidder ${i}`, "tb", 10));
    const now = of({ rules: { max_squad: 3 }, sales: [...SALES.slice(0, 2), ...three] });
    expect(refused(now, { out: { ta: ["p1"] }, payer: "ta", typed: "9900" })).toEqual(["Lions would be 100 pts short", "Tigers would have 4 players. The most is 3"]);
  });

  it("moves ten players of a team at most", () => {
    const many = Array.from({ length: 11 }, (_, i) => player(`m${i}`, `Player ${i}`));
    const now = of({ rules: { max_squad: 20 }, more: many, sales: many.map((p) => sale(p.id, p.name, "ta", 10)) });
    const all = many.map((p) => p.id);
    expect(refused(now, { out: { ta: all } })).toEqual(["At most 10 players of a team go in one trade"]);
    expect(dealOf(now, trading({ out: { ta: all.slice(1) } })).no).toEqual([]);
  });
});

describe("when a trade can be made", () => {
  it("waits for the line, the start and the player who is up, and is open after the end", () => {
    const why = (more: FixtureOptions, line: "good" | "old" | "none" = "good") => tradeWaits({ ...of(more), line });
    expect([why({}), why({ status: "paused" }), why({ status: "live" }, "old")]).toEqual([null, null, null]);
    expect(why({}, "none")).toBe("No connection just now");
    expect(why({ status: "setup" })).toBe("The auction has not started");
    expect(why({ status: "live", lot: lot({ player_id: "p3" }) })).toBe("Finish with the player on the block first");
    expect(why({ sales: [] })).toBe("Nobody is in a team yet");
  });
});

describe("the trades so far", () => {
  it("stand there in words, the latest first", () => {
    const now = of();
    const at = "2026-12-24T18:30:00.000Z";
    const trade = (id: string, a: string[], b: string[], a_pays_b: number, note: string | null = null) => ({ id, a: { team_id: "ta", player_ids: a }, b: { team_id: "tb", player_ids: b }, a_pays_b, note, by: "org", at });
    now.results = { ...now.results, trades: [trade("one", ["p2"], ["p1"], 250, "Both captains agreed"), trade("two", [], [], -100)] };
    const said = tradesSoFar(now);
    expect(said.map((t) => [t.id, t.title])).toEqual([["two", "Lions and Tigers"], ["one", "Lions and Tigers"]]);
    expect(plain(said.map((t) => t.note))).toEqual(["Tigers paid 100 pts", "Bala Iyer to Tigers · Asha Rao to Lions · Lions paid 250 pts · Both captains agreed"]);
    expect(tradesSoFar(of())).toEqual([]);
  });
});

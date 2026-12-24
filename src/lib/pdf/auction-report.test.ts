// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { amountsAlike } from "~/lib/auction/format";
import { buildAuctionReport } from "~/lib/auction/report";
import type { AuctionData } from "~/lib/auction/types";
import { close, faultsOf, texts } from "~/test/pdf-pages";
import { playedAuction } from "~/test/played-auction";
import { auctionReportPdf, type AuctionReportOptions } from "./auction-report";

vi.mock("server-only", () => ({}));

const url = "https://openscorer.in/tournaments/850e8400-e29b-41d4-a716-446655440001/auction";
const draw = (data: AuctionData, more: Partial<AuctionReportOptions> = {}) =>
  auctionReportPdf(buildAuctionReport(data, "Winter Cup 2026")!, { url, zone: "Asia/Kolkata", now: new Date("2026-12-24T14:00:00Z"), ...more });

async function said(...given: Parameters<typeof draw>) {
  const pdf = await draw(...given);
  const all = texts(pdf.pieces);
  return { ...pdf, all, first: texts(pdf.pieces.filter((p) => p.page === 1)), text: `|${all.join("|")}|` };
}

const twelve = ["Harbour Kites", "Mill Owls", "Old Town Foxes", "Station Road XI", "Lakeside Larks", "Hilltop Hawks", "River Rovers", "Market Square", "Green Park", "Cannon Street", "Northgate", "Southfield"];
const long = (first: string) => `${first} Municipal Kites and Friends of Cricket`.slice(0, 40);
const money = { unit: "money" as const, currency: "₹", purse: 50_000_000, base_price: 500_000, increments: [{ from: 0, step: 50_000 }], categories: [] };
const AUCTIONS: Record<string, () => AuctionData> = {
  "two small teams": () => playedAuction(),
  "four teams and twenty players": () => playedAuction({ teams: twelve.slice(0, 4), trades: 1 }),
  "twelve teams and a hundred and eighty players": () => playedAuction({ teams: twelve, players: 15, unsold: 44, trades: 3, dice: 5 }),
  "an auction still running": () => playedAuction({ teams: twelve.slice(0, 6), players: 4, waiting: 42 }),
  "an auction in money": () => playedAuction({ teams: twelve.slice(0, 8), players: 11, rules: money }),
  "names of forty letters": () => playedAuction({ teams: ["Greater Riverside", "Upper Hillside", "Lower Lakeside"].map(long), players: 12, trades: 2, names: Array.from({ length: 40 }, (_, i) => `${"ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i % 26]} Venkatasubramanian Ramachandran Iyengar`.slice(0, 40)) }),
  "squads as large as they may be": () => playedAuction({ teams: twelve.slice(0, 3), players: 40, unsold: 160 }),
  "names in other scripts": () => playedAuction({ teams: ["गली क्रिकेट क्लब", "ક્રિકેટ ક્લબ", "கிரிக்கெட்"], players: 3, names: ["इशान वर्मा", "ક્રિષ્ના પટેલ", "கார்த்திக் சுப்பிரமணியம்", "Zoë D'Souza"] }),
};

describe.each(Object.entries(AUCTIONS))("the report of %s", (_, play) => {
  const data = play();
  const made = said(data);

  it("has everything in its place, whole and large enough to read, and no page nearly half empty", async () => {
    expect(faultsOf(await made)).toEqual([]);
  });

  it("has every team with its purse, everyone in a team with their price, and all who went unsold", async () => {
    const { teams, unsold, style, total_spent } = buildAuctionReport(data)!;
    const say = amountsAlike([total_spent, ...teams.flatMap((t) => [t.spent, t.left, ...t.rows.map((r) => r.price)])], style);
    const text = close((await made).text);
    const wanted = [
      ...teams.map((t) => `|${t.team.name}|${t.count}|${say(t.spent)}|${say(t.left)}|`),
      ...teams.flatMap((t) => t.rows.map((r, i) => [`|${i + 1}|${r.name}|`, [r.role, r.category, r.kind === "bid" ? null : r.joined].filter(Boolean).join(" · "), `|${say(r.price)}|`].join("").replace("||", "|"))),
      ...unsold.map((u) => `|${u.name}${u.rounds > 1 ? ` brought up ${u.rounds} times` : ""}|`),
    ];
    expect(wanted.filter((w) => !text.includes(close(w)))).toEqual([]);
  });
});

/** Zoya and Bala joined the Lions, Meera and Asha the Tigers; then the Lions gave Asha for Bala and paid 250. */
function small(over: Partial<NonNullable<AuctionData["results"]>> = {}): AuctionData {
  const data = playedAuction({ players: 2, unsold: 2, names: ["Zoya", "Bala", "Meera", "Asha", "Dev", "Chitra"], rules: { purse: 10_000, base_price: 100 } });
  const [zoya, bala, meera, asha] = data.pool!.players;
  Object.assign(zoya!, { role: "all_rounder", category_id: "m" });
  Object.assign(asha!, { role: "batter", category_id: null });
  for (const p of [bala!, meera!]) Object.assign(p, { role: null, category_id: null });
  const sale = (p: { id: string; name: string }, team_id: string, price: number, kind: "bid" | "pre" | "direct", category_id: string | null = null) => ({ player_id: p.id, name: p.name, team_id, price, lot: null, kind, category_id, at: "2026-12-16T10:00:00.000Z" });
  Object.assign(data.results!, {
    sales: [sale(zoya!, "t0", 1_200, "bid", "m"), sale(asha!, "t1", 400, "pre"), sale(meera!, "t1", 900, "direct"), sale(bala!, "t0", 300, "bid")],
    unsold: [{ player_id: "p4", name: "Dev", lot: 4, rounds: 2, at: "" }, { player_id: "p5", name: "Chitra", lot: 5, rounds: 1, at: "" }],
    adjustments: { t0: 250, t1: -250 },
    trades: [{ id: "tr1", a: { team_id: "t0", player_ids: ["p3"] }, b: { team_id: "t1", player_ids: ["p1"] }, a_pays_b: 250, note: "Agreed by both captains", by: null, at: "2026-12-16T20:00:00.000Z" }],
    ...over,
  });
  return data;
}

describe("an auction's report", () => {
  it("begins with the totals, every team's purse and the biggest buys", async () => {
    const { first, text, name } = await said(small(), { club: "Unity Cricket Club" });
    expect(first).toEqual(expect.arrayContaining(["OpenScorer", "Auction results", "Winter Cup 2026", "Unity Cricket Club · Results as of 24 Dec 2026", "Each team had 10,000 pts to spend.", "Scan for the auction board"]));
    expect(first).toContain(url.replace("https://", ""));
    expect(text).toContain("|Teams|2|Players sold|4|Unsold|2|Total spent|2,800 pts|");
    // 1,200 + 300 + 250 paid, and 400 + 900 less the 250 received.
    expect(text).toContain("|Teams|Players|Spent|Left|Lions|2|1,750 pts|8,250 pts|Tigers|2|1,050 pts|8,950 pts|");
    expect(text).toContain("|Biggest buys|Price|1|Zoya|Lions|1,200 pts|2|Meera|Tigers|900 pts|3|Asha|Tigers|400 pts|4|Bala|Lions|300 pts|");
    expect(name).toBe("Winter Cup 2026 auction results, 24 Dec 2026.pdf");
  });

  it("has each squad with what is known of a player, and how one joined who was not bid for", async () => {
    const { text } = await said(small());
    expect(text).toContain("|Lions 2 players|Price|1|Zoya|All-rounder · Marquee|1,200 pts|2|Bala|300 pts|Spent, 8,250 pts left|1,750 pts|Spent includes 250 pts paid to other teams in trades.|");
    expect(text).toContain("|Tigers 2 players|Price|1|Meera|Placed by the organiser|900 pts|2|Asha|Batter · Placed before the auction|400 pts|Spent, 8,950 pts left|1,050 pts|Spent is less the 250 pts received from other teams in trades.|");
  });

  it("has who went unsold, and the trades with their day in the reader's zone", async () => {
    const { text } = await said(small());
    expect(text).toContain("|Unsold 2 players|Chitra|Unsold|Dev brought up 2 times|");
    expect(text).toContain("|Trades 1 trade|From|To|Payment|1|Asha|Lions|Tigers|17 Dec 2026 · Agreed by both captains|Bala|Tigers|Lions|Payment|Lions|Tigers|250 pts|");
    expect((await said(small(), { zone: "UTC" })).text).toContain("|16 Dec 2026 · Agreed by both captains|");
  });

  it("leaves out what the auction does not have, but no team", async () => {
    const [one] = small().results!.sales;
    const { text, first } = await said(small({ sales: [{ ...one!, category_id: null }], unsold: [], trades: [], adjustments: {} }));
    expect(text).not.toMatch(/Unsold \d|Trades|trades/);
    expect(text).toContain("|Tigers 0 players|Price|No players yet.|Spent, 10,000 pts left|0 pts|");
    expect(first).toContain("Results as of 24 Dec 2026");
    // Placed for nothing: no biggest buys.
    expect((await said(small({ sales: [{ ...one!, price: 0 }] }))).text).not.toContain("Biggest buys");
  });

  it("says amounts as money when the auction is in money, all of them whole and in one spelling", async () => {
    const inMoney = (zoya: number) => {
      const data = small({ trades: [], adjustments: {}, unsold: [] });
      Object.assign(data.auction!.rules, money, { purse: 20_000_000 });
      [zoya, 400_000, 900_000, 300_000].forEach((price, i) => Object.assign(data.results!.sales[i]!, { price }));
      return said(data);
    };
    const { text } = await inMoney(1_200_000);
    expect(text).toContain("|1|Zoya|All-rounder|₹12 L|2|Bala|₹3 L|Spent, ₹1.85 Cr left|₹15 L|");
    expect(text).toContain("Each team had ₹2 Cr to spend.");
    expect(text).not.toContain("pts");
    // "₹1.85 Cr" would round what the Lions have left now.
    const digits = (await inMoney(1_250_000)).text;
    expect(digits).toContain("|Total spent|₹28,50,000|");
    expect(digits).toContain("|Lions|2|₹15,50,000|₹1,84,50,000|Tigers|2|₹13,00,000|₹1,87,00,000|");
  });

  it("says when it was as it says, while the auction is still open", async () => {
    const { text } = await said(AUCTIONS["an auction still running"]!(), { club: "Unity Cricket Club" });
    expect(text).toContain("|Unity Cricket Club|Still open: this is where it stood at 19:30 on 24 Dec 2026, with 42 players to come.|Each team has 1,00,000 pts to spend.|");
    const paused = playedAuction({ auction: { status: "paused" } });
    expect((await said(paused)).text).toContain("|Still open: this is where it stood at 19:30 on 24 Dec 2026.|");
    expect((await said(small())).text).not.toContain("Still open");
  });

  it("is short: four teams on one page, twelve teams with fifteen players each on three", async () => {
    expect((await said(AUCTIONS["four teams and twenty players"]!())).pages).toBe(1);
    const { pages, bytes } = await said(AUCTIONS["twelve teams and a hundred and eighty players"]!());
    expect(pages).toBe(3);
    expect(bytes.length).toBeLessThan(150_000);
  });
});

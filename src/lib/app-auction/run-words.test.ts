import { describe, expect, it, vi } from "vitest";
import { defaultRules, teamTotals } from "~/lib/auction/rules";
import { summarise } from "~/lib/auction/summary";
import type { AuctionRules, AuctionTeam, LiveDoc, LiveLot, PoolPlayer, Sale } from "~/lib/auction/types";

vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));

import { comersOf, drawOf, endKeys, lostSaid, messageOf, onTop, soldNow, soldSaid, startOf, teamKeys, undoSaid, type AtRun } from "../../../mobile/src/auction/run-words";
import { comesTo, type PadAction, type Stand, type Tap } from "../../../mobile/src/auction/taps";

const team = (id: string, name: string, short_name: string | null = null): AuctionTeam => ({ id, name, short_name, logo_url: null, primary_color: null, owners: [] });
const teams = [team("lions", "Lions", "LIO"), team("tigers", "Tigers", "TIG"), team("bears", "Bears", "BEA")];
const rules: AuctionRules = { ...defaultRules(), purse: 100_000, base_price: 1_000, min_squad: 2, max_squad: 3, increments: [{ from: 0, step: 500 }] };
const of = { rules, teams };
const money = { rules: { ...rules, unit: "money" as const, currency: "₹", purse: 10_000_000, base_price: 200_000, increments: [{ from: 0, step: 50_000 }] }, teams };

const lot = (team_id: string | null = null, amount: number | null = null, over: Partial<LiveLot> = {}): LiveLot => ({
  seq: 5, player_id: "p5", name: "Asha Rao", category_id: null, base: 1_000, reoffer: false, bids: amount === null ? 0 : 1, amount, team_id, deadline: null, opened_at: "", recent: team_id && amount ? [{ team_id, amount }] : [], ...over,
});
const live = (over: Partial<LiveDoc> = {}): LiveDoc => ({
  id: "t1", status: "live", lot: lot(), last: null, undo: null, teams: teamTotals({ sales: [], adjustments: {} }, teams.map((t) => t.id)), lots: 5, draw_from: null, screen: "auto", rev: 1, results_version: 0, version: 1, recent_command_ids: [], updated_at: null, ...over,
});
const sold = { seq: 5, player_id: "p5", name: "Asha Rao", outcome: "sold" as const, team_id: "lions", price: 12_000, at: "" };

/** Taps as they were made on `from`, each on top of the last. */
function tapped(from: LiveDoc, ...actions: PadAction[]): Tap[] {
  const after = (n: number) => comesTo(from, { taps: actions.slice(0, n).map((action) => ({ action })), sent: null }).stand;
  return actions.map((action, i) => ({ action, at: 0, on: after(i), to: after(i + 1) }));
}
const bid = (team_id: string, amount: number): PadAction => ({ type: "bid", team_id, amount });
const standOf = (now: LiveDoc): Stand => comesTo(now, { taps: [], sent: null }).stand;
const at = (now: LiveDoc, over: Partial<Omit<AtRun, "taps">> & Partial<AtRun["taps"]> = {}): AtRun => {
  const { taps = [], lost = null, full = false, stand = comesTo(now, { taps, sent: null }).stand, ...rest } = over;
  return { live: now, line: "good", notice: null, weak: false, timeUp: false, ...rest, taps: { taps, lost, stand, full } };
};

describe("the pad in words", () => {
  it("says on top how far the evening is, or that it may be old", () => {
    const sum = { sold: 14, waiting: Array(82).fill({}), unsold: [] };
    expect(onTop(sum, "good")).toBe("14 taken · 82 to come");
    expect(onTop({ sold: 90, waiting: [], unsold: Array(6).fill({}) }, "good")).toBe("90 taken · 6 unsold");
    expect(onTop({ sold: 96, waiting: [], unsold: [] }, "good")).toBe("96 taken · 0 to come");
    expect([onTop(sum, "old"), onTop(sum, "none")]).toEqual(["Reconnecting", "No signal"]);
  });

  it("has a key for each team in the same order, with what is left or why it cannot", () => {
    const sales = [{ team_id: "tigers", price: 40_000, category_id: null }, ...Array(3).fill({ team_id: "bears", price: 1_000, category_id: null })] as Sale[];
    const now = live({ lot: lot("lions", 12_000), teams: teamTotals({ sales, adjustments: {} }, teams.map((t) => t.id)) });
    const keys = (asks: number, over: Partial<Parameters<typeof teamKeys>[2]> = {}, line: Parameters<typeof teamKeys>[3] = "good") => teamKeys(of, now, { lot: now.lot, asks, ends: null, ...over }, line).map(({ team, look, note }) => [team.name, look, note]);
    expect(keys(12_500)).toEqual([["Lions", "holds", "Holds the bid"], ["Tigers", "go", "60,000\u00a0pts left"], ["Bears", "off", "Squad full"]]);
    // The jump is what they would pay, not the next step.
    expect(keys(70_000)[1]).toEqual(["Tigers", "off", "Not enough left"]);
    // Nobody can bid once the player is being sold, nor without a line. What they have is still there to read.
    for (const locked of [keys(12_500, { ends: "sell" }), keys(12_500, {}, "none")]) expect(locked).toEqual([["Lions", "holds", "Holds the bid"], ["Tigers", "off", "60,000\u00a0pts left"], ["Bears", "off", "Squad full"]]);
    expect(keys(12_500, {}, "old")[1]![1]).toBe("go");
  });

  it("has three keys at the bottom that keep their places, and says of each whether it can be done", () => {
    const bare = lot();
    const bidFor = lot("lions", 12_000);
    expect(endKeys({ lot: bare, ends: null }, "good")).toEqual({ undo: "on", unsold: "on", sell: "off" });
    expect(endKeys({ lot: bidFor, ends: null }, "old")).toEqual({ undo: "on", unsold: "off", sell: "on" });
    expect(endKeys({ lot: bidFor, ends: "sell" }, "good")).toEqual({ undo: "on", unsold: "off", sell: "sending" });
    expect(endKeys({ lot: bare, ends: "unsold" }, "good")).toEqual({ undo: "on", unsold: "sending", sell: "off" });
    expect(endKeys({ lot: bare, ends: "undo" }, "good")).toEqual({ undo: "sending", unsold: "off", sell: "off" });
    expect(endKeys({ lot: bidFor, ends: null }, "none")).toEqual({ undo: "off", unsold: "off", sell: "off" });
  });

  it("calls a bid on its way what it is, until the server has it", () => {
    const now = live({ lot: lot("lions", 12_000) });
    const { lot: expected } = comesTo(now, { taps: [{ action: bid("tigers", 12_500) }], sent: 1 });
    expect(teamKeys(of, now, { lot: expected, asks: 13_000, ends: null }, "good").map((k) => k.look)).toEqual(["go", "sending", "go"]);
    expect(teamKeys(of, live({ lot: expected }), { lot: expected, asks: 13_000, ends: null }, "good").map((k) => k.note)[1]).toBe("Holds the bid");
    expect(teamKeys(of, live({ lot: null }), { lot: null, asks: null, ends: null }, "good")).toEqual([]);
  });

  it("says what Undo takes back and what Sold does", () => {
    const now = lot("lions", 12_000);
    expect(undoSaid(of, { lot: now, ends: null })).toEqual({ does: "Undo LIO", what: "12,000\u00a0pts", spoken: "Undo Lions, 12,000\u00a0pts" });
    expect(undoSaid(of, { lot: lot(), ends: null }).spoken).toBe("Back to the list");
    expect([undoSaid(of, { lot: now, ends: "sell" }).spoken, undoSaid(of, { lot: lot(), ends: "unsold" }).spoken]).toEqual(["Undo Sold", "Undo Unsold"]);
    expect(soldSaid(of, now)).toEqual({ does: "Sold to Lions", what: "12,000\u00a0pts", spoken: "Sold to Lions, 12,000\u00a0pts" });
    expect(soldSaid(of, lot())).toMatchObject({ does: "Sold", what: null });
    expect([undoSaid(money, { lot: lot("lions", 9_750_000), ends: null }).what, soldSaid(money, lot("lions", 9_750_000)).what]).toEqual(["₹97.5\u00a0L", "₹97.5\u00a0L"]);
    // Two teams of one code are told apart by their names.
    expect(undoSaid({ rules, teams: [team("a", "Lions Red", "LIO"), team("lions", "Lions Blue", "LIO")] }, { lot: now, ends: null }).does).toBe("Undo Lions Blue");
  });

  it("says what it would leave the team that holds the bid", () => {
    const now = live({ lot: lot("lions", 12_000), teams: [{ id: "lions", spent: 44_000, count: 1, cats: {} }] });
    expect(soldNow(of, now, now.lot!)).toBe("Sold now: 44,000\u00a0pts left, 2 of 3");
    expect(soldNow(of, now, lot())).toBeNull();
  });
});

describe("what did not count", () => {
  const before = live({ lot: lot("lions", 12_000) });
  const after = live({ lot: lot("tigers", 13_000), rev: 3 });
  const said = (why: string, now: LiveDoc, ...actions: PadAction[]) => lostSaid(of, now, { lost: { taps: tapped(before, ...actions), why }, stand: standOf(now) });

  it("is named, with how it stands now", () => {
    expect(said("moved", after, bid("bears", 12_500))).toBe("Not taken: Bears 12,500. Tigers are at 13,000\u00a0pts.");
    expect(said("stale", after, bid("bears", 12_500), bid("lions", 13_000))).toBe("Not taken: BEA 12,500, LIO 13,000. Tigers are at 13,000\u00a0pts.");
    expect(said("stale", after, { type: "sell" })).toBe("Not taken: Sold to Lions. Tigers are at 13,000\u00a0pts.");
    expect(said("stale", after, { type: "undo" })).toBe("Not taken: Undo Lions 12,000. Tigers are at 13,000\u00a0pts.");
    expect(said("moved", live({ lot: lot() }), bid("bears", 12_500))).toBe("Not taken: Bears 12,500. Nobody has bid yet.");
  });

  it("says that the player is gone, or that it is paused", () => {
    expect(said("moved", live({ lot: null, undo: 5, last: sold }), bid("bears", 12_500))).toBe("Not taken: Bears 12,500. Asha Rao went to Lions for 12,000\u00a0pts.");
    expect(said("moved", live({ status: "paused", lot: lot("lions", 12_000) }), bid("bears", 12_500))).toBe("Not taken: Bears 12,500. The auction is paused.");
    expect(said("lot_open", live({ lot: null }), { type: "next", from: "everyone" })).toBe("Not taken: The next player.");
  });

  it("gives the reason where it is another one", () => {
    expect(said("not_allowed", before, bid("bears", 12_500))).toBe("Not taken: Bears 12,500. Only the tournament's organisers can do this.");
    expect(said("not_authenticated", before, bid("bears", 12_500))).toBe("Not taken: Bears 12,500. Sign in again.");
    expect(said("unsupported_version", before, bid("bears", 12_500))).toBe("Not taken: Bears 12,500. This app is too old for the auction. Update it, or use the website.");
  });

  it("says what was not sent at all, and what nobody knows", () => {
    expect(said("away", before, bid("bears", 12_500))).toBe("Not sent, as the app was left: Bears 12,500. Lions are at 12,000\u00a0pts.");
    expect(said("late", before, bid("bears", 12_500))).toBe("Not sent, it waited too long: Bears 12,500. Lions are at 12,000\u00a0pts.");
    expect(said("no_connection", before, bid("bears", 12_500), bid("tigers", 13_000), bid("lions", 13_500))).toBe("No answer for Bears 12,500. Look at the price. Not sent: TIG 13,000, LIO 13,500.");
    // It had arrived after all.
    expect(said("no_connection", live({ lot: lot("bears", 12_500) }), bid("bears", 12_500), bid("tigers", 13_000))).toBe("Not sent: Tigers 13,000.");
    expect(said("no_connection", live({ lot: lot("bears", 12_500) }), bid("bears", 12_500))).toBeNull();
  });
});

describe("the one line for messages", () => {
  const now = live({ lot: lot("lions", 12_000) });
  const text = (...is: Parameters<typeof at>) => messageOf(of, at(...is))?.text ?? null;
  const two = tapped(now, bid("tigers", 12_500), bid("bears", 13_000));
  const lost = { taps: tapped(live(), bid("bears", 1_000)), why: "moved" };

  it("is empty while all is well", () => {
    expect(text(now)).toBeNull();
    expect(text(now, { taps: two })).toBeNull();
    expect(text(now, { line: "old" })).toBeNull();
  });

  it("without a line says what goes on paper, with all that is not through", () => {
    expect(text(now, { line: "none" })).toBe("No signal. Lions are at 12,000\u00a0pts. Write down what follows.");
    expect(text(live({ lot: null }), { line: "none" })).toBe("No signal. Write down what follows.");
    expect(text(live({ lot: null, undo: 5, last: sold }), { line: "none" })).toBe("No signal. Asha Rao went to Lions for 12,000\u00a0pts. Write down what follows.");
    expect(text(now, { line: "none", taps: two.slice(0, 1) })).toBe("No signal. Not through yet: Tigers 12,500. Write it down, and what follows.");
    expect(text(now, { line: "none", lost: { taps: two, why: "no_connection" } })).toBe("No signal. Not through yet: TIG 12,500, BEA 13,000. Write it down, and what follows.");
  });

  it("says a weak signal once it lasts, and that each tap counts once", () => {
    expect(text(now, { taps: two, weak: true })).toBe("Weak signal. 2 taps on their way, each counts once.");
    expect(text(now, { taps: two.slice(0, 1), weak: true })).toBe("Weak signal. 1 tap on its way, it counts once.");
    expect(text(now, { taps: two, full: true })).toBe("One moment: 2 taps are on their way.");
  });

  it("names what was lost before all else that the line would say", () => {
    const notice = { tone: "error" as const, text: "The auction is not paused" };
    expect(text(now, { lost, notice, timeUp: true })).toBe("Not taken: Bears 1,000. Lions are at 12,000\u00a0pts.");
    expect(text(now, { notice, timeUp: true })).toBe("The auction is not paused");
    expect(messageOf(of, at(now, { notice: { tone: "slow", text: "Still sending" } }))).toEqual({ text: "Still sending", tone: "muted" });
    expect(text(now, { timeUp: true })).toBe("Time is up");
    // It is about a tap that waits, or one that is so all the same.
    expect(text(now, { notice, taps: two })).toBeNull();
    expect(text(now, { notice, lost: { taps: tapped(live(), bid("lions", 12_000)), why: "stale" } })).toBeNull();
  });
});

describe("whom to bring up next", () => {
  const player = (id: string, name: string, category_id: string | null = null, role: string | null = null) => ({ id, name, category_id, role, base_price: null, batting_hand: null, bowling_style: null, stats: null }) as unknown as PoolPlayer;
  const pool = [player("p1", "Asha Rao", "bat", "batter"), player("p2", "Kiran Das", "bat"), player("p3", "Meera Iyer", "bowl"), player("p4", "Dev Nair")];
  const grouped: AuctionRules = { ...rules, categories: [{ id: "bat", name: "Batters", base_price: 2_000, max_per_team: null }, { id: "bowl", name: "Bowlers", base_price: 1_000, max_per_team: null }] };
  const sale = (player_id: string) => ({ player_id, name: "", team_id: "lions", price: 1_000, lot: 1, kind: "bid", category_id: null, at: "" }) as Sale;
  const passed = (player_id: string) => ({ player_id, name: "", lot: 1, rounds: 1, at: "" });
  const after = (sold: string[], unsold: string[], among = teams) => summarise({ teams: among, rules: grouped }, { players: pool }, { sales: sold.map(sale), unsold: unsold.map(passed), adjustments: {} }, null);
  const draw = (rules: AuctionRules, sum: ReturnType<typeof after>, wanted: string | null = null) => {
    const next = drawOf(rules, sum, wanted);
    return "over" in next ? next.over : { says: next.says, groups: next.groups.map((g) => `${g.label} ${g.count}`), note: next.note };
  };

  it("offers the groups with somebody left, and the key names the one it draws from", () => {
    expect(draw(grouped, after([], ["p3"]))).toEqual({ says: "Draw the next player", groups: ["Batters 2", "No category 1", "Everyone 3", "Unsold 1"], note: null });
    expect(draw(grouped, after([], []), "bat")).toMatchObject({ says: "Draw from Batters" });
    expect(draw(grouped, after([], []), "uncategorised")).toMatchObject({ says: "Draw one without a category" });
    expect(draw(grouped, after([], ["p3"]), "unsold")).toMatchObject({ says: "Draw an unsold player", note: null });
    expect(draw({ ...grouped, order: "category" }, after([], []))).toMatchObject({ says: "Draw from Batters" });
  });

  it("goes on elsewhere once a group is through, and says so", () => {
    expect(draw(grouped, after(["p1", "p2"], []), "bat")).toEqual({ says: "Draw the next player", groups: ["Bowlers 1", "No category 1", "Everyone 2"], note: "Everyone in Batters has come up" });
  });

  it("calls it the second round when only unsold players are left, if they may come back", () => {
    const left = after(["p1", "p2"], ["p3", "p4"]);
    expect(draw({ ...grouped, reoffer_percent: 50 }, left)).toEqual({ says: "Draw an unsold player", groups: ["Unsold 2"], note: "Second round: 2 unsold, from 50 percent of their price" });
    expect(draw({ ...grouped, reoffer_percent: 100 }, left)).toMatchObject({ note: "Second round: 2 unsold, at their price" });
    expect(draw({ ...grouped, reoffer_unsold: false }, left)).toBe("Everybody has come up");
  });

  it("is over with nobody left, and with all squads full", () => {
    expect(draw(grouped, after(["p1", "p2", "p3", "p4"], []))).toBe("Everybody has come up");
    expect(draw(grouped, after(["p1", "p2", "p3"], [], teams.slice(0, 1)))).toBe("All squads are full");
  });

  it("lists the group the key draws from, and finds anybody who can come up", () => {
    const now = after([], ["p3"]);
    const next = drawOf(grouped, now, "bat");
    const group = "group" in next ? next.group : null;
    const names = (rules: AuctionRules, query: string) => comersOf(rules, now, group, query).map((c) => c.player.name);
    expect(comersOf(grouped, now, group, "").map((c) => c.note)).toEqual(["From 2,000\u00a0pts · Batter · Batters", "From 2,000\u00a0pts · Batters"]);
    expect(names(grouped, " dev ")).toEqual(["Dev Nair"]);
    expect(comersOf({ ...grouped, reoffer_percent: 50 }, now, group, "meera")[0]).toMatchObject({ note: "From 500\u00a0pts · Unsold before · Bowlers" });
    expect(names({ ...grouped, reoffer_unsold: false }, "meera")).toEqual([]);
    expect(comersOf(grouped, now, null, "")).toEqual([]);
  });
});

describe("before the start", () => {
  const players = (n: number) => ({ players: Array(n).fill({}) as PoolPlayer[] });

  it("can begin with two teams and a player, whatever else is missing", () => {
    const start = startOf({ rules: { ...rules, owner_bidding: true }, teams }, players(1));
    expect(start.ready).toBe(true);
    expect(start.steps.map((s) => [s.key, s.done])).toEqual([["rules", true], ["teams", true], ["players", true], ["owners", false]]);
    expect(startOf(of, players(0)).ready).toBe(false);
    expect(startOf(of, null).ready).toBe(false);
    expect(startOf({ rules, teams: teams.slice(0, 1) }, players(5)).ready).toBe(false);
  });
});

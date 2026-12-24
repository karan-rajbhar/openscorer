// @vitest-environment node
import { describe, expect, it } from "vitest";
import { asksOwner, comingSaid, doneSaid, fillOf, foldsAtFirst, itemsOf, linesOf, partsOf, placeOf, recentOf, stateOf, stillOpen, yoursSaid, type Folds, type Open } from "../../../mobile/src/auction/board-words";
import { auctionData, lot, player, sale, team, type FixtureOptions } from "~/components/auction/__fixtures__/auction";
import { summarise } from "~/lib/auction/summary";
import type { AuctionStatus, LiveLast } from "~/lib/auction/types";

/** Lions ("ta") and Tigers ("tb"); Asha, Bala, Chetan and Dev in the pool. */
const at = (options: FixtureOptions = {}, mine: string[] = []) => {
  const { auction, pool, results, live } = auctionData(options);
  return { auction: auction!, live, status: live?.status ?? auction!.status, mine, sum: summarise(auction!, pool, results, live) };
};
const plain = (text?: string | null) => text?.replace(/\u00a0/g, " ");
const OWNER = ["ta"];
const NOBODY = new Set<string>();
const coming = (of: ReturnType<typeof at>, list: ReadonlySet<string> = NOBODY) => comingSaid(of, list);
const last: LiveLast = { seq: 1, player_id: "p1", name: "Asha Rao", outcome: "sold", team_id: "tb", price: 2_000, at: "2026-12-16T10:05:00.000Z" };
const byPhone = { rules: { owner_bidding: true } };

describe("what the page shows, from the top", () => {
  const shows = (options: FixtureOptions, { mine, organiser = false, wished = 0, fills = false }: { mine?: string[]; organiser?: boolean; wished?: number; fills?: boolean } = {}) => partsOf(at(options, mine), organiser, wished, fills).join(" ");

  it("before the start: the rules and the players, and for an owner whom they bid for and their list", () => {
    expect(shows({ status: "setup" })).toBe("state soon rules tournament to_come");
    expect(shows({ status: "setup" }, { mine: OWNER })).toBe("state soon yours rules tournament list to_come");
    expect(shows({ status: "setup" }, { mine: OWNER, wished: 3 })).toBe("state soon yours rules tournament list to_come");
    expect(shows({ status: "setup" }, { organiser: true })).toBe("state soon run rules tournament to_come");
    // Somebody has been given to a team already.
    expect(shows({ status: "setup", sales: [sale("p1", "Asha Rao", "ta", 0)] })).toBe("state soon rules squads tournament to_come");
  });

  it("while it runs, with somebody up and between two players alike: nothing below moves", () => {
    for (const now of [{ lot: lot() }, { last }]) {
      expect(shows(now)).toBe("state up squads to_come rules tournament");
      expect(shows(now, { mine: OWNER })).toBe("state up squads list to_come rules tournament");
      expect(shows(now, { mine: OWNER, wished: 3 })).toBe("state up list squads to_come rules tournament");
      expect(shows({ ...now, status: "paused" }, { organiser: true })).toBe("state run up squads to_come rules tournament");
      expect(shows({ ...now, sales: [sale("p3", "Chetan Shah", "tb", 900)], unsold: ["p4"] })).toBe("state up squads to_come unsold buys rules tournament");
    }
  });

  it("after the end: the squads and what was paid, and no more wishes", () => {
    const over = { status: "finished" as const, sales: [sale("p1", "Asha Rao", "ta", 2_000)], unsold: ["p2"] };
    expect(shows(over)).toBe("state squads buys to_come unsold tournament");
    expect(shows(over, { mine: OWNER, organiser: true })).toBe("state run squads buys to_come unsold tournament");
    // Their own squad goes into the team from here.
    expect(shows(over, { mine: OWNER, fills: true })).toBe("state fill squads buys to_come unsold tournament");
  });

  it("asks who nobody named where owners bid on their phones, once the server has said it is no organiser", () => {
    expect(shows({ ...byPhone, lot: lot() })).toBe("state up sign_in squads to_come rules tournament");
    expect(shows({ ...byPhone, status: "setup" })).toBe("state soon sign_in rules tournament to_come");
    expect(asksOwner(at({ ...byPhone, lot: lot() }), undefined)).toBe(false);
    expect(asksOwner(at({ ...byPhone, lot: lot() }), true)).toBe(false);
    expect(asksOwner(at({ ...byPhone, lot: lot() }, OWNER), false)).toBe(false);
    expect(asksOwner(at({ ...byPhone, status: "finished" }), false)).toBe(false);
    expect(asksOwner(at({ lot: lot() }), false)).toBe(false);
  });

  it("says in the place of Live whether it still is", () => {
    const all: AuctionStatus[] = ["setup", "live", "paused", "finished"];
    expect(all.map((status) => stateOf(status, "good").label)).toEqual(["Not started", "Live", "Paused", "Finished"]);
    expect(all.map((status) => stateOf(status, "old").label)).toEqual(["Reconnecting", "Reconnecting", "Reconnecting", "Finished"]);
    expect(stateOf("live", "none")).toEqual({ label: "No signal", tone: "warn" });
  });
});

describe("its words", () => {
  it("the last bids, by the teams' codes", () => {
    const { auction } = at();
    expect(recentOf(lot(), auction)).toBeNull();
    const recent = [{ team_id: "ta", amount: 1_000 }, { team_id: "tb", amount: 1_500 }, { team_id: "gone", amount: 2_000 }];
    const said = recentOf(lot({ recent }), auction)!;
    expect(plain(said.text)).toBe("LIO 1,000 · TIG 1,500 · Another team 2,000");
    expect(plain(said.spoken)).toBe("The last bids: Lions 1,000, Tigers 1,500, Another team 2,000");
  });

  it("between two players: from which group the next one comes, if not from all", () => {
    const categories = [{ id: "bat", name: "Batters", base_price: 200, max_per_team: null }, { id: "bowl", name: "Bowlers", base_price: 200, max_per_team: null }];
    const more = [player("p5", "Esha Nair", { category_id: "bat" }), player("p6", "Farid Khan", { category_id: "bowl" }), player("p7", "Gita Sen", { category_id: "bowl" })];
    expect(coming(at({ rules: { order: "random", categories }, more }))).toBe("The first player is coming");
    expect(coming(at({ rules: { order: "random", categories }, more, status: "paused" }))).toBe("It goes on when the auctioneer says so");
    expect(coming(at({ rules: { order: "category", categories }, more }))).toBe("Next from Batters: 1 to come");
    // The auctioneer went over to another one.
    const bowlers = at({ rules: { order: "category", categories }, more, draw_from: "bowl" });
    expect(coming(bowlers)).toBe("Next from Bowlers: 2 to come");
    // Worth keeping money for: only those of that group count.
    expect(coming(bowlers, new Set(["p5", "p7"]))).toBe("Next from Bowlers: 2 to come, 1 on your list");
  });

  it("that nobody more comes up, where that is so, and not that the next one is coming", () => {
    const sales = ["p1", "p2", "p3"].map((id) => sale(id, id, "ta", 200));
    const last = (reoffer_unsold: boolean) => at({ sales, unsold: ["p4"], rules: { reoffer_unsold } });
    expect([coming(last(true)), doneSaid(last(true))]).toEqual(["Next from the unsold players: 1 to come", null]);
    expect([coming(last(false)), doneSaid(last(false))]).toEqual(["Everybody has come up", "Everybody has come up"]);
    // Two teams of one: there is nobody to buy for.
    const full = at({ sales: [sale("p1", "Asha Rao", "ta", 200), sale("p2", "Bala Iyer", "tb", 200)], rules: { min_squad: 1, max_squad: 1 } });
    expect([coming(full), doneSaid(full)]).toEqual(["All squads are full", "All squads are full"]);
  });

  it("whom an owner bids for", () => {
    const { auction } = at({ teams: [team("ta", "Lions"), team("tb", "Tigers"), team("tc", "Bears")] });
    expect([yoursSaid(auction, ["ta"]), yoursSaid(auction, ["ta", "tc"])]).toEqual(["You bid for Lions", "You bid for Lions and Bears"]);
  });

  it("after the end, whose squad goes into the team from here, and who does it for the others", () => {
    const teams = [team("ta", "Lions"), team("tb", "Tigers"), team("tc", "Bears")];
    const over = { status: "finished" as const, teams, sales: [sale("p1", "Asha Rao", "ta", 900), sale("p2", "Bala Iyer", "tb", 0)] };
    const said = (runs: string[], mine: string[] = [], options: FixtureOptions = over, organiser = false) => fillOf(at(options, mine), { organiser, teams: runs.map((id) => ({ id })) });
    expect(said(["ta", "elsewhere"])).toEqual({ text: "The auction gave Lions 1 player. Put them into the team, ready for its matches. Nobody already in the squad is touched.", key: "Put my squad into the team" });
    expect(said(["ta", "tb"], ["ta"])).toEqual({ text: "The auction gave Lions and Tigers 2 players. Put them into the teams, ready for their matches. Nobody already in a squad is touched.", key: "Put my squads into the teams" });
    // An owner bid for it. That makes nobody of the team: the server would refuse them.
    expect(said([], ["ta"])).toEqual({ text: "Your squad goes into Lions once the organiser puts it in, or whoever runs the team.", key: null });
    // Nobody was bought, somebody only looks on, the organiser has a page of their own, or it is not over.
    expect([said(["tc"]), said([], ["tc"]), said(["elsewhere"]), said([]), said(["ta"], ["ta"], over, true), said(["ta"], [], { ...over, status: "paused" })]).toEqual(Array(6).fill(null));
    expect(fillOf(at(over, ["ta"]), undefined)).toBeNull();
  });

  it("where a player stands", () => {
    const options = { sales: [sale("p2", "Bala Iyer", "ta", 900), sale("p5", "Esha Nair", "tb", 0)], unsold: ["p3"], rules: { reoffer_unsold: true, reoffer_percent: 50 }, more: [player("p5", "Esha Nair")] };
    const where = (now: FixtureOptions) => ["p1", "p2", "p5", "p3", "p4", "left"].map((id) => plain(placeOf(player(id, id), at({ ...options, ...now })).said));
    expect(where({ lot: lot() })).toEqual([
      "Up now", "Lions, for 900 pts", "Tigers, placed without a bid", "Unsold so far. Can come back from 100 pts", "The bidding starts at 200 pts", "",
    ]);
    expect(where({ status: "finished" })).toEqual(["Not called", "Lions, for 900 pts", "Tigers, placed without a bid", "Unsold", "Not called", ""]);
    expect(["p1", "p2", "p3", "p4"].map((id) => placeOf(player(id, id), at({ ...options, lot: lot() })).gone)).toEqual([false, true, false, false]);
  });
});

describe("the lists of players", () => {
  const many = Array.from({ length: 12 }, (_, i) => player(`m${i}`, `Player ${i}`, i === 3 ? { role: "bowler" } : {}));
  /** `open`: what lies open; without it, as somebody finds the page who has just opened it. */
  const page = (options: FixtureOptions, { mine = OWNER, list = [] as string[], open, query = "" }: { mine?: string[]; list?: string[]; open?: Folds; query?: string } = {}) => {
    const of = at(options, mine);
    const lines = linesOf(of, new Set(list));
    return itemsOf(partsOf(of, false, lines.list.length), lines, of.status, open ?? foldsAtFirst(of.status), query);
  };
  /** Its lists: "To come 4 open", and below each its players. */
  const lists = (items: ReturnType<typeof page>) => items.flatMap((item) =>
    "fold" in item ? [`${item.title} ${item.count}${item.open ? " open" : ""}${item.search ? ", search" : ""}`] : "line" in item ? [item.line.player.name] : "nobody" in item ? [item.nobody] : []);
  const [closed, opened] = [{ to_come: false }, { to_come: true }];

  it("lie open before the start, and are one line each for who comes later", () => {
    const before = lists(page({ status: "setup", more: many }, { list: ["m3"] }));
    expect(before.slice(0, 3)).toEqual(["My list 1", "To come 16 open, search", "Asha Rao"]);
    expect(before).toHaveLength(2 + 16);
    expect(lists(page({ lot: lot(), more: many, unsold: ["p4"] }))).toEqual(["My list 0 open", "To come 14", "Unsold 1"]);
    expect(lists(page({ status: "finished", unsold: ["p4"] }))).toEqual(["Not called 3", "Unsold 1"]);
  });

  it("do not go from under who reads them, as the auction starts or one more is in them", () => {
    const start = foldsAtFirst("setup");
    expect(lists(page({ more: many }, { open: start }))).toHaveLength(2 + 16);
    const unsold = ["p1", "p2", "p3", "p4", ...many.slice(0, 4).map(({ id }) => id)];
    for (const out of [unsold, [...unsold, "m4"]]) {
      expect(lists(page({ more: many, unsold: out }, { open: { ...closed, unsold: true } }))).toHaveLength(3 + out.length);
    }
  });

  it("show whom they want while it runs, if that is no long way to the teams", () => {
    const list = many.map(({ id }) => id);
    expect(lists(page({ lot: lot(), more: many }, { list }))).toEqual(["My list 12", "To come 15"]);
    expect(lists(page({ lot: lot(), more: many }, { list: list.slice(0, 2) }))).toEqual(["My list 2 open", "Player 0", "Player 1", "To come 15"]);
    expect(lists(page({ lot: lot(), more: many }, { list: list.slice(0, 2), open: { list: false } }))).toEqual(["My list 2", "To come 15"]);
  });

  it("are searched by name and by what somebody plays", () => {
    const found = (query: string) => lists(page({ lot: lot(), more: many }, { open: opened, query })).slice(2);
    expect(found(" player 1")).toEqual(["Player 1", "Player 10", "Player 11"]);
    expect(found("bowl")).toEqual(["Player 3"]);
    expect(found("nobody")).toEqual(['Nobody to come for "nobody"']);
    // So few need no search, but it does not go while something stands in it.
    expect(lists(page({ lot: lot() }, { open: opened }))[1]).toBe("To come 3 open");
    expect(lists(page({ lot: lot() }, { open: opened, query: "bala" })).slice(1)).toEqual(["To come 3 open, search", "Bala Iyer"]);
  });

  it("have one end each, for the corners of the card", () => {
    const rows = page({ lot: lot() }, { open: opened }).flatMap((item) => ("line" in item ? [[item.first, item.last]] : []));
    expect(rows).toEqual([[true, false], [false, false], [false, true]]);
  });

  it("their own list says what became of each, those still to be had first", () => {
    const of = at({ lot: lot(), sales: [sale("p2", "Bala Iyer", "tb", 900)], unsold: ["p3"], rules: { reoffer_unsold: true, reoffer_percent: 50 } }, OWNER);
    const { list } = linesOf(of, new Set(["p1", "p2", "p3", "p4"]));
    expect(list.map((line) => [line.player.name, line.note, line.end, line.gone])).toEqual([
      ["Asha Rao", "Up now", null, false],
      ["Dev Patel", "No matches on OpenScorer yet", null, false],
      ["Chetan Shah", "Unsold so far", "100", false],
      ["Bala Iyer", "Went to Tigers", "900", true],
    ]);
    expect(new Set(list.map((line) => line.player.id)).size).toBe(4);
  });

  it("say what somebody plays and has done", () => {
    const stats = auctionData().pool!.players[0]!.stats;
    const more = [player("p5", "Esha Nair", { role: "bowler", stats })];
    const [line] = linesOf(at({ lot: lot(), more }), NOBODY).to_come.slice(-1);
    expect(line!.note).toMatch(/^Bowler · \d+ matches · \d+ runs/);
  });

  it("say where the bidding starts only if not all start alike", () => {
    const ends = (options: FixtureOptions) => linesOf(at(options), NOBODY).to_come.map((line) => line.end);
    expect(ends({ lot: lot() })).toEqual([null, null, null]);
    const more = [player("p5", "Esha Nair", { base_price: 500 })];
    expect(ends({ lot: lot(), more })).toEqual(["200", "200", "200", "500"]);
    expect(ends({ status: "finished", more })).toEqual([null, null, null, null, null]);
  });
});

describe("an open sheet", () => {
  const opened = (id: string): Open => ({ player: player(id, id), up: null, shown: true });
  const up = (seq: number, player_id = "p1") => lot({ seq, player_id });
  const after = (open: Open | null, ...lots: Parameters<typeof stillOpen>[1][]) => lots.reduce((now, l) => stillOpen(now, l), open);

  it("of who is up goes with them, also when they came up under it", () => {
    expect(after(opened("p1"), up(1), up(1))).toEqual({ ...opened("p1"), up: 1 });
    expect(after(opened("p1"), up(1), null)?.shown).toBe(false);
    expect(after(opened("p1"), null, up(4), up(5, "p2"))?.shown).toBe(false);
    // Unsold, and drawn again at once.
    expect(after(opened("p1"), up(1), up(2))?.shown).toBe(false);
  });

  it("of anybody else stays, whoever comes and goes", () => {
    const open = opened("p4");
    expect(after(open, up(1), null, up(2, "p2"))).toBe(open);
  });

  it("once closed does not open again by itself, and still knows whom it was about", () => {
    const closed = after(opened("p1"), up(1), null, up(2), up(3, "p2"));
    expect(closed).toEqual({ player: player("p1", "p1"), up: 1, shown: false });
    expect(after(null, up(1))).toBeNull();
  });
});

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fresh, heard, net, phone, sent } from "./__fixtures__/setup-phone";

const open = (of?: Parameters<typeof phone>[1]) => phone("rules", of);
const category = (id: string, name: string, base_price = 200) => ({ id, name, base_price, max_per_team: null });
const THREE = [category("a", "Captains", 500), category("b", "Juniors"), category("c", "Keepers")];

beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });

describe("a rule", () => {
  it("is changed by itself, and stands there from the server's yes on, before the documents bring it", async () => {
    net.news = 2_000;
    const p = await open();
    expect(p.says("rule-purse")).toContain("10,000 pts");
    p.tap("rule-purse");
    p.type("purse", "25000");
    expect(p.says("sheet")).toContain("25,000 pts");
    p.tap("save-rule");
    expect(p.takes("save-rule")).toBe(false);
    await p.pass(300);
    expect(sent).toEqual([{ purse: 25_000 }]);
    expect(p.says("sheet")).toBeNull();
    await p.pass(3_000, () => expect(p.says("rule-purse")).toContain("25,000 pts"));
    expect((await p.rules()).purse).toBe(25_000);
  });

  it("stands there at once also where somebody else changed another one before", async () => {
    const p = await open();
    await p.other({ base_price: 300 });
    net.news = 2_000;
    p.tap("rule-purse");
    p.type("purse", "25000");
    p.tap("save-rule");
    await p.pass(300);
    expect([p.says("rule-purse"), p.says("rule-base_price")]).toEqual([expect.stringContaining("25,000 pts"), expect.stringContaining("300 pts")]);
  });

  it("goes nowhere while something is wrong with it, which is said at its field", async () => {
    const p = await open();
    p.tap("rule-purse");
    p.type("purse", "500");
    expect(p.says("sheet")).not.toContain("cannot fill their squads");
    p.tap("save-rule");
    expect(p.says("sheet")).toContain("Teams cannot fill their squads");
    p.type("purse", "");
    expect(p.says("sheet")).toContain("The purse is a whole amount above 0");
    await p.pass(300);
    expect(sent).toEqual([]);
  });

  it("left as it was is closed, and nothing is sent", async () => {
    const p = await open();
    p.tap("rule-base_price");
    p.tap("save-rule");
    expect(p.says("sheet")).toBeNull();
    expect(sent).toEqual([]);
  });

  it("stays as it is being typed when somebody else changes it, and when there is no network", async () => {
    const p = await open();
    p.tap("rule-purse");
    p.type("purse", "25000");
    await p.other({ purse: 12_000 });
    expect(p.says("rule-purse")).toContain("12,000 pts");
    net.down = true;
    p.tap("save-rule");
    await p.pass(300);
    expect(heard.toasts).toEqual(["Could not reach the server. Try again."]);
    expect(p.value("purse")).toBe("25000");
    net.down = false;
    p.tap("save-rule");
    await p.pass(300);
    expect(p.says("rule-purse")).toContain("25,000 pts");
  });

  it("is saved with the keyboard's own key too, once", async () => {
    const p = await open();
    p.tap("rule-purse");
    p.type("purse", "0");
    p.enter("purse");
    expect(p.says("sheet")).toContain("The purse is a whole amount above 0");
    p.type("purse", "25000");
    p.enter("purse");
    p.enter("purse");
    await p.pass(600);
    expect(sent).toEqual([{ purse: 25_000 }]);
    expect(p.says("sheet")).toBeNull();
  });

  it("begins with what is there each time its sheet is opened", async () => {
    const p = await open();
    p.tap("rule-purse");
    p.type("purse", "0");
    p.tap("save-rule");
    expect(p.says("sheet")).toContain("The purse is a whole amount above 0");
    p.tap("close-sheet");
    p.tap("rule-purse");
    expect(p.value("purse")).toBe("10000");
    p.type("purse", "");
    expect(p.says("sheet")).not.toContain("The purse is a whole amount above 0");
  });

  it("typed anew while the last one is on its way stays: the late answer closes only the sheet it was sent from", async () => {
    net.answer = 1_000;
    const p = await open();
    p.tap("rule-purse");
    p.type("purse", "25000");
    p.tap("save-rule");
    await p.pass(100);
    p.tap("close-sheet");
    p.tap("rule-purse");
    p.type("purse", "30000");
    await p.pass(1_500);
    expect(p.value("purse")).toBe("30000");
    p.tap("save-rule");
    await p.pass(1_500);
    expect(p.says("sheet")).toBeNull();
    expect(p.says("rule-purse")).toContain("30,000 pts");
  });

  it("is sent once for two quick taps", async () => {
    const p = await open();
    p.tap("rule-purse");
    p.type("purse", "25000");
    p.twice("save-rule");
    await p.pass(600);
    expect(sent).toEqual([{ purse: 25_000 }]);
  });

  it("is saved while the answer about another tournament's auction is still to come", async () => {
    const first = await open();
    Object.assign(net, { lost: true, answer: 3_000 });
    first.tap("rule-reoffer_unsold");
    await first.pass(100);
    first.leave();
    Object.assign(net, { lost: false, answer: 150 });
    const p = await open({ at: { id: "t2" } });
    p.tap("rule-purse");
    p.type("purse", "25000");
    p.tap("save-rule");
    await p.pass(600);
    expect(p.says("sheet")).toBeNull();
    expect((await p.rules()).purse).toBe(25_000);
    await p.pass(3_000);
  });

  it("refused by the server says so in its words", async () => {
    const p = await open({ players: 3, done: [{ type: "start" }, { type: "next", player_id: "p1" }, { type: "bid", team_id: "lions", amount: 5_000 }, { type: "sell" }] });
    p.tap("rule-purse");
    p.type("purse", "4000");
    p.tap("save-rule");
    await p.pass(300);
    expect(heard.toasts).toEqual(["Lions has already spent more than this purse"]);
    expect(p.value("purse")).toBe("4000");
  });
});

describe("with a player on the block", () => {
  it("everything can be read, nothing changed, and it says what to do first", async () => {
    const p = await open({ players: 3, done: [{ type: "start" }] });
    p.tap("rule-squads");
    p.tap("One player more in the largest squad");
    await p.command({ type: "next", player_id: "p1" });
    // What was being changed waits.
    expect(p.says("sheet")).toContain("for 3 to 6 players");
    expect(p.says("sheet")).toContain("Sell or pass the player on the block, then change the rules");
    expect(p.takes("save-rule")).toBe(false);
    expect(p.says("rule-purse")).toContain("10,000 pts");
    for (const row of ["rule-purse", "rule-order", "rule-reoffer_unsold", "rule-owner_bidding"]) expect(p.takes(row)).toBe(false);
    await p.command({ type: "unsold" });
    p.tap("save-rule");
    await p.pass(300);
    expect(p.says("rule-squads")).toContain("3 to 6 players");
  });

  it("the keyboard's own key saves nothing either", async () => {
    const p = await open({ players: 3, done: [{ type: "start" }] });
    p.tap("rule-purse");
    p.type("purse", "25000");
    await p.command({ type: "next", player_id: "p1" });
    p.enter("purse");
    await p.pass(300);
    expect([sent, heard.toasts, p.value("purse")]).toEqual([[], [], "25000"]);
  });

  it("the way there is a tap away", async () => {
    const p = await open({ players: 3, done: [{ type: "start" }, { type: "next", player_id: "p1" }] });
    p.tap("why-not");
    expect(heard.went).toEqual(["/tournaments/t1/auction/run"]);
  });
});

describe("a switch", () => {
  it("turns at once, two of them one after the other, and neither is seen to turn back", async () => {
    net.news = 400;
    const p = await open();
    expect([p.on("rule-reoffer_unsold"), p.on("rule-owner_bidding")]).toEqual([true, false]);
    p.tap("rule-reoffer_unsold");
    p.tap("rule-owner_bidding");
    const turned = () => expect([p.on("rule-reoffer_unsold"), p.on("rule-owner_bidding")]).toEqual([false, true]);
    turned();
    await p.pass(1_500, turned);
    expect(sent).toEqual([{ reoffer_unsold: false }, { owner_bidding: true }]);
    expect(await p.rules()).toMatchObject({ reoffer_unsold: false, owner_bidding: true });
    // At which part of their price nobody comes up again now.
    expect(p.says("rule-reoffer_percent")).toBeNull();
  });

  it("turns back when it did not arrive, and it is said why", async () => {
    net.down = true;
    const p = await open();
    p.tap("rule-owner_bidding");
    expect(p.on("rule-owner_bidding")).toBe(true);
    await p.pass(300);
    expect(p.on("rule-owner_bidding")).toBe(false);
    expect(heard.toasts).toEqual(["Could not reach the server. Try again."]);
  });

  it("turns while another page of the tournament is sending something of its own", async () => {
    const { once } = await import("../../../mobile/src/data/under-way");
    const p = await open();
    // As the squads go into the teams, from the auctioneer's page below.
    const squads = once("t1", "copy", () => new Promise((done) => setTimeout(done, 5_000)));
    p.tap("rule-reoffer_unsold");
    await p.pass(600);
    expect(sent).toEqual([{ reoffer_unsold: false }]);
    expect(p.on("rule-reoffer_unsold")).toBe(false);
    await p.pass(5_000);
    await squads;
  });

  it("of the owners, turned by mistake and back again, brings back their seconds", async () => {
    const p = await open({ rules: { owner_bidding: true, timer_seconds: 20, auto_close: true } });
    p.tap("rule-owner_bidding");
    await p.pass(600);
    expect(p.says("rule-timer_seconds")).toBeNull();
    p.tap("rule-owner_bidding");
    await p.pass(600);
    expect(await p.rules()).toMatchObject({ owner_bidding: true, timer_seconds: 20, auto_close: true });
  });
});

describe("bids from phones", () => {
  it("ask for what they need: an owner for each team, the seconds, and only then whether it sells by itself", async () => {
    const p = await open();
    expect([p.says("name-owners"), p.says("rule-timer_seconds")]).toEqual([null, null]);
    p.tap("rule-owner_bidding");
    expect(p.says("name-owners")).toContain("0 of 2 teams have an owner signed in");
    p.tap("name-owners");
    expect(heard.went).toEqual(["/tournaments/t1/auction/teams"]);
    expect(p.says("rule-auto_close")).toBeNull();
    await p.pass(600);
    p.tap("rule-timer_seconds");
    p.tap("tile-15");
    p.tap("save-rule");
    await p.pass(600);
    expect(p.says("rule-timer_seconds")).toContain("15 seconds");
    p.tap("rule-auto_close");
    await p.pass(600);
    expect((await p.rules()).auto_close).toBe(true);
    await p.teams(["lions", "tigers"].map((id) => ({ id, owners: [{ id: "u", name: "Asha" }] })));
    expect(p.says("name-owners")).toBeNull();
  });

  it("take another number than the usual ones, also one on its way past a usual one", async () => {
    const p = await open({ rules: { owner_bidding: true } });
    p.tap("rule-timer_seconds");
    for (const text of ["1", "10", "100"]) p.type("timer_seconds", text);
    expect(p.value("timer_seconds")).toBe("100");
    expect(p.on("tile-10")).toBe(false);
    p.tap("tile-30");
    expect(p.value("timer_seconds")).toBe("");
    p.type("timer_seconds", "4");
    p.tap("save-rule");
    expect(p.says("sheet")).toContain("The clock runs between 5 and 300 seconds");
    p.type("timer_seconds", "45");
    p.tap("save-rule");
    await p.pass(300);
    expect(sent).toEqual([{ timer_seconds: 45 }]);
  });
});

describe("the seconds for each bid, while somebody else changes them", () => {
  it("are the ones there are now, where nothing was typed", async () => {
    const p = await open({ rules: { owner_bidding: true, timer_seconds: 45 } });
    p.tap("rule-timer_seconds");
    expect(p.value("timer_seconds")).toBe("45");
    await p.other({ timer_seconds: 60 });
    expect(p.value("timer_seconds")).toBe("60");
    await p.other({ timer_seconds: 15 });
    expect([p.value("timer_seconds"), p.on("tile-15")]).toEqual(["", true]);
    await p.other({ timer_seconds: 90 });
    expect([p.value("timer_seconds"), p.on("tile-15")]).toEqual(["90", false]);
  });

  it("stay as they are being typed", async () => {
    const p = await open({ rules: { owner_bidding: true } });
    p.tap("rule-timer_seconds");
    p.type("timer_seconds", "10");
    await p.other({ timer_seconds: 60 });
    expect([p.value("timer_seconds"), p.on("tile-10")]).toEqual(["10", false]);
  });

  it("are not saved once the owners do not bid from their phones any more, which is said", async () => {
    const p = await open({ rules: { owner_bidding: true } });
    p.tap("rule-timer_seconds");
    p.tap("tile-15");
    await p.other({ owner_bidding: false });
    p.tap("save-rule");
    expect(p.says("sheet")).toContain("Owners no longer bid from their phones. Turn that on first");
    await p.pass(600);
    expect(sent).toEqual([]);
    await p.other({ owner_bidding: true });
    p.tap("save-rule");
    await p.pass(600);
    expect(p.says("rule-timer_seconds")).toContain("15 seconds");
  });
});

describe("how much a bid adds", () => {
  it("is one step, or bigger ones at higher prices, with the first bids one gets", async () => {
    const p = await open();
    p.tap("rule-increments");
    expect(p.says("sheet")).toContain("200 → 300 → 400 → …");
    p.tap("steps-bigger");
    expect(p.value("from-1")).toBe("1000");
    p.type("from-2", "900");
    // What was chosen before is chosen: nothing begins again.
    p.tap("steps-bigger");
    expect(p.value("from-2")).toBe("900");
    p.tap("save-rule");
    expect(p.says("sheet")).toContain("Must be more than 1,000, where the level before starts");
    expect(p.field()).toBe("from-2");
    p.tap("Remove the step from 900");
    p.tap("Add a step");
    expect([p.value("from-2"), p.value("adds-2")]).toEqual(["2000", "400"]);
    p.tap("save-rule");
    await p.pass(300);
    expect(sent).toEqual([{ increments: [{ from: 0, step: 100 }, { from: 1_000, step: 200 }, { from: 2_000, step: 400 }] }]);
    expect(p.says("rule-increments")).toContain("100 pts below 1,000 pts, 200 pts from 1,000 pts and 400 pts from 2,000 pts");
    p.tap("rule-increments");
    p.tap("steps-same");
    p.tap("save-rule");
    await p.pass(300);
    expect(p.says("rule-increments")).toContain("How much a bid adds 100 pts");
  });

  it("has six steps at most", async () => {
    const p = await open();
    p.tap("rule-increments");
    p.tap("steps-bigger");
    for (let n = 3; n < 6; n++) p.tap("Add a step");
    expect([p.value("from-5"), p.says("Add a step")]).toEqual([expect.any(String), null]);
  });
});

it("each field and key of the same name says to who cannot see it which one it is", async () => {
  const p = await open();
  p.tap("rule-increments");
  expect(p.called("adds-0")).toBe("Each bid adds (points)");
  p.tap("steps-bigger");
  expect(["from-0", "adds-0", "from-1", "adds-1"].map(p.called)).toEqual(["From, step 1", "Adds, step 1", "From, step 2", "Adds, step 2"]);
  p.tap("close-sheet");
  p.tap("rule-squads");
  for (const squad of ["smallest", "largest"]) for (const way of ["less", "more"]) expect(p.takes(`One player ${way} in the ${squad} squad`)).toBe(true);
});

describe("who comes next", () => {
  it("is category by category in an order that is moved with keys, each move said to who cannot see it", async () => {
    const p = await open({ rules: { categories: THREE } });
    p.tap("rule-order");
    p.tap("order-category");
    expect(["Move Captains up", "Move Captains down", "Move Keepers up", "Move Keepers down"].map(p.takes)).toEqual([false, true, true, false]);
    p.tap("Move Keepers up");
    p.tap("Move Captains down");
    expect(heard.spoken).toEqual(["Keepers is number 2 of 3", "Captains is number 2 of 3"]);
    // Another organiser adds one meanwhile: it is last, and stays.
    await p.other({ category: { name: "Openers", base_price: 200 } });
    p.tap("save-rule");
    await p.pass(600);
    expect(sent).toEqual([{ order: "category", category_order: ["c", "a", "b"] }]);
    expect(p.says("rule-order")).toContain("Category by category: Keepers, then Captains, then Juniors, then Openers");
  });

  it("leads to the categories where there are none", async () => {
    const p = await open();
    p.tap("rule-order");
    p.tap("order-category");
    expect(p.says("sheet")).toBeNull();
    expect(heard.went).toEqual(["/tournaments/t1/auction/categories"]);
  });
});

describe("the other rules", () => {
  it("each have a sheet with their own field", async () => {
    const p = await open();
    p.tap("rule-unit");
    expect(p.value("currency")).toBeUndefined();
    p.tap("unit-money");
    expect(p.value("currency")).toBe("₹");
    p.type("currency", "Rs");
    expect(p.says("unit-money")).toContain("The purse is Rs10,000");
    p.type("currency", "₹");
    p.tap("save-rule");
    await p.pass(600);
    p.tap("rule-reoffer_percent");
    p.tap("tile-75");
    expect(p.says("sheet")).toContain("A player who starts at ₹200 starts again at ₹150.");
    p.tap("save-rule");
    await p.pass(600);
    p.tap("rule-squads");
    // The smallest takes the largest along.
    for (let i = 0; i < 3; i++) p.tap("One player more in the smallest squad");
    expect(p.says("sheet")).toContain("for 6 players");
    p.tap("save-rule");
    await p.pass(600);
    expect(sent).toEqual([{ unit: "money", currency: "₹" }, { reoffer_percent: 75 }, { min_squad: 6, max_squad: 6 }]);
    expect(p.says("rule-squads")).toContain("6 players");
  });

  it("have the categories below them, on a page of their own", async () => {
    const p = await open();
    p.tap("part-categories");
    expect(heard.went).toEqual(["/tournaments/t1/auction/categories"]);
  });

  it("say at once when the purse no longer fills the squads", async () => {
    const p = await open({ rules: { purse: 800 } });
    p.tap("rule-squads");
    expect(p.says("sheet")).toContain("The most it can bid for its first player is 400 pts");
    p.tap("One player more in the smallest squad");
    expect(p.says("sheet")).not.toContain("cannot fill");
    p.tap("One player more in the smallest squad");
    expect(p.says("sheet")).toContain("Teams cannot fill their squads: 5 players at 200 pts each is 1,000 pts");
  });
});

it("once the auction is over the rules are there to be read", async () => {
  const p = await open({ players: 1, done: [{ type: "start" }, { type: "finish" }] });
  expect(p.says("why-not")).toContain("The auction is over. Open it again to change its rules");
  expect(p.says("rule-purse")).toContain("10,000 pts");
  expect(p.takes("rule-purse")).toBe(false);
});

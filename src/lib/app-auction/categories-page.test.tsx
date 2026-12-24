// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fresh, guard, heard, net, phone, sent } from "./__fixtures__/setup-phone";

const category = (id: string, name: string, base_price = 200, max_per_team: number | null = null) => ({ id, name, base_price, max_per_team });
const TWO = [category("a", "Captains", 500, 2), category("b", "Juniors")];
type Of = Parameters<typeof phone>[1];
const list = (of?: Of) => phone("categories", { rules: { categories: TWO }, ...of });
/** The page of one of them, or the one to choose its players on. */
const one = (id: string, of?: Of, page = "category") => phone(page, { rules: { categories: TWO }, players: 4, at: { category: id }, ...of });

beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });

describe("the categories", () => {
  it("say what each is, and one that is added stands there from the server's yes on", async () => {
    net.news = 1_000;
    const p = await list({ players: 1 });
    await p.put(["p1"], "a");
    expect(p.says("category-Captains")).toContain("from 500 pts · at most 2 a team · 1 player");
    p.tap("add-category");
    p.tap("save-category");
    expect(p.says("sheet")).toContain("Give each category a name");
    expect(p.field()).toBe("category-name");
    p.type("category-name", "Keepers");
    p.enter("category-name");
    expect(p.field()).toBe("category-base_price");
    p.type("category-base_price", "300");
    // A second tap makes no second one.
    p.twice("save-category");
    await p.pass(300);
    expect(sent).toEqual([{ category: { id: "", name: "Keepers", base_price: 300, max_per_team: null } }]);
    expect(p.says("sheet")).toBeNull();
    expect(p.says("category-Keepers")).toContain("from 300 pts · nobody in it yet");
    // Its page needs the name the server gave it.
    expect(p.takes("category-Keepers")).toBe(false);
    await p.pass(1_000);
    p.tap("category-Keepers");
    expect(heard.went).toEqual([`/tournaments/t1/auction/category?category=${(await p.rules()).categories[2]!.id}`]);
  });

  it("take the next one while the last is on its way: the late answer leaves what is typed", async () => {
    net.answer = 1_000;
    const p = await list();
    p.tap("add-category");
    p.type("category-name", "Keepers");
    p.tap("save-category");
    await p.pass(100);
    p.tap("close-sheet");
    p.tap("add-category");
    p.type("category-name", "Openers");
    await p.pass(1_500);
    expect(p.value("category-name")).toBe("Openers");
    p.tap("save-category");
    await p.pass(1_500);
    expect((await p.rules()).categories.map((c) => c.name)).toEqual(["Captains", "Juniors", "Keepers", "Openers"]);
    expect(p.says("sheet")).toBeNull();
  });

  it("hold one whose answer was lost: saved again it is there, and no second one of its name", async () => {
    net.lost = true;
    const p = await list();
    p.tap("add-category");
    p.type("category-name", "Keepers");
    p.type("category-base_price", "300");
    p.tap("save-category");
    await p.pass(600);
    expect(heard.toasts).toEqual(["Could not reach the server. Try again."]);
    expect(p.says("category-Keepers")).toContain("from 300 pts");
    // What is typed is still there, and nothing is wrong with it.
    expect(p.value("category-name")).toBe("Keepers");
    net.lost = false;
    p.tap("save-category");
    expect(p.says("sheet")).toBeNull();
    await p.pass(600);
    expect(sent).toHaveLength(1);
    // Of the same name but not the same: that is a mistake.
    p.tap("add-category");
    p.type("category-name", "keepers");
    p.type("category-base_price", "400");
    p.tap("save-category");
    expect(p.says("sheet")).toContain("Use each category name once");
  });

  it("find nothing wrong with one that is just being added, also where the news of it comes first", async () => {
    Object.assign(net, { news: 25, answer: 500 });
    const p = await list();
    p.tap("add-category");
    p.tap("save-category");
    expect(p.says("sheet")).toContain("Give each category a name");
    p.type("category-name", "Keepers");
    p.tap("save-category");
    await p.pass(1_000, () => expect(p.says("sheet") ?? "").not.toContain("Use each category name once"));
    expect(p.says("sheet")).toBeNull();
  });

  it("can be as many as there may be", async () => {
    const p = await list({ rules: { categories: Array.from({ length: 8 }, (_, i) => category(`c${i}`, `Group ${i}`)) } });
    expect(p.says("add-category")).toBeNull();
    expect(p.all()).toContain("There can be up to 8");
  });

  it("lead to the order they come up in, on this very page", async () => {
    const p = await list();
    expect(p.says("rule-order")).toContain("You choose");
    p.tap("rule-order");
    p.tap("order-category");
    p.tap("Move Juniors up");
    p.tap("save-rule");
    await p.pass(600);
    expect(p.says("rule-order")).toContain("Category by category: Juniors, then Captains");
  });

  it("wait for the player on the block, but can be looked into", async () => {
    const p = await list({ players: 4, done: [{ type: "start" }, { type: "next", player_id: "p1" }] });
    expect(p.says("why-not")).toContain("Sell or pass the player on the block, then change the categories");
    expect(p.takes("add-category")).toBe(false);
    expect(p.takes("rule-order")).toBe(false);
    p.tap("category-Captains");
    expect(heard.went).toEqual(["/tournaments/t1/auction/category?category=a"]);
  });
});

describe("one category", () => {
  it("is changed as it stands there: what is typed stays when somebody else changes it, and theirs is not put back", async () => {
    const p = await one("a");
    expect(p.says("category-rules")).toContain("Captains from 500 pts · at most 2 a team");
    p.tap("category-rules");
    p.type("category-name", "Icons");
    await p.other({ category: category("a", "Captains", 700, 2) });
    expect(p.says("category-rules")).toContain("from 700 pts");
    expect([p.value("category-name"), p.value("category-base_price")]).toEqual(["Icons", "700"]);
    p.type("category-max_per_team", "");
    p.tap("save-category");
    await p.pass(300);
    expect(sent).toEqual([{ category: { id: "a", name: "Icons", base_price: 700, max_per_team: null } }]);
    expect(p.says("category-rules")).toContain("Icons from 700 pts");
    expect(p.says("category-rules")).not.toContain("at most");
  });

  it("without which no team could fill its squad can neither be as dear as the others nor go, and it is said why", async () => {
    const p = await one("b", { rules: { base_price: 4_000, categories: [category("b", "Juniors")] } });
    p.tap("category-rules");
    p.type("category-base_price", "4000");
    p.tap("save-category");
    expect(p.says("sheet")).toContain("Teams cannot fill their squads: 3 players at 4,000 pts each is 12,000 pts");
    p.tap("close-sheet");
    p.tap("delete-category");
    expect(p.says("sheet")).toContain("Teams cannot fill their squads: 3 players at 4,000 pts each is 12,000 pts");
    expect(p.takes("delete-it")).toBe(false);
    expect(sent).toEqual([]);
  });

  it("left as it was is closed, and nothing is sent", async () => {
    const p = await one("a");
    p.tap("category-rules");
    p.type("category-name", " Captains ");
    p.tap("save-category");
    expect(p.says("sheet")).toBeNull();
    await p.pass(300);
    expect(sent).toEqual([]);
  });

  it("changed again while the last change is on its way keeps what is typed", async () => {
    net.answer = 1_000;
    const p = await one("a");
    p.tap("category-rules");
    p.type("category-name", "Icons");
    p.tap("save-category");
    await p.pass(100);
    p.tap("close-sheet");
    p.tap("category-rules");
    p.type("category-name", "Marquee");
    await p.pass(1_500);
    expect(p.value("category-name")).toBe("Marquee");
  });

  it("lets go of a player with a tap, two of them one after the other", async () => {
    // The documents come much later than the yes: nobody is back in between.
    net.news = 1_000;
    const p = await one("a");
    await p.put(["p1", "p2", "p3"], "a");
    p.twice("Take Player p1 out of Captains");
    p.tap("Take Player p3 out of Captains");
    // The keys are gone at once: something turns in their place.
    expect([p.says("Take Player p1 out of Captains"), p.says("Take Player p3 out of Captains")]).toEqual([null, null]);
    await p.pass(600);
    expect(sent).toEqual([[["p1"], null], [["p3"], null]]);
    expect([p.says("in-Player p1"), p.says("in-Player p2"), p.says("in-Player p3")]).toEqual([null, "Player p2", null]);
    // The last of them was a wrong key.
    expect(heard.toasts.at(-1)).toBe("Player p3 is out of Captains");
    heard.back!();
    await p.pass(600);
    expect(p.says("in-Player p3")).toBe("Player p3");
    expect(p.takes("Take Player p3 out of Captains")).toBe(true);
  });

  it("shows at once what somebody else does, also after \"Put back\" was tapped twice for two players", async () => {
    const p = await one("a");
    await p.put(["p1", "p2"], "a");
    for (const id of ["p1", "p2"]) {
      p.tap(`Take Player ${id} out of Captains`);
      await p.pass(600);
      const back = heard.back!;
      back();
      back();
      await p.pass(900);
      expect(p.says(`in-Player ${id}`)).toBe(`Player ${id}`);
    }
    await p.put(["p3"], "a");
    expect(p.says("in-Player p3")).toBe("Player p3");
  });

  it("lets go of who somebody else took out at the same moment as well", async () => {
    const p = await one("a");
    await p.put(["p1", "p2"], "a");
    await p.put(["p1", "p2"], null, false);
    p.tap("Take Player p1 out of Captains");
    await p.pass(600);
    expect([p.says("in-Player p1"), p.says("in-Player p2")]).toEqual([null, null]);
  });

  it("keeps the search while something is typed in it, also when no more than eight are left", async () => {
    const p = await one("a", { players: 9 });
    await p.put(Array.from({ length: 9 }, (_, i) => `p${i + 1}`), "a");
    // A keyboard puts a space after a word it knows.
    p.type("search", "p7 ");
    p.tap("Take Player p7 out of Captains");
    await p.pass(600);
    expect(p.all()).toContain("Nobody of this name is in it");
    p.type("search", "");
    expect(p.says("in-Player p1")).toBe("Player p1");
  });

  it("says when a player cannot be put back", async () => {
    const p = await one("a", { done: [{ type: "start" }] });
    await p.put(["p1"], "a");
    p.tap("Take Player p1 out of Captains");
    await p.pass(600);
    await p.unheard({ type: "next", player_id: "p1" });
    heard.back!();
    await p.pass(600);
    expect(heard.toasts).toEqual(["Player p1 is out of Captains", "Not moved: Player p1 (on the block)"]);
  });

  it("says of who went unsold last that Undo no longer brings them back once they are out", async () => {
    const p = await one("a");
    await p.put(["p1", "p2"], "a");
    for (const action of [{ type: "start" }, { type: "next", player_id: "p1" }, { type: "unsold" }] as const) await p.command(action);
    expect(p.says("in-Player p1")).toContain("If you take them out, Undo no longer brings them back");
    expect(p.whole("in-Player p1")).toBe(true);
    expect(p.says("in-Player p2")).toBe("Player p2");
    p.tap("Take Player p1 out of Captains");
    await p.pass(600);
    heard.back!();
    await p.pass(600);
    // It is so by now: there is nothing left to lose.
    expect(p.says("in-Player p1")).toBe("Player p1");
  });

  it("keeps who was bought in it, and says where they are", async () => {
    const p = await one("a", { done: [] });
    await p.put(["p1", "p2"], "a");
    for (const action of [{ type: "start" }, { type: "next", player_id: "p1" }, { type: "bid", team_id: "lions", amount: 500 }, { type: "sell" }, { type: "next", player_id: "p2" }] as const) await p.command(action);
    expect(p.says("in-Player p1")).toContain("In Lions");
    expect(p.says("in-Player p2")).toContain("On the block");
    expect(p.says("Take Player p1 out of Captains")).toBeNull();
    // Its rules wait for the player on the block, its players do not.
    expect(p.says("why-not")).toContain("Its players can be moved all the same");
    expect(p.takes("category-rules")).toBe(false);
    expect(p.takes("delete-category")).toBe(false);
    p.tap("put-players");
    expect(heard.went).toEqual(["/tournaments/t1/auction/category-players?category=a"]);
  });

  it("is deleted after one question, which says what becomes of its players", async () => {
    net.news = 1_000;
    const p = await one("a");
    await p.put(["p1", "p2"], "a");
    p.tap("delete-category");
    expect(p.says("sheet")).toContain("Its 2 players go to no category, and their bidding starts at the usual 200 pts");
    p.twice("delete-it");
    await p.pass(1_500, () => expect(p.all()).not.toContain("has been removed"));
    expect(sent).toEqual([{ without_category: "a" }]);
    expect(heard.went).toEqual(["back"]);
    expect(heard.toasts).toEqual(["Captains is deleted"]);
    expect((await p.pool()).every((player) => player.category_id === null)).toBe(true);
  });

  it("cannot be deleted once a player is up, which is said in the question itself", async () => {
    const p = await one("a", { done: [{ type: "start" }] });
    p.tap("delete-category");
    expect(p.takes("delete-it")).toBe(true);
    await p.command({ type: "next", player_id: "p1" });
    expect(p.says("sheet")).toContain("Sell or pass the player on the block, then change the categories");
    expect(p.takes("delete-it")).toBe(false);
  });

  it("being deleted stays there until the server's yes, also where the news of it comes first", async () => {
    Object.assign(net, { news: 25, answer: 1_000 });
    const p = await one("a");
    p.tap("delete-category");
    p.tap("delete-it");
    await p.pass(1_500, () => expect(p.all()).not.toContain("has been removed"));
    expect(heard.toasts).toEqual(["Captains is deleted"]);
    expect(heard.went).toEqual(["back"]);
  });

  it("deleted, but the answer to it lost, is gone all the same", async () => {
    Object.assign(net, { news: 25, lost: true });
    const p = await one("a");
    p.tap("delete-category");
    p.tap("delete-it");
    await p.pass(600);
    expect(heard.toasts).toEqual(["Could not reach the server. Try again."]);
    expect(p.all()).toContain("This category has been removed");
    expect(heard.went).toEqual([]);
  });

  it("is still there when there was no network to delete it", async () => {
    const p = await one("a");
    p.tap("delete-category");
    net.down = true;
    p.tap("delete-it");
    await p.pass(300);
    expect(heard.toasts).toEqual(["Could not reach the server. Try again."]);
    expect(p.takes("delete-it")).toBe(true);
    expect(p.says("category-rules")).toContain("Captains");
    expect(heard.went).toEqual([]);
  });

  it("deleted by somebody else says so, and leads to the others", async () => {
    const p = await one("a");
    p.tap("category-rules");
    await p.other({ without_category: "a" });
    expect(p.says("sheet")).toBeNull();
    expect(p.all()).toContain("This category has been removed");
    p.tap("See the categories");
    expect(heard.went).toEqual(["/tournaments/t1/auction/categories"]);
  });

  it("once the auction is over is there to be read", async () => {
    const p = await one("a", { done: [{ type: "start" }] });
    await p.put(["p1"], "a");
    await p.command({ type: "finish" });
    expect(p.says("in-Player p1")).not.toBeNull();
    expect([p.says("put-players"), p.says("Take Player p1 out of Captains"), p.takes("category-rules")]).toEqual([null, null, false]);
  });
});

describe("the players for a category", () => {
  const choose = (of?: Of) => one("a", { players: 10, ...of }, "category-players");

  it("are found, ticked, and put in it together", async () => {
    const p = await choose();
    await p.put(["p9"], "a");
    expect(p.takes("put-ticked")).toBe(false);
    p.type("search", "p7 ");
    expect(p.says("tick-Player p1")).toBeNull();
    p.tap("tick-Player p7");
    // On to the next name.
    expect(p.value("search")).toBe("");
    p.tap("tick-Player p2");
    p.tap("tick-Player p3");
    p.tap("tick-Player p3");
    expect(guard.held).toBe(true);
    expect(p.says("ticked")).toBe("Player p2, Player p7");
    expect(p.says("put-ticked")).toBe("Put 2 players in Captains");
    p.twice("put-ticked");
    await p.pass(600);
    expect(sent).toEqual([[["p2", "p7"], "a"]]);
    expect(guard.held).toBe(false);
    expect(heard.went).toEqual(["back"]);
    // Not how many are in it: it had one.
    expect(heard.toasts).toEqual(["2 players put in Captains"]);
  });

  it("can be all four hundred", async () => {
    const p = await choose({ players: 400 });
    p.tap("Tick all: In no category");
    expect(p.says("put-ticked")).toBe("Put 400 players in Captains");
    p.tap("put-ticked");
    await p.pass(600);
    expect(heard.toasts).toEqual(["400 players put in Captains"]);
    expect((await p.pool()).filter((player) => player.category_id === "a")).toHaveLength(400);
  });

  it("have to be put up first", async () => {
    const p = await choose({ players: 0 });
    expect(p.all()).toContain("No players are put up yet");
    p.tap("Add players");
    expect(heard.went).toEqual(["/tournaments/t1/auction/players"]);
  });

  it("can still be looked for when the list becomes a short one under what is typed", async () => {
    const p = await choose({ players: 9 });
    p.type("search", "p7");
    await p.drop("p1");
    expect(p.says("tick-Player p2")).toBeNull();
    p.type("search", "");
    expect(p.says("tick-Player p2")).not.toBeNull();
  });

  it("stand by name, not in the order they were put up", async () => {
    const p = await choose();
    expect(p.all()).toMatch(/Player p1 .*Player p2 .*Player p9 .*Player p10 /);
  });

  it("stand by name in it too", async () => {
    const p = await one("a");
    await p.put(["p1", "p2", "p3"], "a");
    expect(p.all()).toMatch(/Player p1 .*Player p2 .*Player p3 /);
  });

  it("can be all who are in none, or taken out of another", async () => {
    const p = await choose();
    await p.put(["p1", "p2"], "b");
    expect(p.says("tick-Player p1")).toContain("In Juniors now");
    p.tap("Tick all: In no category");
    expect(p.says("put-ticked")).toBe("Put 8 players in Captains");
    p.tap("tick-Player p1");
    expect(p.says("put-ticked")).toBe("Put 9 players in Captains");
    p.tap("Tick none: In no category");
    expect(p.says("put-ticked")).toBe("Put 1 player in Captains");
  });

  it("who is bought meanwhile is no longer among them, and says why", async () => {
    const p = await choose({ done: [{ type: "start" }] });
    p.tap("tick-Player p1");
    p.tap("tick-Player p2");
    for (const action of [{ type: "next", player_id: "p1" }, { type: "bid", team_id: "lions", amount: 200 }, { type: "sell" }] as const) await p.command(action);
    expect(p.says("put-ticked")).toBe("Put 1 player in Captains");
    expect(p.takes("tick-Player p1")).toBe(false);
    expect(p.says("tick-Player p1")).toContain("In Lions");
  });

  it("left where they were by the server are named", async () => {
    const p = await choose({ done: [{ type: "start" }] });
    p.tap("tick-Player p1");
    p.tap("tick-Player p2");
    await p.unheard({ type: "next", player_id: "p1" });
    p.tap("put-ticked");
    await p.pass(600);
    expect(heard.toasts).toEqual(["Not moved: Player p1 (on the block)", "1 player put in Captains"]);
    expect(heard.went).toEqual(["back"]);
  });

  it("put in it again after the answer got lost are in it, which is said", async () => {
    Object.assign(net, { lost: true, news: 5_000 });
    const p = await choose();
    p.tap("tick-Player p1");
    p.tap("tick-Player p2");
    p.tap("put-ticked");
    await p.pass(600);
    expect(heard.toasts).toEqual(["Could not reach the server. Try again."]);
    net.lost = false;
    p.tap("put-ticked");
    await p.pass(600);
    expect(heard.toasts.slice(1)).toEqual(["2 players put in Captains"]);
    expect(heard.went).toEqual(["back"]);
  });

  it("nobody of whom could be moved keep their page", async () => {
    const p = await choose({ done: [{ type: "start" }] });
    p.tap("tick-Player p1");
    await p.unheard({ type: "next", player_id: "p1" });
    p.tap("put-ticked");
    await p.pass(600);
    expect(heard.toasts).toEqual(["Not moved: Player p1 (on the block)"]);
    expect(heard.went).toEqual([]);
    expect(p.says("put-ticked")).toBe("Tick who goes in Captains");
    expect(p.says("tick-Player p1")).toBe("Player p1 On the block");
  });

  it("stay ticked when there is no network", async () => {
    const p = await choose();
    p.tap("tick-Player p4");
    net.down = true;
    p.tap("put-ticked");
    await p.pass(300);
    expect(heard.toasts).toEqual(["Could not reach the server. Try again."]);
    expect(p.says("put-ticked")).toBe("Put 1 player in Captains");
    expect(guard.held).toBe(true);
  });

  it("are not said to be on their way while it is somebody who is being taken out", async () => {
    const { once } = await import("../../../mobile/src/data/under-way");
    const p = await choose();
    // With a tap on the page before, and a slow line.
    const out = once("t1 rules", "out", () => new Promise((done) => setTimeout(done, 1_000)));
    await p.pass(100);
    expect(p.says("put-ticked")).toBe("Tick who goes in Captains");
    p.tap("tick-Player p1");
    expect([p.says("put-ticked"), p.takes("put-ticked")]).toEqual(["Put 1 player in Captains", false]);
    await p.pass(1_000);
    await out;
    p.tap("put-ticked");
    await p.pass(25);
    expect(p.says("put-ticked")).toBe("Putting them in");
    await p.pass(600);
    expect(heard.went).toEqual(["back"]);
  });

  it("are all in it already, which is said", async () => {
    const p = await choose({ players: 2 });
    await p.put(["p1", "p2"], "a");
    expect(p.says("put-ticked")).toBe("Nobody else can be put in it");
    expect(p.takes("put-ticked")).toBe(false);
  });

  it("are none of them in it, and all bought: nothing says that they are in it", async () => {
    const p = await choose({ players: 1, done: [{ type: "start" }, { type: "next", player_id: "p1" }, { type: "bid", team_id: "lions", amount: 200 }, { type: "sell" }] });
    expect(p.says("tick-Player p1")).toBe("Player p1 In Lions");
    expect(p.says("put-ticked")).toBe("Nobody else can be put in it");
  });

  it("cannot be moved any more once the auction is over", async () => {
    const p = await choose({ done: [{ type: "start" }] });
    p.tap("tick-Player p1");
    await p.command({ type: "finish" });
    expect(p.says("why-not")).toContain("The auction is over. Open it again to change its categories");
    expect(p.says("put-ticked")).toBeNull();
    expect(guard.held).toBe(false);
  });

  it("end Undo for who went unsold last, which is said before", async () => {
    const p = await choose({ done: [{ type: "start" }, { type: "next", player_id: "p1" }, { type: "unsold" }] });
    p.tap("tick-Player p2");
    expect(p.all()).not.toContain("Undo no longer");
    p.tap("tick-Player p1");
    expect(p.all()).toContain("After this, Undo no longer brings Player p1 back.");
  });
});

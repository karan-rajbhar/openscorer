// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { fresh, heard, net, phone, sent, tournament } from "./__fixtures__/setup-phone";

const { cleanup } = await import("@testing-library/react");

beforeEach(fresh);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const RUN = "/tournaments/t1/auction";
const FIRST = "Every team gets the same purse";
/** Of the auctioneer's page: the one large key, whichever it is just now. */
const KEYS = ["next-teams", "next-players", "start"];

describe("the auctioneer's page before the start", () => {
  it("has one large key, and it is always what comes next", async () => {
    const p = await phone("run", { teams: ["lions"] });
    const keys = () => KEYS.flatMap((id) => p.says(id) ?? []);
    expect(keys()).toEqual(["Choose the teams"]);
    p.tap("next-teams");
    // The teams to choose from are open at once: the same words twice would look as if nothing had happened.
    expect(heard.went).toEqual([`${RUN}/teams?choose=1`]);
    await p.take(["lions", "tigers"]);
    expect(keys()).toEqual(["Add the players"]);
    expect(p.all()).toContain(FIRST);
    p.tap("next-players");
    expect(heard.went.at(-1)).toBe(`${RUN}/players?add=1`);
    await p.putUp(6);
    expect(keys()).toEqual(["Start the auction"]);
    expect(p.all()).not.toContain(FIRST);
    p.tap("start");
    expect(p.says("sheet")).toContain("Start the auction?");
  });

  it("does not ask for players before it was read who is in", async () => {
    const p = await phone("run", { players: 6 });
    p.unread();
    expect(KEYS.map(p.says)).toEqual([null, null, null]);
    expect(p.all()).not.toContain("None yet");
    expect(p.all()).not.toContain(FIRST);
  });

  it("leads to each part from its row, what is to do first, and cuts none of their words", async () => {
    const p = await phone("run", { players: 6, rules: { owner_bidding: true } });
    const rows = ["step-players", "step-teams", "step-owners", "step-rules", "part-categories", "part-registration"];
    const places = rows.map((id) => p.all().indexOf(p.says(id)!));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(rows.filter((id) => !p.whole(id))).toEqual([]);
    for (const id of rows) p.tap(id);
    expect(heard.went).toEqual(["players", "teams", "teams", "rules", "categories", "registration"].map((part) => `${RUN}/${part}`));
  });

  it("says as it starts which team nobody else bids for", async () => {
    const p = await phone("run", { players: 6, rules: { owner_bidding: true } });
    await p.teams([{ id: "lions", owners: [{ id: "asha", name: "Asha Rao" }] }]);
    p.tap("start");
    expect(p.says("sheet")).toContain("Tigers has no owner signed in. You can bid for it yourself.");
  });
});

describe("before there is an auction", () => {
  const NONE = "This tournament has no player auction";
  const HOLD = "Hold an auction";

  it("whoever runs the tournament holds one where a link to it led, and is at its first step", async () => {
    const p = await phone("run", { none: true });
    expect(p.all()).toContain(NONE);
    p.twice(HOLD);
    // At once, and not when the server has answered.
    expect(p.all()).not.toContain(NONE);
    await p.pass(1_000);
    expect(p.says("next-players")).toBe("Add the players");
    expect([sent, heard.went]).toEqual([["hold one"], []]);
  });

  it("the page of one of its parts makes way for the one that says what comes next", async () => {
    const p = await phone("rules", { none: true });
    p.tap(HOLD);
    await p.pass(1_000);
    expect(heard.went).toEqual([`${RUN}/run`]);
  });

  it("none is offered while one is being taken away: the key would do nothing", async () => {
    // The news is here before the answer.
    Object.assign(net, { news: 50, answer: 400 });
    const p = await phone("run");
    p.tap("More");
    p.tap("auction-remove");
    p.tap("remove-auction");
    await p.pass(200);
    expect(p.says("start") ?? p.says("next-players")).toBeNull();
    expect(p.says(HOLD)).toBeNull();
    await p.pass(1_000);
    expect(heard.went).toEqual(["/tournaments/t1"]);
  });

  it("without a line it says so, and can be asked for again", async () => {
    const p = await phone("run", { none: true });
    net.down = true;
    p.tap(HOLD);
    await p.pass(1_000);
    expect(heard.toasts).toEqual([NETWORK_ERROR_MESSAGE]);
    net.down = false;
    p.tap(HOLD);
    await p.pass(1_000);
    expect(p.says("next-players")).toBe("Add the players");
  });
});

describe("a team of the tournament that is not in the auction", () => {
  const LEFT = "Tigers is in the tournament and does not take part.";

  it("is named beside the teams", async () => {
    const p = await phone("run", { teams: ["lions"], players: 6 });
    expect(p.says("step-teams")).toContain(LEFT);
    await p.take(["lions", "tigers"]);
    expect(p.says("step-teams")).toBe("Teams 2 teams");
  });

  it("is not looked for where the tournament cannot be read, and nothing is said of it", async () => {
    tournament.page = { isError: true };
    const p = await phone("run", { teams: ["lions"] });
    expect(p.all()).not.toContain("does not take part");
    expect(heard.toasts).toEqual([]);
  });

  it("is only named by a tournament that was read after the auction: before, it may have left since", async () => {
    // Of a tournament that knows the Tigers and the Bears, and not the Lions yet.
    tournament.of = ["tigers", "bears"];
    const p = await phone("run", { teams: ["lions"] });
    expect(tournament.reads).toBe(1);
    expect(p.all()).not.toContain("do not take part");
    tournament.page = { isFetchedAfterMount: true, isFetching: true };
    await p.hear();
    expect(p.all()).not.toContain("do not take part");
    tournament.page = { isFetchedAfterMount: true };
    await p.hear();
    expect(p.says("step-teams")).toContain("Tigers and Bears are in the tournament and do not take part.");
  });
});

describe("too few players for the squads", () => {
  const FEW = { players: 4, rules: { min_squad: 5, max_squad: 5 } };

  it("can be asked for less with one tap, which changes nothing else", async () => {
    const p = await phone("run", FEW);
    expect(p.all()).toContain("4 players for 2 teams is 2 each");
    expect(p.all()).toContain("The rules ask for at least 5 in a squad.");
    // Another organiser gives more money, and the news of it is not here yet.
    await p.other({ purse: 20_000 }, false);
    p.twice("ask-fewer");
    expect(p.takes("ask-fewer")).toBe(false);
    await p.pass(400);
    expect(sent).toEqual([{ min_squad: 2 }]);
    expect(heard.toasts).toEqual(["A squad needs at least 2 now"]);
    expect(await p.rules()).toMatchObject({ min_squad: 2, max_squad: 5, purse: 20_000 });
    expect(p.says("ask-fewer")).toBeNull();
    expect(p.says("step-players")).toContain("enough for every team's smallest squad");
  });

  it("is gone with the server's yes, before the auction is heard again", async () => {
    net.news = 2_000;
    const p = await phone("run", FEW);
    p.tap("ask-fewer");
    await p.pass(400);
    expect(p.says("ask-fewer")).toBeNull();
    expect(p.says("start")).toBe("Start the auction");
  });

  it("without a network stays as it is, and can be tried again", async () => {
    const p = await phone("run", FEW);
    net.down = true;
    p.tap("ask-fewer");
    await p.pass(400);
    expect(heard.toasts).toEqual([NETWORK_ERROR_MESSAGE]);
    expect(p.takes("ask-fewer")).toBe(true);
  });

  it("leads to more players, which is all there is to do with fewer than one for each team", async () => {
    const p = await phone("run", { ...FEW, players: 1 });
    expect(p.all()).toContain("1 player for 2 teams is not one each");
    expect(p.says("ask-fewer")).toBeNull();
    p.tap("more-players");
    expect(heard.went).toEqual([`${RUN}/players?add=1`]);
    // It holds nobody up.
    expect(p.says("start")).toBe("Start the auction");
  });
});

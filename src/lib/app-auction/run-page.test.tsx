// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { AIM_MS } from "~/lib/auction/aim";
import type { Actor, AuctionAction, AuctionCommand, AuctionOrder, AuctionRefusal, AuctionRules } from "~/lib/auction/types";
import { runsTeam } from "~/lib/claims/on-device";
import { next, owner, server, start, type Team } from "./__fixtures__/hall";
import { back, feels, parts, went } from "./__fixtures__/parts";

// The page needs a document. In a browser's environment its imports would be
// looked up before the test can stand in for them, and `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, fireEvent, render } = await import("@testing-library/react");

/** The four listeners, by their table, and the watch on the line. */
const ears = new Map<string, { next: (doc: unknown) => void; status?: (said: string) => void }>();
const line = { down: false, watchers: new Set<() => void>() };

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "chip", "choices", "dock", "field", "figures", "go", "keyboard-room", "list", "load-state", "press", "screen", "sheet", "states", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["bridge/haptics", "bridge/toast", "data/in-front", "data/list-query", "data/matches", "data/tournament", "files/file-list", "links/site-page", "matches/score-picture", "scoring/board-motion", "share/picture-view", "tournaments/send"].map((name) => `@/${name}`),
  `${APP}/src/data/tournament`, `${APP}/src/auction/server-clock`, "@tanstack/react-query",
  "~/app/tournaments/auction-actions", "~/lib/auth", "~/lib/firebase/client", "~/lib/hooks/useKeepConnectionWarm", "~/lib/hooks/useWakeLock",
]) vi.doMock(file, () => parts);
// The app has its own copies of these: its pages are drawn by the ones here.
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
vi.doMock("@/files/app-files", () => vi.importActual(`${APP}/src/files/app-files`));
vi.doMock("@/auction/run", () => vi.importActual(`${APP}/src/auction/run`));
vi.doMock("@/auction/when-there", () => vi.importActual(`${APP}/src/auction/when-there`));
vi.doMock("@/auction/organisers", () => vi.importActual(`${APP}/src/auction/organisers`));
vi.doMock(`${APP}/src/matches/line`, () => ({
  lineDown: () => line.down,
  watchLine: (changed: () => void) => { line.watchers.add(changed); return () => line.watchers.delete(changed); },
  cameThrough: () => undefined,
}));
vi.doMock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, table: string, _id: string, ear: { next: (doc: unknown) => void }) => { ears.set(table, ear); return () => ears.delete(table); },
}));

// Not for the type checker: what the page is made of is the app's, and has its own types there.
const { default: RunPage } = (await import("../../../mobile/src/app/tournaments/[id]/auction/run" as string)) as { default: ComponentType };

/** The auctioneer's page on a phone. The server takes 150 ms, and so does the news. */
async function phone(rules?: Partial<AuctionRules>, done?: AuctionAction[]) {
  const hall = server(rules, done);
  /** Every command that left the phone, in order. */
  const out: string[] = [];
  const tell = (only?: string) => { for (const [table, doc] of Object.entries(hall.docs())) if (!only || only === table) ears.get(table)?.next(doc); };
  /** What the server has by now reaches the page, or one document of it. */
  const hear = (only?: string) => act(async () => tell(only));
  // In small steps: the page is drawn as each of them ends.
  const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 25) await act(() => vi.advanceTimersByTimeAsync(Math.min(25, left))); };
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    const { command } = JSON.parse(init.body as string) as { command: AuctionCommand };
    out.push([command.type, "team_id" in command && command.team_id, "amount" in command && command.amount].filter(Boolean).join(" "));
    return new Promise((ok) => setTimeout(() => {
      let [status, body]: [number, unknown] = [200, { ok: true, status: "applied" }];
      try {
        hall.run(command);
      } catch (err) {
        [status, body] = [409, { error: { code: (err as AuctionRefusal).code, message: "" } }];
      }
      ok({ status, json: () => Promise.resolve(body) });
      setTimeout(tell, 150);
    }, 150));
  });
  const page = render(<RunPage />);
  act(() => ears.get("auction_live")!.status!("connected"));
  await hear();
  // A new page takes no tap for a moment.
  await pass(800);
  /**
   * The key of this name, or what stands there. Nothing is felt where the page
   * takes no tap. Android passes over a key that says it is off, and finds
   * only what is really there inside it: a view of no look of its own is not.
   */
  const under = (id: string) => {
    const key = page.queryByTestId(id) ?? page.getByText(id);
    if (key.closest("[data-rest]")) return page.container;
    return key.matches("[data-off]") ? (key.querySelector("[data-there]") ?? page.container) : key;
  };
  const down = (id: string) => { fireEvent.pointerDown(under(id)); };
  const lift = (id: string) => { fireEvent.click(under(id)); };
  return {
    out, pass, hear, hall, down, lift,
    tap: (id: string) => { down(id); lift(id); },
    type: (id: string, value: string) => { fireEvent.input(page.getByTestId(id), { target: { value } }); },
    value: (id: string) => (page.getByTestId(id) as HTMLInputElement).value,
    /** What it says; null: it is not there. */
    says: (id: string) => page.queryByTestId(id)?.textContent?.replace(/\u00a0/g, " ") ?? null,
    all: () => page.container.textContent!.replace(/\u00a0/g, " "),
    /** Somebody else does something, and the page hears of it. */
    other: async (action: AuctionAction, actor?: Actor) => { hall.other(action, actor); await hear(); },
    signal: (is: boolean) => act(() => { line.down = !is; line.watchers.forEach((changed) => changed()); }),
  };
}

const bid = (team_id: Team, amount: number): AuctionAction => ({ type: "bid", team_id, amount });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T18:00:00Z"));
  line.down = false;
  feels.length = 0;
  went.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("has Home ask from then on who says they are a player: whom an auction made is its organisers' to answer for", async () => {
  localStorage.clear();
  await phone({}, []);
  expect(runsTeam("org")).toBe(true);
});

it("from the set-up to the first bid the large keys alone lead", async () => {
  const p = await phone({}, []);
  expect(p.says("start")).toBe("Start the auction");
  p.tap("start");
  expect(p.says("sheet")).toContain("The teams are fixed from then on.");
  p.tap("do-start");
  await p.pass(1_500);
  expect([p.says("sheet"), p.says("draw")]).toEqual([null, "Draw the next player"]);
  p.tap("draw");
  await p.pass(1_500);
  expect(p.all()).toContain("Who bids 200 pts?");
  p.tap("team-Lions");
  await p.pass(1_000);
  expect(p.out).toEqual(["start", "next", "bid lions 200"]);
  expect(p.hall.live().lot).toMatchObject({ team_id: "lions", amount: 200 });
});

describe("another amount than the next step", () => {
  it("is still there, as it was typed, when the line has been away for a moment", async () => {
    const p = await phone();
    p.tap("amount-other");
    p.type("amount", "4500");
    p.signal(false);
    await p.pass(3_000);
    p.signal(true);
    expect(p.value("amount")).toBe("4500");
    p.tap("set-amount");
    expect(p.says("sheet")).toBeNull();
    expect(p.all()).toContain("Who bids 4,500 pts?");
  });

  it("goes with the player it was for, and no field opens by itself for the next", async () => {
    const p = await phone();
    p.tap("amount-other");
    await p.other({ type: "unsold" });
    expect(p.says("sheet")).toBeNull();
    await p.other(next("p2"));
    await p.pass(1_000);
    expect(p.says("sheet")).toBeNull();
  });

  it("is not taken just after somebody else's bid: another one stood there a moment ago", async () => {
    const p = await phone();
    p.tap("team-Lions");
    await p.pass(1_000);
    expect(p.says("amount-500")).not.toBeNull();
    await p.other(bid("tigers", 300), owner("tigers"));
    await p.pass(100);
    p.tap("amount-600");
    expect(feels.at(-1)).toBe("refused");
    expect(p.all()).toContain("Who bids 400 pts?");
    await p.pass(AIM_MS);
    p.tap("amount-600");
    expect(p.all()).toContain("Who bids 600 pts?");
  });

  it.each([100, 250, 350])("is taken %i ms after a bid tapped here, which moved it as well", async (ms) => {
    const p = await phone();
    p.tap("team-Lions");
    await p.pass(ms);
    p.tap("amount-500");
    p.tap("team-Tigers");
    await p.pass(1_000);
    expect(p.out).toEqual(["bid lions 200", "bid tigers 500"]);
  });

  it("is the one under the finger, where that was down before the bid came", async () => {
    const p = await phone();
    p.tap("team-Lions");
    await p.pass(1_000);
    p.down("amount-500");
    await p.other(bid("tigers", 300), owner("tigers"));
    p.lift("amount-500");
    expect(p.all()).toContain("Who bids 500 pts?");
  });
});

describe("Undo", () => {
  const BIDS = [start, next("p1"), bid("lions", 200), bid("tigers", 300), bid("bears", 400)];

  it.each([60, 150, 250, 390])("tapped again after %i ms, in the noise, takes one bid back, and the second is not felt", async (ms) => {
    const p = await phone({}, BIDS);
    p.tap("undo");
    await p.pass(ms);
    p.tap("undo");
    await p.pass(1_000);
    expect(p.out).toEqual(["undo"]);
    expect(feels).toEqual(["undo"]);
    expect(p.hall.live().lot).toMatchObject({ team_id: "tigers", amount: 300 });
  });

  it("tapped twice on purpose takes two back", async () => {
    const p = await phone({}, BIDS);
    p.tap("undo");
    await p.pass(500);
    p.tap("undo");
    await p.pass(1_000);
    expect(p.hall.live().lot).toMatchObject({ team_id: "lions", amount: 200 });
    expect(feels).toEqual(["undo", "undo"]);
  });

  it("goes through right after the wrong team, and tapped twice it takes nothing else", async () => {
    const p = await phone({}, BIDS);
    p.tap("team-Hawks");
    await p.pass(250);
    p.tap("undo");
    await p.pass(150);
    p.tap("undo");
    await p.pass(1_000);
    expect(p.hall.live().lot).toMatchObject({ team_id: "bears", amount: 400 });
  });

  it("of a sale that is on its way, tapped twice, leaves the bid it sold at", async () => {
    const p = await phone({}, BIDS);
    p.tap("sell");
    await p.pass(50);
    p.tap("undo");
    await p.pass(150);
    p.tap("undo");
    await p.pass(1_500);
    expect(p.out).toEqual(["sell", "undo"]);
    expect(p.hall.live().lot).toMatchObject({ team_id: "bears", amount: 400 });
  });
});

describe("a sheet that was open when the page under it changed", () => {
  it.each<[string, AuctionAction[]]>([
    ["taken back after the clock had closed it", [{ type: "unsold" }, { type: "undo" }]],
    ["gone on with after somebody's pause", [{ type: "pause" }, { type: "resume" }]],
  ])("stays closed when the same page comes back: %s", async (_, then) => {
    const p = await phone();
    p.tap("Player p1");
    expect(p.says("sheet")).toContain("Player p1");
    for (const action of then) {
      await p.other(action);
      expect(p.says("sheet")).toBeNull();
    }
    // Asked for, it opens again.
    await p.pass(1_000);
    p.tap("Player p1");
    expect(p.says("sheet")).toContain("Player p1");
  });

  it.each(["auction_live", "auctions"])("does not ask for the start again after \"Start over\", %s first", async (first) => {
    const p = await phone({}, []);
    p.tap("start");
    p.tap("do-start");
    await p.pass(1_000);
    expect(p.out).toEqual(["start"]);
    expect(p.says("sheet")).toBeNull();
    p.hall.over();
    await p.hear(first);
    expect(p.says("sheet")).toBeNull();
    await p.hear();
    expect(p.says("start")).not.toBeNull();
    expect(p.says("sheet")).toBeNull();
  });
});

describe("the group to draw from", () => {
  // Two of the four players in each.
  const categories = [{ id: "bat", name: "Batters", base_price: 200, max_per_team: null }, { id: "bowl", name: "Bowlers", base_price: 200, max_per_team: null }];

  it.each<[AuctionOrder, string]>([["category", "Draw from Batters"], ["random", "Draw the next player"], ["manual", "Draw the next player"]])("chosen here, is kept for the players after one brought up by name (order: %s)", async (order, before) => {
    const p = await phone({ order, categories }, [start]);
    expect(p.says("draw")).toBe(before);
    p.tap("choice-bowl");
    p.tap("next-Player p2");
    await p.pass(1_500);
    p.tap("unsold");
    await p.pass(1_500);
    expect(p.says("draw")).toBe("Draw from Bowlers");
    await p.other({ type: "pause" });
    await p.other({ type: "resume" });
    expect(p.says("draw")).toBe("Draw from Bowlers");
  });

  it("is the one this phone drew from last, whatever somebody else draws from", async () => {
    const p = await phone({ order: "random", categories }, [start]);
    p.tap("draw");
    await p.pass(1_500);
    p.tap("unsold");
    await p.pass(1_500);
    await p.other({ type: "next", from: "bowl" });
    await p.other({ type: "unsold" });
    expect(p.says("draw")).toBe("Draw the next player");
  });

  it("is through once everybody in it has come up, which is said once", async () => {
    const p = await phone({ order: "category", categories }, [start]);
    const nobody = async () => { p.tap("draw"); await p.pass(1_500); p.tap("unsold"); await p.pass(1_500); };
    p.tap("choice-bowl");
    await nobody();
    await nobody();
    expect(p.says("draw")).toBe("Draw from Batters");
    expect(p.all()).toContain("Everyone in Bowlers has come up");
    await nobody();
    expect(p.says("draw")).toBe("Draw from Batters");
    expect(p.all()).not.toContain("Everyone in Bowlers has come up");
  });

  it("no longer counts once the order is another", async () => {
    const p = await phone({ order: "random", categories }, [start]);
    p.tap("choice-bowl");
    expect(p.says("draw")).toBe("Draw from Bowlers");
    p.hall.rule({ order: "category" });
    await p.hear();
    expect(p.says("draw")).toBe("Draw from Batters");
  });
});

describe("\"Start over\" on the website while a tap is on its way", () => {
  it.each([
    ["auction_live", "before"],
    ["auctions", "before"],
    ["auctions", "after"],
  ])("leaves the phone running the auction (%s first, the answer %s the new start)", async (first, answer) => {
    const p = await phone();
    p.tap("team-Lions");
    p.hall.over();
    await p.hear(first);
    await p.hear();
    if (answer === "before") await p.pass(1_000);
    await p.other(start);
    await p.pass(1_000);
    p.tap("draw");
    await p.pass(1_000);
    expect(p.out).toEqual(["bid lions 200", "next"]);
    expect(p.says("price")).toContain("200");
    expect(back.held).toBe(false);
    expect(p.says("said")).toBe("");
  });
});

describe("the last sale as a picture for the group", () => {
  const sale: AuctionAction[] = [start, next("p1"), bid("lions", 200), { type: "sell" }];

  it("is offered beside what is said of it, and goes when somebody else takes it back", async () => {
    const p = await phone({}, sale);
    expect(p.says("last")).toBe("Player p1 went to Lions for 200 pts");
    p.tap("share-sale");
    expect(p.says("sheet")).toMatch(/SOLDPlayer p1.*to Lions.*200 pts/);
    await p.other({ type: "undo" });
    expect([p.says("sheet"), p.says("share-sale")]).toEqual([null, null]);
    expect(p.out).toEqual([]);
  });

  it("stays while somebody else brings up the next one", async () => {
    const p = await phone({}, sale);
    p.tap("share-sale");
    await p.other(next("p2"));
    expect(p.all()).toContain("Who bids 200 pts?");
    expect(p.says("sheet")).toMatch(/SOLDPlayer p1/);
  });

  it.each<[string, AuctionAction[]]>([
    ["went unsold", [start, next("p1"), { type: "unsold" }]],
    ["was put in a team without a bid", [start, { type: "assign", player_id: "p1", team_id: "lions", price: 0 }]],
  ])("is not offered of a player who %s", async (_, done) => {
    const p = await phone({}, done);
    expect(p.says("last")).toContain("Player p1");
    expect(p.says("share-sale")).toBeNull();
  });
});

describe("the squads as a picture", () => {
  it("are there once it is over, each player with what they cost", async () => {
    const p = await phone({}, [start, next("p1"), bid("lions", 200), { type: "sell" }]);
    expect(p.says("squads-picture")).toBeNull();
    await p.other({ type: "assign", player_id: "p2", team_id: "lions", price: 0 });
    await p.other({ type: "finish" });
    await p.pass(1_000);
    p.tap("squads-picture");
    expect(p.says("sheet")).toContain("Harvest CupAuction squads · 4 teams · 2 players");
    expect(p.says("sheet")).toContain("LionsPlayer p1200Player p2PlacedSpent200 pts");
    p.tap("pull-down");
    expect(p.says("sheet")).toBeNull();
  });
});

describe("the result as a file", () => {
  it("is there once it is over and somebody is in a team, and stays with the page", async () => {
    const p = await phone({}, [start, next("p1"), bid("lions", 200), { type: "sell" }]);
    expect(p.says("result-files")).toBeNull();
    await p.other({ type: "finish" });
    await p.pass(1_000);
    p.tap("result-files");
    expect(p.says("sheet")).toContain("The result as a file");
    await p.other({ type: "reopen" });
    expect(p.says("sheet")).toBeNull();
  });

  it("is not there when nobody went to a team", async () => {
    const p = await phone({}, [start, { type: "finish" }]);
    expect(p.all()).toContain("The auction is over");
    expect(p.says("result-files")).toBeNull();
  });
});

it("a grey key says no to the hand, also beside its letters", async () => {
  const p = await phone({}, [start, next("p1"), bid("lions", 200)]);
  p.signal(false);
  for (const key of ["team-Tigers", "undo", "unsold", "sell"]) {
    feels.length = 0;
    p.tap(key);
    expect([key, ...feels]).toEqual([key, "refused"]);
  }
  expect(p.out).toEqual([]);
});

describe("after the end the one large key", () => {
  const large = (p: Awaited<ReturnType<typeof phone>>) => p.says("dock");

  it("puts the squads into the teams, once more when they have changed, and then leads back to the tournament", async () => {
    const p = await phone({}, [start, next("p1"), bid("lions", 200), { type: "sell" }, { type: "finish" }]);
    expect(large(p)).toBe("Put the squads into the teamsThen matches and scoring use them");
    p.tap("squads");
    expect(p.says("sheet")).toContain("Put the squads into the teams?");
    p.tap("pull-down");

    await p.pass(1_000);
    p.hall.copied();
    await p.hear();
    expect(large(p)).toBe("See the tournament");
    p.tap("to-tournament");
    expect(went).toEqual(["/tournaments/t1"]);
    // Somebody changed a squad by hand meanwhile: there is still a way.
    expect(p.says("squads")).toContain("They are in. Do it again after a change");
    p.tap("squads");
    expect(p.says("sheet")).toContain("Put the squads into the teams?");

    await p.pass(1_000);
    await p.other({ type: "reopen" });
    await p.other({ type: "assign", player_id: "p2", team_id: "tigers", price: 0 });
    await p.other({ type: "finish" });
    await p.pass(1_000);
    expect(large(p)).toBe("Put the squads into the teamsThe squads have changed since. Put them in again");
  });

  it("does not ask for squads that nobody is in: the server would refuse", async () => {
    const p = await phone({}, [start, next("p1"), { type: "unsold" }, { type: "finish" }]);
    expect([large(p), p.says("squads")]).toEqual(["See the tournament", null]);
  });
});

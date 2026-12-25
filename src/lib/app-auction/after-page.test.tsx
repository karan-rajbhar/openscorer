// @vitest-environment node
import { useState, type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { auctionData, lot, player, sale } from "~/components/auction/__fixtures__/auction";
import type { SquadSync } from "~/lib/auction/store";
import { summarise } from "~/lib/auction/summary";
import { applyTrade, type TradeInput } from "~/lib/auction/trade";
import type { AuctionData } from "~/lib/auction/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { parts } from "./__fixtures__/parts";

// As in `run-page.test.tsx`: a document for the page, but no browser's imports.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");

const APP = "../../../mobile";
const toasts: string[] = [];
/** What left the phone, a trade by its id; and whether an answer comes back. */
const sent: string[] = [];
const went: string[] = [];
const line = { answers: true };
let docs: AuctionData;

/** As `recordTrade` has it: one id is one trade. */
const store = (input: TradeInput, id: string) => {
  if (docs.results!.trades.some((t) => t.id === id)) return;
  docs = { ...docs, results: applyTrade(docs.auction!, docs.results!, input, { id, by: "org", at: "2026-12-24T18:00:00.000Z" }) };
};
const asks = async <A,>(what: string, then: () => A) => {
  sent.push(what);
  await new Promise((ok) => setTimeout(ok, 100));
  const data = then();
  await new Promise((ok) => setTimeout(ok, 100));
  if (!line.answers) throw new Error("fetch failed");
  return { data, error: null };
};
const recordAuctionTrade = (_id: string, input: TradeInput, request: string) => asks(request, () => store(input, request));
const resetAuctionBidding = () => asks("over", () => { docs = auctionData({ status: "setup" }); });
/** The organiser may change the Lions' squad only, and one of the players has no profile any more. */
const SOME: SquadSync = { added: 1, removed: 0, missing: ["Dev Patel"], team_ids: ["ta"], covered: 1, skipped: [{ team_id: "tb", name: "Tigers" }] };
let copy = SOME;
const copyAuctionSquads = () => asks("squads", () => copy);

for (const file of [
  ...["react-native", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "chip", "choices", "field", "figures", "keyboard-room", "list", "press", "screen", "sheet", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/haptics", "@/data/list-query", "@/data/use-other-account", "@/files/file-list", "@/invite/invited", "@/matches/score-picture", "@/scoring/board-motion", "@/share/picture-view", "@tanstack/react-query", "~/lib/auth", "~/lib/firebase/client", "~/lib/hooks/useKeepConnectionWarm", "~/lib/hooks/useWakeLock",
]) vi.doMock(file, () => parts);
/** Who looks at the auction's page: they do not organise it, and run these teams. */
let runs: { id: string }[] = [];
for (const file of ["@/data/tournament", `${APP}/src/data/tournament`]) vi.doMock(file, () => ({ useViewerQuery: () => ({ data: { organiser: false, teams: runs } }) }));
// The app has its own copies: its pages are drawn by the one React here.
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
for (const file of ["data/one-request", "data/use-sending", "files/app-files", "tournaments/send"]) vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));
vi.doMock("@/ui/dock", () => ({ Dock: ({ problem, children }: { problem?: string; children: ReactNode }) => <footer>{problem}{children}</footer> }));
vi.doMock("@/ui/go", () => ({ go: (to: string) => went.push(to) }));
vi.doMock("@/bridge/toast", () => ({ toast: { success: (said: string) => toasts.push(said), error: (said: string) => toasts.push(said) } }));
vi.doMock("~/app/tournaments/auction-actions", () => ({ copyAuctionSquads, recordAuctionTrade, resetAuctionBidding }));

// Not for the type checker: what they are made of is the app's, and has its own types there.
const { Trade } = (await import("../../../mobile/src/auction/trade" as string)) as { Trade: ComponentType<{ now: unknown }> };
const { Board } = (await import("../../../mobile/src/auction/board" as string)) as { Board: ComponentType<{ now: unknown }> };
const { RunSheet } = (await import("../../../mobile/src/auction/run-sheet" as string)) as { RunSheet: ComponentType<{ now: unknown; open: boolean; view: string; onView: (view: string) => void; onClose: () => void }> };

const SALES = [sale("p1", "Asha Rao", "ta", 4_000), sale("p4", "Dev Patel", "ta", 200), sale("p2", "Bala Iyer", "tb", 3_000)];

/** The auctioneer's ⋯, opened. */
function More({ now }: { now: unknown }) {
  const [sheet, setSheet] = useState({ open: true, view: "menu" });
  return <RunSheet now={now} {...sheet} onView={(view) => setSheet({ open: true, view })} onClose={() => setSheet({ ...sheet, open: false })} />;
}

/** One of them on a phone. What the server has is only seen once it is heard. */
function phone(Page = Trade) {
  const drawn = () => {
    const { auction, pool, results, live } = docs;
    return <Page now={{ ...docs, id: "t1", line: "good", busy: null, notice: null, status: live?.status ?? "setup", mine: [], sum: summarise(auction!, pool, results, live) }} />;
  };
  const page = render(drawn());
  const says = (id: string) => page.queryByTestId(id)?.textContent?.replace(/\u00a0/g, " ") ?? null;
  return {
    says,
    can: (id: string) => page.queryByTestId(id)?.hasAttribute("disabled") === false,
    hear: () => act(async () => page.rerender(drawn())),
    pass: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)),
    tap: (id: string) => { fireEvent.click(page.getByTestId(id)); },
    leave: () => page.unmount(),
    type: (id: string, value: string) => { fireEvent.input(page.getByTestId(id), { target: { value } }); },
    value: (id: string) => (page.queryByTestId(id) as HTMLInputElement | null)?.value,
    all: () => page.container.textContent!.replace(/\u00a0/g, " "),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  docs = auctionData({ status: "finished", sales: SALES });
  line.answers = true;
  copy = SOME;
  toasts.length = 0;
  sent.length = 0;
  went.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const RECORDED = "The trade is recorded";

describe("a trade put together on the phone", () => {
  it("says what is missing, is read back with what comes of it, and is recorded", async () => {
    const p = phone();
    expect(p.says("look-over")).toBe("Choose players or a payment");
    p.tap("give-Asha Rao");
    p.tap("give-Bala Iyer");
    p.tap("choice-tb");
    expect(p.says("look-over")).toBe("Enter the amount");
    p.type("trade-amount", "500");
    p.tap("look-over");
    expect(p.says("sheet")).toContain("Lions gives Asha Rao");
    expect(p.says("sheet")).toContain("Tigers also pays 500 pts");
    expect(p.says("sheet")).toContain("7,300 pts left · 2 of 4 players");
    p.tap("record-trade");
    // The news is here before the answer: what was confirmed stays to be read.
    await p.pass(150);
    await p.hear();
    expect(p.says("record-trade")).toBe("Recording");
    expect(p.says("sheet")).toContain("Lions gives Asha Rao");
    await p.pass(100);
    expect(p.says("sheet")).toBeNull();
    expect(toasts).toEqual([RECORDED]);
    expect(docs.results!.sales.map((s) => [s.name, s.team_id])).toEqual([["Asha Rao", "tb"], ["Dev Patel", "ta"], ["Bala Iyer", "ta"]]);
    // Ready for the next one, and the last one stays to be read.
    expect(p.says("look-over")).toBe("Choose players or a payment");
    expect(p.all()).toContain("Asha Rao to Tigers · Bala Iyer to Lions · Tigers paid 500 pts");
  });

  it("is refused before it is sent, by the name of the team", () => {
    docs = auctionData({ status: "finished", sales: SALES, rules: { max_squad: 2 } });
    const p = phone();
    p.tap("give-Bala Iyer");
    expect(p.all()).toContain("Lions would have 3 players. The most is 2");
    expect((p.tap("look-over"), p.says("sheet"))).toBeNull();
    p.tap("give-Dev Patel");
    p.tap("look-over");
    expect(p.says("sheet")).not.toBeNull();
  });

  it("asks which two teams, where there are more, and keeps who was ticked when another is taken", async () => {
    const two = auctionData().auction!.teams;
    docs = auctionData({ status: "finished", sales: SALES, teams: [...two, { ...two[0]!, id: "tc", name: "Bears" }] });
    const p = phone();
    expect(p.says("look-over")).toBeNull();
    p.tap("team-Lions");
    p.tap("team-Tigers");
    p.tap("give-Asha Rao");
    p.tap("choice-tb");
    p.tap("other-teams");
    p.tap("team-Lions");
    // Not those: a second tap takes one back.
    p.tap("team-Lions");
    p.tap("team-Bears");
    p.tap("team-Lions");
    p.tap("look-over");
    expect(p.says("sheet")).toContain("Lions gives Asha Rao");
    expect(p.says("sheet")).toContain("Bears gives nobody");
    expect(p.says("sheet")).not.toContain("pays");
    // It is over: nobody else comes.
    expect(p.says("sheet")).toContain("fewer than 2 players");
    p.tap("record-trade");
    await p.pass(300);
    // The next trade may be between two others.
    expect(p.says("team-Tigers")).not.toBeNull();
  });
});

describe("a trade on a weak signal", () => {
  const pay = (p: ReturnType<typeof phone>) => { p.tap("choice-ta"); p.type("trade-amount", "100"); p.tap("look-over"); p.tap("record-trade"); };

  it("counts once when its answer got lost and it is sent again", async () => {
    const p = phone();
    line.answers = false;
    pay(p);
    await p.pass(300);
    expect(toasts).toEqual([NETWORK_ERROR_MESSAGE]);
    // Nothing has come yet, and it is all still there.
    expect(p.says("sheet")).toContain("Lions pays Tigers 100 pts");
    line.answers = true;
    p.tap("record-trade");
    await p.pass(300);
    expect(new Set(sent).size).toBe(1);
    expect(docs.results!.trades).toHaveLength(1);
    expect(toasts).toEqual([NETWORK_ERROR_MESSAGE, RECORDED]);
    await p.hear();
    // The same payment once more is another trade.
    pay(p);
    await p.pass(300);
    expect(docs.results!.adjustments).toEqual({ ta: 200, tb: -200 });
    expect(new Set(sent).size).toBe(2);
  });

  it.each([["the sheet still open", false], ["the sheet closed", true]])("is known for recorded once the page hears of it, %s", async (_, closed) => {
    const p = phone();
    line.answers = false;
    pay(p);
    await p.pass(300);
    if (closed) p.tap("Change it");
    await p.hear();
    expect(p.says("sheet")).toBeNull();
    expect(toasts).toEqual([NETWORK_ERROR_MESSAGE, RECORDED]);
    // Nobody pays a second time by mistake.
    expect(p.value("trade-amount")).toBeUndefined();
    expect(p.says("look-over")).toBe("Choose players or a payment");
  });

  it("stays as it was sent until the answer is there, which would be taken for what it was changed to", async () => {
    const p = phone();
    pay(p);
    p.tap("Change it");
    p.tap("pull-down");
    expect(p.says("sheet")).toContain("Lions pays Tigers 100 pts");
    await p.pass(300);
    expect(p.says("sheet")).toBeNull();
    expect(toasts).toEqual([RECORDED]);
  });

  it("changed after a lost answer: it is said that the change is not in it", async () => {
    const p = phone();
    line.answers = false;
    pay(p);
    await p.pass(300);
    p.tap("Change it");
    p.type("trade-amount", "200");
    await p.hear();
    expect(docs.results!.adjustments).toEqual({ ta: 100, tb: -100 });
    expect(toasts).toEqual([NETWORK_ERROR_MESSAGE, "The trade is recorded as you first sent it, without your change"]);
  });

  it("is known again by a page opened anew, where the same one would be paid twice", async () => {
    const p = phone();
    line.answers = false;
    pay(p);
    await p.pass(300);
    p.leave();
    const again = phone();
    again.tap("choice-ta");
    again.type("trade-amount", "100");
    again.tap("look-over");
    expect(again.says("sheet")).toBeNull();
    expect(toasts).toEqual([NETWORK_ERROR_MESSAGE, RECORDED]);
    line.answers = true;
    // Meant: then it is another one.
    pay(again);
    await again.pass(300);
    expect(new Set(sent).size).toBe(2);
    expect(docs.results!.trades).toHaveLength(2);
  });
});

it("a trade stands among those so far as soon as it is recorded: whoever does not see it there makes it again", async () => {
  const p = phone();
  p.tap("give-Asha Rao");
  p.tap("choice-tb");
  p.type("trade-amount", "500");
  p.tap("look-over");
  p.tap("record-trade");
  await p.pass(300);
  // Its answer is here, and the documents are not. The next one is made of what the first one left.
  const [first, second] = ["Asha Rao to Tigers · Tigers paid 500 pts", "Asha Rao to Lions"];
  const times = (said: string) => p.all().split(said).length - 1;
  expect([times(first), times(second)]).toEqual([1, 0]);
  p.tap("give-Asha Rao");
  p.tap("look-over");
  expect(p.says("sheet")).toContain("Tigers gives Asha Rao");
  p.tap("record-trade");
  await p.pass(300);
  expect([times(first), times(second)]).toEqual([1, 1]);
  await p.hear();
  expect([times(first), times(second)]).toEqual([1, 1]);
  expect(toasts).toEqual([RECORDED, RECORDED]);
  expect(docs.results!.sales.map((s) => s.team_id)).toEqual(["ta", "ta", "tb"]);
  // From then on it is what those say.
  docs = auctionData({ status: "finished", sales: SALES });
  await p.hear();
  expect([times(first), times(second)]).toEqual([0, 0]);
});

it("what another organiser recorded while a trade was on its way is not drawn over", async () => {
  const p = phone();
  p.tap("give-Asha Rao");
  p.tap("look-over");
  p.tap("record-trade");
  // Theirs is first, and here before the answer.
  store({ a: { team_id: "ta", player_ids: ["p4"] }, b: { team_id: "tb", player_ids: [] }, a_pays_b: 0, note: null }, "theirs");
  await p.hear();
  await p.pass(300);
  expect(toasts).toEqual([RECORDED]);
  expect(p.all()).toContain("Dev Patel to Tigers");
  await p.hear();
  expect(p.all()).toContain("Dev Patel to Tigers");
  expect(p.all()).toContain("Asha Rao to Tigers");
});

it("two players whose answer got lost are said to be traded, and not that the squads have changed", async () => {
  const p = phone();
  p.tap("give-Asha Rao");
  p.tap("give-Bala Iyer");
  p.tap("look-over");
  line.answers = false;
  p.tap("record-trade");
  await p.pass(300);
  await p.hear();
  expect(p.says("sheet")).toBeNull();
  expect(toasts).toEqual([NETWORK_ERROR_MESSAGE, RECORDED]);
});

describe("a trade between two players of the bidding", () => {
  const UP = lot({ player_id: "p3", name: "Chetan Shah" });
  const WAITS = "Finish with the player on the block first";
  const last = { seq: 3, player_id: "p2", name: "Bala Iyer", outcome: "sold" as const, team_id: "tb", price: 3_000, at: "2026-12-16T10:00:00.000Z" };
  beforeEach(() => { docs = auctionData({ sales: SALES, last, undo: 3 }); });

  it("waits once somebody is up, on the page and in the sheet, and nothing of it is lost", async () => {
    const p = phone();
    p.tap("give-Asha Rao");
    docs = auctionData({ sales: SALES, lot: UP });
    await p.hear();
    expect(p.can("look-over")).toBe(false);
    expect(p.all()).toContain(WAITS);
    docs = auctionData({ sales: SALES });
    await p.hear();
    p.tap("look-over");
    docs = auctionData({ sales: SALES, lot: UP });
    await p.hear();
    expect(p.can("record-trade")).toBe(false);
    expect(p.says("sheet")).toContain(WAITS);
    expect(p.says("sheet")).toContain("Lions gives Asha Rao");
  });

  it("is read back as the teams are by now, with what it ends", async () => {
    const p = phone();
    p.tap("give-Asha Rao");
    p.tap("look-over");
    expect(p.says("sheet")).toContain("3,000 pts left · 2 of 4 players");
    // Too few players are nothing yet: more come up.
    expect(p.says("sheet")).not.toContain("fewer than");
    expect(p.says("sheet")).toContain("After this, Undo no longer brings Bala Iyer back. A trade cannot be undone, only traded back.");
    const more = [sale("p3", "Chetan Shah", "tb", 500), sale("p5", "Esha Nair", "tb", 500), sale("p6", "Farid Khan", "tb", 500)];
    docs = auctionData({ sales: [...SALES, more[0]!] });
    await p.hear();
    expect(p.says("sheet")).toContain("2,500 pts left · 3 of 4 players");
    expect(p.can("record-trade")).toBe(true);
    docs = auctionData({ sales: [...SALES, ...more] });
    await p.hear();
    expect(p.says("sheet")).toContain("Tigers would have 5 players. The most is 4");
    expect(p.can("record-trade")).toBe(false);
  });
});

describe("the last sale, for whoever follows the auction", () => {
  const last = { seq: 3, player_id: "p2", name: "Bala Iyer", outcome: "sold" as const, team_id: "tb", price: 3_000, at: "2026-12-16T10:00:00.000Z" };
  const up = lot({ player_id: "p3", name: "Chetan Shah" });

  it("can be shared, and stays when the next player is up before it is sent", async () => {
    docs = auctionData({ sales: SALES, last });
    const p = phone(Board);
    expect(p.says("ended")).toBe("Bala Iyer went to Tigers for 3,000 pts");
    p.tap("share-sale");
    docs = auctionData({ sales: SALES, last, lot: up });
    await p.hear();
    expect(p.says("share-sale")).toBeNull();
    expect(p.says("sheet")).toMatch(/SOLDBala Iyer.*to Tigers.*3,000 pts/);
    // Put back later, by hand: nobody is told of it any more.
    docs = auctionData({ sales: SALES.slice(0, 2) });
    await p.hear();
    expect(p.says("sheet")).toBeNull();
  });

  it("is not there to be shared before anybody was sold", () => {
    docs = auctionData();
    expect(phone(Board).says("share-sale")).toBeNull();
  });
});

it("a trade of many: found by name, taken back by a tap, with a note", async () => {
  const more = ["Esha Nair", "Farid Khan", "Gita Menon", "Hari Bose", "Isha Jain", "Jay Kale", "Kavya Lal"].map((name, i) => player(`q${i}`, name));
  docs = auctionData({ status: "finished", more, sales: [...SALES, ...more.map(({ id, name }) => sale(id, name, "ta", 100))], rules: { max_squad: 15 } });
  const p = phone();
  p.tap("give-Asha Rao");
  p.type("search", "gita");
  // Who is ticked stays in sight.
  expect(["Asha Rao", "Gita Menon", "Hari Bose"].map((name) => p.says(`give-${name}`) !== null)).toEqual([true, true, false]);
  p.tap("give-Gita Menon");
  p.tap("give-Asha Rao");
  p.type("trade-note", " Swapped for travel ");
  p.tap("choice-tb");
  p.type("trade-amount", "0");
  expect(p.all()).toContain("Enter a whole amount");
  expect(p.can("look-over")).toBe(false);
  p.type("trade-amount", "50");
  p.tap("look-over");
  p.tap("record-trade");
  await p.pass(300);
  expect(docs.results!.trades).toMatchObject([{ a: { player_ids: ["q2"] }, b: { player_ids: [] }, a_pays_b: -50, note: "Swapped for travel" }]);
});

it("one payment is one trade, whichever of the two teams was tapped first when it is asked for again", async () => {
  const two = auctionData().auction!.teams;
  docs = auctionData({ status: "finished", sales: SALES, teams: [...two, { ...two[0]!, id: "tc", name: "Bears" }] });
  const pay = (p: ReturnType<typeof phone>, teams: string[]) => {
    for (const team of teams) p.tap(`team-${team}`);
    p.tap("choice-ta");
    p.type("trade-amount", "100");
    p.tap("look-over");
  };
  const p = phone();
  line.answers = false;
  pay(p, ["Lions", "Tigers"]);
  p.tap("record-trade");
  await p.pass(300);
  p.leave();
  line.answers = true;
  const again = phone();
  pay(again, ["Tigers", "Lions"]);
  expect(again.says("sheet")).toBeNull();
  expect(toasts).toEqual([NETWORK_ERROR_MESSAGE, RECORDED]);
  expect(docs.results!.trades).toHaveLength(1);
});

describe("the auctioneer's ⋯", () => {
  const rows = ["auction-place", "auction-squads", "auction-trade", "auction-over"];
  const open = (p: ReturnType<typeof phone>) => rows.filter((row) => p.can(row));

  it("has the trade, the squads and a new start from the start on, and says what to do first", () => {
    docs = auctionData({ status: "setup" });
    expect(rows.filter((row) => phone(More).says(row))).toEqual([]);
    cleanup();
    docs = auctionData({ sales: SALES, lot: lot({ player_id: "p3", name: "Chetan Shah" }) });
    const up = phone(More);
    expect(open(up)).toEqual(["auction-over"]);
    expect(up.says("auction-trade")).toContain("Finish with the player on the block first");
    cleanup();
    docs = auctionData();
    const empty = phone(More);
    expect(open(empty)).toEqual(["auction-place", "auction-over"]);
    expect(empty.says("auction-trade")).toContain("Nobody is in a team yet");
    expect(empty.says("auction-squads")).toContain("Nobody is in a team yet");
    cleanup();
    docs = auctionData({ sales: SALES });
    expect(open(phone(More))).toEqual(rows);
    cleanup();
    docs = auctionData({ status: "finished", sales: SALES });
    expect(open(phone(More))).toEqual(["auction-trade", "auction-over"]);
  });

  it("leads to the trade", () => {
    const p = phone(More);
    p.tap("auction-trade");
    expect(went).toEqual(["/tournaments/t1/auction/trade"]);
    expect(p.says("sheet")).toBeNull();
  });

  it("says of a player put back that the squad on the team's page still has them, once the squads went in", async () => {
    docs = auctionData({ sales: SALES });
    const p = phone(More);
    p.tap("auction-put-back");
    p.tap("back-Bala Iyer");
    expect(p.says("sheet")).not.toContain("on the team's page");
    docs = { ...docs, auction: { ...docs.auction!, squads_synced_at: "2026-12-16T11:00:00.000Z" } };
    await p.hear();
    expect(p.says("sheet")).toContain("If they are in the squad on the team's page by now, take them out there too.");
  });

  it("starts the bidding over once, after it was said what goes", async () => {
    docs = auctionData({ sales: SALES, lot: lot({ player_id: "p3", name: "Chetan Shah" }) });
    const p = phone(More);
    p.tap("auction-over");
    expect(p.says("sheet")).toContain("3 players leave their teams and Chetan Shah comes off the block.");
    p.tap("start-over");
    p.tap("start-over");
    expect(p.says("start-over")).toBe("Starting over");
    await p.pass(300);
    expect(sent).toEqual(["over"]);
    expect(toasts).toEqual(["The auction is as it was before the start"]);
    expect(p.says("sheet")).toBeNull();
  });
});

it.each([["whose answer got lost", true], ["by another organiser", false]])("a new start %s is not asked for once more", async (_, ours) => {
  const p = phone(More);
  p.tap("auction-over");
  line.answers = false;
  if (ours) p.tap("start-over");
  else void resetAuctionBidding().catch(() => undefined);
  await p.pass(300);
  expect(p.says("sheet")).toContain("All bids are deleted.");
  await p.hear();
  // The page under it is the one before the start: there are no bids any more.
  expect(p.says("sheet")).toBeNull();
});

describe("the squads put into the teams", () => {
  const LEFT = "Not yours to change: Tigers. Whoever runs that team can do it from the auction's page.";
  beforeEach(() => { docs = auctionData({ sales: SALES }); });

  it("are done with the answer when nobody was left out", async () => {
    copy = { ...SOME, missing: [], skipped: [], covered: 2 };
    const p = phone(More);
    p.tap("auction-squads");
    p.tap("copy-squads");
    await p.pass(300);
    expect(toasts).toEqual(["1 added to squads"]);
    expect(p.says("sheet")).toBeNull();
  });

  it("keeps who was left out to be read", async () => {
    const p = phone(More);
    p.tap("auction-squads");
    p.tap("copy-squads");
    await p.pass(300);
    expect(toasts).toEqual(["1 added to squads"]);
    expect(p.says("sheet")).toContain(LEFT);
    expect(p.says("sheet")).toContain("Their profile is gone: Dev Patel.");
    expect(p.says("Close")).not.toBeNull();
  });

  it.each([
    ["a player came up", { sales: SALES, lot: lot({ player_id: "p3", name: "Chetan Shah" }) }, "Finish with the player on the block first"],
    ["the last one was put back", { status: "finished" as const }, "Nobody is in a team yet"],
  ])("are not asked for where the server would refuse: %s with the sheet open", async (_, since, why) => {
    const p = phone(More);
    p.tap("auction-squads");
    expect(p.can("copy-squads")).toBe(true);
    docs = auctionData(since);
    await p.hear();
    expect(p.can("copy-squads")).toBe(false);
    expect(p.says("sheet")).toContain(why);
  });

  it("nothing is said against them once they are asked for", async () => {
    const p = phone(More);
    p.tap("auction-squads");
    p.tap("copy-squads");
    docs = auctionData({ sales: SALES, lot: lot({ player_id: "p3", name: "Chetan Shah" }) });
    await p.hear();
    expect(p.says("copy-squads")).toBe("Putting them in");
    expect(p.says("sheet")).not.toContain("on the block");
    await p.pass(300);
  });

  it("says who was left out also where the sheet was closed before the answer", async () => {
    const p = phone(More);
    p.tap("auction-squads");
    p.tap("copy-squads");
    p.tap("pull-down");
    await p.pass(300);
    expect(toasts).toEqual(["1 added to squads", `${LEFT} Their profile is gone: Dev Patel.`]);
  });

  it.each([
    ["auction-squads", "copy-squads", "Putting them in", "auction-over", "start-over", "Start over"],
    ["auction-over", "start-over", "Starting over", "auction-squads", "copy-squads", "Put them in"],
  ])("%s under way is not taken for the other one of them, which waits", async (row, key, doing, otherRow, otherKey, label) => {
    const p = phone(More);
    p.tap(row);
    p.tap(key);
    expect(p.says(key)).toBe(doing);
    p.leave();
    const again = phone(More);
    again.tap(otherRow);
    expect(again.says(otherKey)).toBe(label);
    expect(again.can(otherKey)).toBe(false);
    await again.pass(300);
  });
});

describe("one's own squad, from the auction's page after the end", () => {
  beforeEach(() => { runs = [{ id: "ta" }]; });

  it("is not spoken of to who runs none of the teams", () => {
    runs = [{ id: "elsewhere" }];
    const p = phone(Board);
    expect(p.says("fill")).toBeNull();
    expect(p.all()).not.toContain("squad");
    expect(p.all()).toContain("Lions");
  });

  it("goes into the team by one key, and who was left out stays to be read", async () => {
    const p = phone(Board);
    expect(p.all()).toContain("The auction gave Lions 2 players. Put them into the team, ready for its matches.");
    p.tap("fill");
    p.tap("fill");
    expect(p.says("fill")).toBe("Putting them in");
    await p.pass(300);
    expect(sent).toEqual(["squads"]);
    expect(toasts).toEqual(["1 added to squads"]);
    expect(p.all()).toContain("They are in. Do it again after a trade.");
    expect(p.all()).toContain("Their profile is gone: Dev Patel.");
  });

  it("says who was left out also to who has gone on to another page", async () => {
    const p = phone(Board);
    p.tap("fill");
    p.leave();
    await vi.advanceTimersByTimeAsync(300);
    expect(toasts).toEqual(["1 added to squads", expect.stringContaining("Their profile is gone: Dev Patel.")]);
  });
});

it("a player moved by another organiser is not sent on: the sheet closes and says why", async () => {
  const p = phone();
  p.tap("give-Asha Rao");
  p.tap("look-over");
  store({ a: { team_id: "ta", player_ids: ["p1"] }, b: { team_id: "tb", player_ids: [] } }, "somebody-else");
  await p.hear();
  expect(p.says("sheet")).toBeNull();
  expect(toasts).toEqual(["The squads have changed. Look at the trade again"]);
  // With the Tigers now, and not ticked there.
  expect(p.says("look-over")).toBe("Choose players or a payment");
  expect(sent).toEqual([]);
});

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/app/tournaments/auction-actions", () => ({
  saveAuctionRules: vi.fn(),
}));
/** Each document the console follows, by table: a test pushes a change. */
const watching = new Map<string, (data: unknown) => void>();
/** Tells the console how its line to the server is. */
let line: (status: string) => void = () => undefined;
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (
    _db: unknown,
    table: string,
    _id: string,
    handlers: { next: (data: unknown) => void; status?: typeof line },
  ) => {
    watching.set(table, handlers.next);
    if (handlers.status) line = handlers.status;
    return () => undefined;
  },
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));
const sendAuctionCommand = vi.fn();
vi.mock("./send-command", () => ({
  sendAuctionCommand: (...args: unknown[]) => sendAuctionCommand(...args),
}));

import {
  auctionData,
  lot,
  player,
  sale,
  T,
  team,
  type FixtureOptions,
} from "./__fixtures__/auction";
import { toast } from "sonner";
import { saveAuctionRules } from "~/app/tournaments/auction-actions";
import { AuctionConsole, consoleKeyOf } from "./auction-console";

function show(options: FixtureOptions = {}) {
  return render(
    <AuctionConsole
      tournamentId={T}
      title="Winter Cup"
      initial={auctionData(options)}
      serverNow={Date.now()}
    />,
  );
}

/** The action of the nth command sent, with the state it was sent against. */
function sent(n = 0) {
  const [id, action, rev] = sendAuctionCommand.mock.calls[n]!;
  return { id, action, rev };
}

/** Opens the ⋯ menu, where what is needed now and then is. */
function tools() {
  fireEvent.click(screen.getByRole("button", { name: "Auction tools" }));
  return within(screen.getByRole("dialog", { name: "Auction tools" }));
}

beforeEach(() => {
  sendAuctionCommand.mockReset();
  sendAuctionCommand.mockResolvedValue({ ok: true, status: "applied" });
});

describe("before the start", () => {
  it("says what is ready and starts the auction", async () => {
    show({ status: "setup" });
    expect(
      screen.getByText(/2 teams with 10,000 pts each, 4 players to come/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start the auction" }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent()).toMatchObject({ id: T, action: { type: "start" }, rev: 0 });
  });

  it("chooses how players come up, before the start, in one tap", async () => {
    vi.mocked(saveAuctionRules).mockResolvedValue({ data: true, error: null });
    show({ status: "setup" });
    const order = screen.getByRole("group", { name: "Who comes up next" });
    // No categories yet: category by category is not offered.
    expect(within(order).queryByRole("radio", { name: /Category/ })).toBeNull();
    fireEvent.click(
      within(order).getByRole("radio", { name: /Drawn at random/ }),
    );
    await waitFor(() => expect(saveAuctionRules).toHaveBeenCalled());
    expect(vi.mocked(saveAuctionRules).mock.calls[0]![1]).toMatchObject({
      order: "random",
    });
  });

  it("does not start without two teams", () => {
    show({ status: "setup", teams: [] });
    expect(screen.getByRole("alert").textContent).toMatch(/two teams/);
    expect(
      screen.getByRole("button", { name: "Start the auction" }),
    ).toHaveProperty("disabled", true);
  });
});

describe("between players", () => {
  it("brings up the player the auctioneer picks", async () => {
    show();
    const list = screen.getByRole("list", { name: "Players still to come" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Bring up Bala Iyer" }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      action: { type: "next", player_id: "p2" },
      rev: 7,
    });
  });

  it("lists a screenful of a long pool, the rest and a search one tap away", () => {
    show({
      more: Array.from({ length: 20 }, (_, i) =>
        player(`x${i}`, `Reserve ${String(i).padStart(2, "0")}`),
      ),
    });
    const rows = () =>
      within(
        screen.getByRole("list", { name: "Players still to come" }),
      ).getAllByRole("listitem");
    expect(rows()).toHaveLength(8);
    // The search looks through everyone, not only those listed.
    const search = screen.getByLabelText("Find a player still to come");
    fireEvent.change(search, { target: { value: "reserve 19" } });
    expect(rows()).toHaveLength(1);
    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Show all 24 players" }));
    expect(rows()).toHaveLength(24);
  });

  it("offers a draw when the order is not the auctioneer's own", async () => {
    show({ rules: { order: "random" } });
    // No categories: nothing to choose, one button.
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Bring up the next player" }),
    );
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "next", from: "everyone" });
  });

  const card = () => screen.getByRole("region", { name: "Next player" });
  const groups = () =>
    within(screen.getByRole("group", { name: "Next player from" }))
      .getAllByRole("radio")
      .map((r) => r.closest("label")!.textContent);
  const chosen = () =>
    screen
      .getAllByRole<HTMLInputElement>("radio")
      .find((r) => r.checked)!
      .closest("label")!.textContent;
  const CATEGORIES = [
    { id: "bat", name: "Batters", base_price: 100, max_per_team: null },
    { id: "bowl", name: "Bowlers", base_price: 100, max_per_team: null },
    { id: "keep", name: "Keepers", base_price: 100, max_per_team: null },
  ];
  const sorted: FixtureOptions = {
    rules: { order: "category", categories: CATEGORIES },
    more: [
      { ...player("x1", "Ishan"), category_id: "bowl" },
      { ...player("x2", "Jatin"), category_id: "bowl" },
      { ...player("x3", "Kabir"), category_id: "keep" },
    ],
    unsold: ["p3"],
  };

  it("lets the auctioneer choose the category the next player comes from", async () => {
    show(sorted);
    // Nobody is in Batters: it is not offered, and the next one leads.
    expect(groups()).toEqual([
      "Bowlers 2",
      "Keepers 1",
      "No category 3",
      "All players 6",
      "Unsold players 1",
    ]);
    expect(chosen()).toBe("Bowlers 2");
    expect(card()).toHaveTextContent("At random from 2 players");
    fireEvent.click(screen.getByRole("radio", { name: "Keepers 1" }));
    // The button says what it will do now, and the list follows.
    const bring = screen.getByRole("button", {
      name: "Bring up a player from Keepers",
    });
    expect(bring).toHaveAccessibleDescription("1 player left");
    expect(
      within(screen.getByRole("list", { name: "Players still to come" }))
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual(["Bring up Kabir"]);
    fireEvent.click(bring);
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      action: { type: "next", from: "keep" },
      rev: 7,
    });
  });

  it("stays on the category last drawn from, and says when it is done", () => {
    const view = show({ ...sorted, draw_from: "keep" });
    expect(chosen()).toBe("Keepers 1");
    view.unmount();
    show({ ...sorted, draw_from: "bat" });
    expect(card()).toHaveTextContent("Everyone in Batters has come up.");
    expect(chosen()).toBe("Bowlers 2");
  });

  it("goes by a new order at once, not by the group chosen under the old one", () => {
    const at = (order: "random" | "category") => ({
      ...sorted,
      rules: { ...sorted.rules, order },
    });
    show(at("random"));
    fireEvent.click(screen.getByRole("radio", { name: "Keepers 1" }));
    expect(chosen()).toBe("Keepers 1");
    // Another organiser saves "Category by category" while this is open.
    const { auction } = auctionData(at("category"));
    act(() =>
      watching.get("auctions")!({ ...auction!, version: auction!.version + 1 }),
    );
    expect(chosen()).toBe("Bowlers 2");
  });

  it("draws with N after a category was tapped", async () => {
    show(sorted);
    const keepers = screen.getByRole("radio", { name: "Keepers 1" });
    fireEvent.click(keepers);
    fireEvent.keyDown(keepers, { key: "n" });
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "next", from: "keep" });
  });

  it("narrows the list to a category when the auctioneer picks by hand", () => {
    show({ ...sorted, rules: { ...sorted.rules, order: "manual" } });
    const names = () =>
      within(
        screen.getByRole("list", { name: "Players still to come" }),
      ).getAllByRole("listitem").length;
    expect(names()).toBe(6);
    // Unsold players have their own list below.
    expect(screen.queryByRole("radio", { name: /Unsold/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Bowlers 2" }));
    expect(names()).toBe(2);
  });

  it("says when it is the unsold players' turn again", () => {
    show({
      rules: { order: "random" },
      unsold: ["p1"],
      sales: [
        sale("p2", "Bala Iyer", "ta", 300),
        sale("p3", "p3", "ta", 300),
        sale("p4", "p4", "tb", 300),
      ],
    });
    expect(
      within(card()).getByRole("button", { name: "Bring back an unsold player" }),
    ).toHaveAccessibleDescription("1 player left");
  });

  it("shows the last outcome with a way to take it back", async () => {
    show({
      sales: [sale("p1", "Asha Rao", "ta", 300)],
      last: {
        seq: 1,
        player_id: "p1",
        name: "Asha Rao",
        outcome: "sold",
        team_id: "ta",
        price: 300,
        at: "2026-12-16T10:00:00.000Z",
      },
      undo: 1,
    });
    expect(screen.getByText("Asha Rao sold to Lions for 300 pts")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Undo the sale of Asha Rao" }),
    );
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "undo" });
  });

  it("brings an unsold player back at the lower base price", async () => {
    show({ unsold: ["p3"], rules: { reoffer_percent: 50 } });
    fireEvent.click(
      screen.getByRole("button", {
        name: "Bring back Chetan Shah at 100 pts",
      }),
    );
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toMatchObject({ type: "next", player_id: "p3" });
  });
});

describe("a player on the block", () => {
  it("says what Undo takes back: the last bid, by whom and how much", async () => {
    show({
      lot: lot({
        amount: 200,
        bids: 1,
        team_id: "ta",
        recent: [{ team_id: "ta", amount: 200 }],
      }),
    });
    const undo = screen.getByRole("button", {
      name: "Undo the 200 pts bid by Lions",
    });
    expect(undo.textContent).toMatch(/^Undo LIO 200 pts/);
    fireEvent.click(undo);
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "undo" });
  });

  it("records a team's bid at the next step with one tap", async () => {
    show({ lot: lot({ amount: 200, bids: 1, team_id: "ta" }) });
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    // Their figures on the card, the rest one tap away inside it.
    expect(
      screen.getByRole("group", { name: "Career figures" }).textContent,
    ).toBe("Matches12Runs340Wickets9Strike rate131");
    expect(screen.getByText("All figures")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: /Tap the team that bids 300 pts/ }),
    ).toBeTruthy();
    // The team holding the bid cannot raise itself.
    const lions = screen.getByRole("button", { name: /^Lions/ });
    expect(lions).toHaveProperty("disabled", true);
    expect(lions.textContent).toMatch(/Holds the bid/);
    fireEvent.click(screen.getByRole("button", { name: /^Tigers/ }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      action: { type: "bid", team_id: "tb", amount: 300 },
      rev: 7,
    });
  });

  it("sells to the standing bid, and says so on the button", async () => {
    show({ lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    // Only what can be done: a player with a bid cannot go unsold.
    expect(screen.queryByRole("button", { name: "Unsold" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Sold to Tigers for 300 pts" }),
    );
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "sell" });
  });

  it("passes a player nobody bid for, or takes them off the block", async () => {
    show({ lot: lot() });
    expect(screen.queryByRole("button", { name: /^Sold/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Undo: take them off the block" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unsold" }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "unsold" });
  });

  it("takes no tap meant for Unsold once a bid has just landed", () => {
    vi.useFakeTimers();
    try {
      show({ lot: lot() });
      const dock = () =>
        screen.getByRole("button", { name: /^(Unsold|Sold)/ }).parentElement!
          .parentElement!;
      expect(dock().className).not.toMatch(/pointer-events-none/);
      // An owner bids from their phone: Sold is now where Unsold was.
      const { live } = auctionData({
        lot: lot({ amount: 200, bids: 1, team_id: "ta" }),
      });
      act(() => watching.get("auction_live")!({ ...live!, rev: 8 }));
      expect(screen.getByRole("button", { name: /^Sold to Lions/ })).toBeTruthy();
      // Its buttons only: a tap let through the bar would be a bid for the
      // team whose button is behind it.
      expect(dock().className.split(" ")).toContain(
        "[&_button]:pointer-events-none",
      );
      expect(dock().className.split(" ")).not.toContain("pointer-events-none");
      act(() => vi.advanceTimersByTime(700));
      expect(dock().className).not.toMatch(/pointer-events-none/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts at the top when another player comes up, not on first sight", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    vi.stubGlobal("scrollY", 900);
    try {
      show();
      expect(scrollTo).not.toHaveBeenCalled();
      const { live } = auctionData({ lot: lot() });
      act(() => watching.get("auction_live")!({ ...live!, rev: 8 }));
      expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
      // A bid on them leaves the page where it is.
      scrollTo.mockClear();
      const bid = auctionData({
        lot: lot({ amount: 200, bids: 1, team_id: "ta" }),
      });
      act(() => watching.get("auction_live")!({ ...bid.live!, rev: 9 }));
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("greys out a team that cannot bid, with the reason", () => {
    // The Tigers have 400 left and still need a player: nothing to spare.
    show({
      lot: lot({ amount: 300, bids: 1, team_id: "ta" }),
      sales: [sale("p4", "Dev Patel", "tb", 9_700)],
    });
    const tigers = screen.getByRole("button", { name: /^Tigers/ });
    expect(tigers).toHaveProperty("disabled", true);
    expect(tigers.textContent).toMatch(/Not enough left|Must keep/);
  });

  it("takes no bids while paused, and can resume", async () => {
    show({
      status: "paused",
      lot: lot({ amount: 200, bids: 1, team_id: "ta" }),
    });
    expect(screen.queryByRole("button", { name: /^Tigers/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "resume" });
  });

  it("shows amounts as money when the rules say so", () => {
    show({
      rules: { unit: "money", currency: "₹", purse: 100_000 },
      lot: lot({ amount: 1_500, bids: 1, team_id: "ta" }),
    });
    expect(screen.getByText("₹1,500")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /bids ₹1,600/ })).toBeTruthy();
  });
});

describe("a tap while bids come in from the owners' phones", () => {
  const options: FixtureOptions = {
    rules: { owner_bidding: true },
    teams: [team("ta", "Lions"), team("tb", "Tigers"), team("tc", "Bears")],
    lot: lot({ amount: 300, bids: 2, team_id: "ta" }),
  };
  /** Bears bid from their phone: 400, so the next is 500. */
  const phoneBids = () => {
    const { live } = auctionData({
      ...options,
      lot: lot({ amount: 400, bids: 3, team_id: "tc" }),
    });
    act(() => watching.get("auction_live")!({ ...live!, rev: 8 }));
  };
  const key = (name: RegExp) => screen.getByRole("button", { name });
  const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("is no team's bid when the price moved under the finger", async () => {
    show(options);
    fireEvent.pointerDown(key(/^Tigers/));
    phoneBids();
    fireEvent.click(key(/^Tigers/));
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Now Bears at 400 pts. Tap again",
    );
    await later(400);
    fireEvent.pointerDown(key(/^Tigers/));
    fireEvent.click(key(/^Tigers/));
    expect(sent()).toMatchObject({
      action: { type: "bid", team_id: "tb", amount: 500 },
      rev: 8,
    });
    expect(screen.queryByText(/Tap again/)).toBeNull();
  });

  it("waits as long for a team's number", async () => {
    show(options);
    phoneBids();
    fireEvent.keyDown(window, { key: "2" });
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    expect(screen.getByText(/Tap again/)).toBeTruthy();
    await later(400);
    fireEvent.keyDown(window, { key: "2" });
    expect(sent().action).toEqual({ type: "bid", team_id: "tb", amount: 500 });
  });

  it("sells to nobody else than the button said, nor takes back another bid", async () => {
    show(options);
    fireEvent.pointerDown(key(/^Sold to Lions for 300 pts/));
    phoneBids();
    fireEvent.click(key(/^Sold to Bears for 400 pts/));
    fireEvent.keyDown(window, { key: "s" });
    fireEvent.keyDown(window, { key: "u" });
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    await later(400);
    fireEvent.pointerDown(key(/^Sold to Bears for 400 pts/));
    fireEvent.click(key(/^Sold to Bears for 400 pts/));
    expect(sent()).toMatchObject({ action: { type: "sell" }, rev: 8 });
  });

  it("held back, says so under Sold on a laptop, or Sold would move for it", () => {
    show(options);
    phoneBids();
    fireEvent.click(key(/^Tigers/));
    const note = screen.getByRole("alert");
    expect(note).toHaveClass("lg:order-last");
    // Which counts in such a box alone.
    expect(note.parentElement).toHaveClass("flex", "flex-col");
  });

  it("held back, does not hide why the next thing sent failed", async () => {
    show(options);
    phoneBids();
    fireEvent.click(key(/^Tigers/));
    expect(screen.getByText(/Tap again/)).toBeTruthy();
    const { live } = auctionData({
      ...options,
      status: "paused",
      lot: lot({ amount: 400, bids: 3, team_id: "tc" }),
    });
    act(() => watching.get("auction_live")!({ ...live!, rev: 9 }));
    sendAuctionCommand.mockResolvedValue({
      ok: false,
      code: "no_connection",
      message: "No answer from the server",
    });
    fireEvent.click(key(/^Resume/));
    await later(0);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No answer from the server",
    );
  });

  it("on another amount is answered over its window, where it is looked at", async () => {
    show({ ...options, teams: [team("ta", "Lions")], lot: lot() });
    fireEvent.click(key(/^Other amount/));
    sendAuctionCommand.mockResolvedValue({
      ok: false,
      code: "stale",
      message: "The auction moved on before this arrived",
    });
    fireEvent.click(key(/^Bid 200 pts/));
    await later(0);
    expect(toast.error).toHaveBeenCalledWith(
      "The auction moved on before this arrived",
    );
    // Not behind it, and it stays for another try.
    expect(screen.queryByText(/^The auction moved on/)).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("goes at once after the auctioneer's own", async () => {
    show(options);
    fireEvent.pointerDown(key(/^Bears/));
    fireEvent.click(key(/^Bears/));
    phoneBids(); // their own tap, come back
    await later(50);
    fireEvent.pointerDown(key(/^Tigers/));
    fireEvent.click(key(/^Tigers/));
    expect(sent(1)).toMatchObject({
      action: { type: "bid", team_id: "tb", amount: 500 },
      rev: 8,
    });
  });
});

describe("a sale taken back", () => {
  const key = (name: RegExp) => screen.getByRole("button", { name });
  const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** Sold to Tigers by mistake; `undo`, and Asha is back up at their bid. */
  const takenBack = async (undo: () => void) => {
    show({
      sales: [sale("p1", "Asha Rao", "tb", 300)],
      last: {
        seq: 1,
        player_id: "p1",
        name: "Asha Rao",
        outcome: "sold",
        team_id: "tb",
        price: 300,
        at: "2026-12-16T10:00:00.000Z",
      },
      undo: 1,
    });
    undo();
    expect(sent().action).toEqual({ type: "undo" });
    const { live, results } = auctionData({
      lot: lot({ amount: 300, bids: 2, team_id: "tb" }),
    });
    act(() => {
      watching.get("auction_results")!(results);
      watching.get("auction_live")!({ ...live!, rev: 8 });
    });
    await later(100);
  };

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("takes no second click for a bid of the team whose key is there now", async () => {
    await takenBack(() => fireEvent.click(key(/^Undo the sale/)));
    fireEvent.pointerDown(key(/^Lions/));
    fireEvent.click(key(/^Lions/));
    expect(sendAuctionCommand).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Now Tigers at 300 pts. Tap again",
    );
    await later(300);
    fireEvent.pointerDown(key(/^Lions/));
    fireEvent.click(key(/^Lions/));
    expect(sent(1).action).toEqual({ type: "bid", team_id: "ta", amount: 400 });
  });

  it("keeps its bid when U was pressed twice: the keys rest as the buttons do", async () => {
    await takenBack(() => fireEvent.keyDown(window, { key: "u" }));
    fireEvent.keyDown(window, { key: "u" });
    fireEvent.keyDown(window, { key: "s" });
    expect(sendAuctionCommand).toHaveBeenCalledTimes(1);
    await later(600);
    fireEvent.keyDown(window, { key: "u" });
    expect(sent(1).action).toEqual({ type: "undo" });
  });
});

describe("the end", () => {
  it("asks before finishing", async () => {
    show();
    fireEvent.click(tools().getByRole("button", { name: "Finish the auction" }));
    // The menu makes way for the question.
    expect(screen.queryByRole("dialog", { name: "Auction tools" })).toBeNull();
    expect(
      await screen.findByText(
        /4 players have not come up\. .* fewer than \d+ players\. You can reopen/,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "finish" });
  });

  it("points to the tournament once finished, and can reopen", async () => {
    show({ status: "finished" });
    expect(
      screen
        .getByRole("link", { name: "Go to the Auction tab" })
        .getAttribute("href"),
    ).toBe(`/tournaments/${T}?tab=auction`);
    fireEvent.click(screen.getByRole("button", { name: "Reopen the auction" }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "reopen" });
  });
});

describe("the line to the server", () => {
  it("is said to be down in the place of 'Auction live', and no key moves for it", () => {
    const { container } = show({
      lot: lot({ amount: 300, bids: 2, team_id: "tb" }),
    });
    /** The page but for what is said there. */
    const rest = (said: string) =>
      container.innerHTML.replace(screen.getByText(said).outerHTML, "");
    const before = rest("Auction live");
    act(() => line("connecting"));
    expect(screen.getByText("Reconnecting")).toHaveAttribute("role", "status");
    expect(screen.queryByText("Auction live")).toBeNull();
    expect(rest("Reconnecting")).toBe(before);
    act(() => line("connected"));
    expect(rest("Auction live")).toBe(before);
  });

  it("is kept in use while the auction runs: the tap after a long talk does not wait", async () => {
    const fetched = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetched);
    vi.useFakeTimers();
    try {
      const view = show();
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(fetched.mock.calls.map(([url]) => url)).toEqual(["/api/health"]);
      view.unmount();
      show({ status: "paused" });
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(fetched).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

describe("the rules, mid-auction", () => {
  it("change from the tools between players", async () => {
    show();
    const change = tools().getByRole("button", { name: "Change the rules" });
    expect(change).toHaveProperty("disabled", false);
    fireEvent.click(change);
    const rules = await screen.findByRole("dialog", { name: "Auction rules" });
    // One line a rule; a tap opens that one alone, Cancel comes back.
    fireEvent.click(within(rules).getByRole("button", { name: /^Squad size/ }));
    const squads = screen.getByRole("dialog", { name: "Squad size" });
    expect(within(squads).getAllByRole("textbox")).toHaveLength(2);
    fireEvent.click(within(squads).getByRole("button", { name: "Cancel" }));
    expect(
      within(
        screen.getByRole("dialog", { name: "Auction rules" }),
      ).getByRole("link", { name: /^Categories/ }),
    ).toHaveAttribute("href", `/tournaments/${T}?tab=auction&part=categories`);
  });

  it("wait for the player on the block", () => {
    show({ lot: lot() });
    const menu = tools();
    for (const name of [
      "Change the rules",
      "Place a player in a team",
      "Finish the auction",
    ]) {
      expect(menu.getByRole("button", { name })).toHaveProperty(
        "disabled",
        true,
      );
    }
    expect(menu.getByText(/wait until this player is sold/)).toBeTruthy();
    // The pause and the big screen do not wait.
    expect(menu.getByRole("button", { name: "Pause" })).toHaveProperty(
      "disabled",
      false,
    );
  });
});

describe("the big screen", () => {
  it("is switched from the tools", async () => {
    show();
    fireEvent.click(tools().getByRole("button", { name: "Big screen" }));
    // The menu makes way first, so the dialog has the focus, not the ⋯
    // button behind it.
    const dialog = await screen.findByRole("dialog", { name: "Big screen" });
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    );
    fireEvent.click(within(dialog).getByRole("radio", { name: "Purses" }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sent().action).toEqual({ type: "screen", screen: "purses" });
  });
});

describe("the auctioneer's keys", () => {
  const key = (k: string, target: EventTarget = document.body, mod = {}) =>
    consoleKeyOf({
      key: k,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      repeat: false,
      target,
      ...mod,
    });

  it("map to what the buttons do", () => {
    expect(key("1")).toEqual({ kind: "bid", team: 0 });
    expect(key("9")).toEqual({ kind: "bid", team: 8 });
    expect(key("s")).toEqual({ kind: "sell" });
    expect(key("S")).toEqual({ kind: "sell" });
    expect(key("x")).toEqual({ kind: "unsold" });
    expect(key("u")).toEqual({ kind: "undo" });
    expect(key("0")).toBeNull();
    expect(key("Enter")).toBeNull();
  });

  it("are left alone while typing, in a dialog, or with a modifier", () => {
    const input = document.createElement("input");
    document.body.append(input);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const inside = document.createElement("button");
    dialog.append(inside);
    document.body.append(dialog);
    expect(key("1", input)).toBeNull();
    expect(key("s", inside)).toBeNull();
    expect(key("s", document.body, { metaKey: true })).toBeNull();
    expect(key("u", document.body, { ctrlKey: true })).toBeNull();
  });

  it("take a team's bid, sell and undo from the keyboard", async () => {
    show({ lot: lot({ amount: 200, bids: 1, team_id: "ta" }) });
    // Team 1 holds the bid: its key does nothing, as its button would.
    fireEvent.keyDown(window, { key: "1" });
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "2" });
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalledTimes(1));
    expect(sent().action).toEqual({ type: "bid", team_id: "tb", amount: 300 });
  });

  it("work between players too: U takes the sale back, N brings up the next", async () => {
    expect(key("n")).toEqual({ kind: "next" });
    show({
      rules: { order: "random" },
      sales: [sale("p1", "Asha Rao", "ta", 300)],
      last: {
        seq: 1,
        player_id: "p1",
        name: "Asha Rao",
        outcome: "sold",
        team_id: "ta",
        price: 300,
        at: "2026-12-16T10:00:00.000Z",
      },
      undo: 1,
    });
    fireEvent.keyDown(window, { key: "u" });
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalledTimes(1));
    expect(sent().action).toEqual({ type: "undo" });
  });

  it("bring up the next player with N, unless the organiser picks each one", async () => {
    const view = show({ rules: { order: "random" } });
    fireEvent.keyDown(window, { key: "n" });
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalledTimes(1));
    expect(sent().action).toEqual({ type: "next", from: "everyone" });
    view.unmount();
    sendAuctionCommand.mockClear();
    show({ rules: { order: "manual" } });
    fireEvent.keyDown(window, { key: "n" });
    fireEvent.keyDown(window, { key: "u" }); // nothing to take back
    expect(sendAuctionCommand).not.toHaveBeenCalled();
  });

  it("do nothing more while a key is held down", async () => {
    // A held key repeats some thirty times a second: one press is one
    // undo, never the whole lot's bids taken back.
    expect(key("u", document.body, { repeat: true })).toBeNull();
    expect(key("1", document.body, { repeat: true })).toBeNull();
    show({ lot: lot({ amount: 200, bids: 1, team_id: "ta" }) });
    fireEvent.keyDown(window, { key: "u", repeat: true });
    fireEvent.keyDown(window, { key: "2", repeat: true });
    expect(sendAuctionCommand).not.toHaveBeenCalled();
  });

  it("sell only when a bid stands, and pass only when none does", async () => {
    show({ lot: lot() });
    fireEvent.keyDown(window, { key: "s" });
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "x" });
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalledTimes(1));
    expect(sent().action).toEqual({ type: "unsold" });
  });
});

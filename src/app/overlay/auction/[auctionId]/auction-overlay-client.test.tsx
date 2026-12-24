import React from "react";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const watches: Array<{
  table: string;
  id: string;
  next: (data: Record<string, unknown> | null) => void;
  options: { pauseWhenHiddenMs?: number | null } | undefined;
  stopped: boolean;
}> = [];

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (
    _db: unknown,
    table: string,
    id: string,
    handlers: { next: (data: Record<string, unknown> | null) => void },
    options: { pauseWhenHiddenMs?: number | null } | undefined,
  ) => {
    const watch = { table, id, next: handlers.next, options, stopped: false };
    watches.push(watch);
    return () => {
      watch.stopped = true;
    };
  },
}));

import type { AuctionData, LiveDoc, LiveLast } from "~/lib/auction/types";
import { AuctionOverlayClient } from "./auction-overlay-client";
import { DEMO_SPONSORS, demoAuction, type DemoState } from "./demo-data";

const NOW = Date.parse("2026-12-16T10:00:00.000Z");
const TABLES = {
  auction: "auctions",
  pool: "auction_pool",
  results: "auction_results",
  live: "auction_live",
} as const;

// A new id per test, as for the match overlay.
let n = 0;
let ID = "";

const watchOf = (table: string) => watches.find((w) => w.table === table)!;

/** A document as Firestore stores it: without an id of its own. */
function stored(doc: object | null): Record<string, unknown> | null {
  if (!doc) return null;
  const copy: Record<string, unknown> = { ...doc };
  delete copy.id;
  return copy;
}

/** Each listener answers with its document of `data`. */
function deliver(data: AuctionData, only?: Array<keyof typeof TABLES>) {
  act(() => {
    for (const key of only ??
      (Object.keys(TABLES) as Array<keyof typeof TABLES>)) {
      watchOf(TABLES[key]).next(stored(data[key]));
    }
  });
}

/** The live document moves on. */
function live(data: AuctionData, change: Partial<LiveDoc>) {
  const next = { ...data.live!, ...change };
  act(() => watchOf(TABLES.live).next(stored(next)));
  return { ...data, live: next };
}

function renderScreen(
  props: Partial<React.ComponentProps<typeof AuctionOverlayClient>> = {},
) {
  return render(
    <AuctionOverlayClient auctionId={ID} serverNow={NOW} {...props} />,
  );
}

const auction = (state: DemoState) => demoAuction(state, NOW);
/** What the screen asks the web server for; nothing answers. */
const watchFetch = () => {
  const spy = vi.fn((_url: string) => new Promise<Response>(() => undefined));
  vi.stubGlobal("fetch", spy);
  return () => spy.mock.calls.map(([url]) => url);
};
const viewOnAir = (container: HTMLElement) =>
  container
    .querySelector("[data-auction-view]")!
    .getAttribute("data-auction-view");
const outcome = () => screen.queryByRole("status");
const bid = (container: HTMLElement) =>
  container.querySelector("[data-animated-number]")?.textContent ?? null;
/** Time passes, and what its timers set off is drawn. */
const pass = (ms: number) => {
  act(() => vi.advanceTimersByTime(ms));
  act(() => vi.advanceTimersByTime(0));
};

const sale = (at: number, over: Partial<LiveLast> = {}): LiveLast => ({
  seq: 7,
  player_id: "p3",
  name: "Vikram Mehta",
  outcome: "sold",
  team_id: "t1",
  price: 12_000,
  at: new Date(at).toISOString(),
  ...over,
});

beforeEach(() => {
  n += 1;
  ID = `tournament-${n}`;
  watches.length = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AuctionOverlayClient", () => {
  it("follows the auction's four documents, never paused, and polls nothing", () => {
    const intervalSpy = vi.spyOn(globalThis, "setInterval");
    const fetched = watchFetch();
    renderScreen();
    expect(watches.map((w) => [w.table, w.id]).sort()).toEqual([
      ["auction_live", ID],
      ["auction_pool", ID],
      ["auction_results", ID],
      ["auctions", ID],
    ]);
    for (const w of watches) {
      expect(w.options?.pauseWhenHiddenMs ?? null).toBeNull();
    }
    deliver(auction("purses"));
    pass(60_000);
    // No timer reads anything; with no clock on screen none runs at all.
    expect(intervalSpy).not.toHaveBeenCalled();
    // The server's time, once: players here are bid for against a clock.
    expect(fetched()).toEqual(["/api/health"]);
    expect(watches).toHaveLength(4);
  });

  it("only ticks the lot's own clock while one is running", () => {
    const intervalSpy = vi.spyOn(globalThis, "setInterval");
    const fetched = watchFetch();
    renderScreen({ sponsors: DEMO_SPONSORS });
    deliver(auction("bidding"));
    expect(screen.getByRole("timer")).toHaveTextContent("0:24");
    // The countdown's display tick and the sponsors' rotation: no reads.
    const every = intervalSpy.mock.calls.map(([, ms]) => Number(ms));
    expect(every.sort((a, b) => a - b)).toEqual([250, 20_000]);
    expect(fetched()).toEqual(["/api/health"]);
  });

  it("stops listening when it is taken down", () => {
    const { unmount } = renderScreen();
    unmount();
    expect(watches.every((w) => w.stopped)).toBe(true);
  });

  it("draws once every document is in, with nothing to click", () => {
    const { container } = renderScreen();
    const data = auction("bidding");
    expect(viewOnAir(container)).toBe("none");
    deliver(data, ["auction", "pool", "live"]);
    // Not before: no flash of a half-read auction.
    expect(viewOnAir(container)).toBe("none");
    expect(container).toHaveTextContent("");

    deliver(data, ["results"]);
    expect(viewOnAir(container)).toBe("lot");
    expect(
      screen.getByRole("heading", { name: data.live!.lot!.name }),
    ).toBeInTheDocument();
    expect(bid(container)).toBe("₹19,000");
    expect(
      container.querySelectorAll("a, button, input, [role=button], [tabindex]"),
    ).toHaveLength(0);
    expect(screen.queryByText(/connect|offline/i)).toBeNull();
  });

  it("draws from the auction and its live state if the rest is slow", () => {
    const { container } = renderScreen();
    const data = auction("bidding");
    deliver(data, ["auction"]);
    pass(3000);
    // Without the live state there is nothing to go by.
    expect(viewOnAir(container)).toBe("none");
    deliver(data, ["live"]);
    expect(viewOnAir(container)).toBe("lot");
    expect(bid(container)).toBe("₹19,000");
  });

  it("holds with the tournament's name until the auction is set up", () => {
    const { container } = renderScreen({ title: "Winter Cup" });
    deliver({ auction: null, pool: null, results: null, live: null });
    expect(viewOnAir(container)).toBe("holding");
    expect(
      screen.getByRole("heading", { name: "Winter Cup" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Auction starts soon")).toBeInTheDocument();
  });

  it("follows each bid, and the view the auctioneer puts up", () => {
    const { container } = renderScreen();
    let data = auction("bidding");
    deliver(data);
    data = live(data, {
      lot: {
        ...data.live!.lot!,
        amount: 20_000,
        team_id: "t1",
        bids: 11,
        recent: [...data.live!.lot!.recent, { team_id: "t1", amount: 20_000 }],
      },
    });
    expect(bid(container)).toBe("₹20,000");
    expect(
      within(screen.getByRole("region", { name: "On the block" })).getByText(
        "Riverside Rangers",
      ),
    ).toBeInTheDocument();

    live(data, { screen: "purses" });
    expect(viewOnAir(container)).toBe("purses");
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("does not replay an old sale when the source is reloaded", () => {
    const { container } = renderScreen();
    // The last sale was five minutes ago.
    deliver(auction("purses"));
    expect(outcome()).toBeNull();
    expect(viewOnAir(container)).toBe("purses");
    pass(20_000);
    expect(outcome()).toBeNull();
  });

  it("plays a sale found on load when it is a few seconds old", () => {
    const { container } = renderScreen();
    const data = auction("purses");
    deliver({ ...data, live: { ...data.live!, last: sale(NOW - 4_000) } });
    expect(viewOnAir(container)).toBe("sold");
    expect(outcome()).toHaveTextContent(
      "Sold to Riverside Rangers for ₹12,000",
    );
  });

  it("plays each outcome once, for eight seconds", () => {
    const { container } = renderScreen();
    let data = auction("bidding");
    deliver(data);
    expect(outcome()).toBeNull();

    // Sold: the lot closes and the outcome is written.
    data = live(data, { lot: null, last: sale(NOW) });
    expect(viewOnAir(container)).toBe("sold");
    expect(outcome()).toHaveTextContent("Vikram Mehta");
    pass(7_900);
    expect(outcome()).not.toBeNull();
    pass(200);
    expect(outcome()).toBeNull();
    expect(viewOnAir(container)).toBe("purses");

    // The document changes again without a new outcome: nothing replays.
    data = live(data, { screen: "squads", version: 99 });
    data = live(data, { screen: "auto", version: 100 });
    expect(outcome()).toBeNull();

    // The next player goes unsold: a new outcome plays.
    live(data, {
      last: sale(NOW + 60_000, {
        player_id: "p4",
        name: "Aditya Mehta",
        outcome: "unsold",
        team_id: null,
        price: null,
      }),
    });
    expect(outcome()).toHaveTextContent("Aditya Mehta goes unsold");
    pass(8_100);
    expect(outcome()).toBeNull();
  });

  it("plays an outcome over a view the auctioneer is holding", () => {
    const { container } = renderScreen();
    let data = auction("purses");
    deliver({ ...data, live: { ...data.live!, screen: "squads" } });
    expect(viewOnAir(container)).toBe("squads");
    data = live(data, { screen: "squads", last: sale(NOW) });
    expect(viewOnAir(container)).toBe("sold");
    pass(8_100);
    expect(viewOnAir(container)).toBe("squads");
  });

  it("takes a sale off at once when it is undone", () => {
    const { container } = renderScreen();
    let data = auction("bidding");
    deliver(data);
    const lot = data.live!.lot;
    data = live(data, { lot: null, last: sale(NOW) });
    expect(outcome()).not.toBeNull();
    // Undo: the player is back on the block, the outcome is gone.
    live(data, { lot, last: null });
    pass(0);
    expect(outcome()).toBeNull();
    expect(viewOnAir(container)).toBe("lot");
  });

  it("holds each change for ?delay= seconds, the first shown at once", () => {
    const { container } = renderScreen({ delayMs: 10_000 });
    let data = auction("bidding");
    deliver(data);
    expect(bid(container)).toBe("₹19,000");
    // What is drawn is ten seconds old: so is its clock.
    expect(screen.getByRole("timer")).toHaveTextContent("0:34");

    data = live(data, {
      lot: { ...data.live!.lot!, amount: 20_000, team_id: "t1", bids: 11 },
    });
    expect(bid(container)).toBe("₹19,000");
    pass(9_900);
    expect(bid(container)).toBe("₹19,000");
    pass(200);
    expect(bid(container)).toBe("₹20,000");

    // A sale waits as long, then has its full time on screen.
    live(data, { lot: null, last: sale(Date.now()) });
    pass(9_000);
    expect(outcome()).toBeNull();
    pass(1_100);
    expect(outcome()).not.toBeNull();
    pass(7_000);
    expect(outcome()).not.toBeNull();
    pass(1_100);
    expect(outcome()).toBeNull();
  });

  it("draws the demo from its own data, with no listener", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { container } = render(
      <AuctionOverlayClient
        auctionId="demo"
        demo={auction("sold")}
        serverNow={NOW}
      />,
    );
    expect(watches).toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(viewOnAir(container)).toBe("sold");
    expect(outcome()).toHaveTextContent(
      "Sold to Quarry Lane Kites for ₹19,000",
    );
    // It stays up, for a screenshot.
    pass(60_000);
    expect(outcome()).not.toBeNull();
  });

  it("uses the package the link names", () => {
    const { container } = renderScreen({ theme: "summer-bash" });
    deliver(auction("purses"));
    expect(container.querySelector("[data-package]")).toHaveAttribute(
      "data-package",
      "summer-bash",
    );
  });
});

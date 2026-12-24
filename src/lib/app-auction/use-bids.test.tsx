import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auctionData, lot, sale, team, type FixtureOptions } from "~/components/auction/__fixtures__/auction";
import { AIM_MS, AIM_NEW_PLAYER_MS } from "~/lib/auction/aim";
import { summarise } from "~/lib/auction/summary";
import type { AuctionAction, LiveLot } from "~/lib/auction/types";

// The app has its own copy of React: its hooks run in the one that draws here.
vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({ watchDoc: () => () => undefined }));

import { useBids } from "../../../mobile/src/auction/use-bids";
import type { LiveAuction } from "../../../mobile/src/auction/use-live-auction";

/** What went out, and the way to answer it. */
let out: { action: AuctionAction; answer: (ok: boolean) => Promise<void> }[] = [];
let felt: string[] = [];
const send = (action: AuctionAction) => new Promise<boolean>((resolve) => {
  out.push({ action, answer: (ok) => act(async () => resolve(ok)) });
});
const play = (feel: string) => void felt.push(feel);
const NOBODY: ReadonlySet<string> = new Set();

let revs = 0;
/** Lions ("ta") are theirs. Each is news: a state of the auction that comes after the one before. */
function nowOf(options: FixtureOptions = {}, over: Partial<LiveAuction> = {}): LiveAuction {
  const { auction, pool, results, live: at } = auctionData({ ...options, rules: { owner_bidding: true, ...options.rules } });
  const live = at && { ...at, rev: ++revs };
  return {
    there: "here", id: "t1", auction: auction!, pool, results, live, sum: summarise(auction!, pool, results, live), status: live?.status ?? auction!.status,
    line: "good", offset: 0, mine: ["ta"], send, busy: null, own: null, notice: null, refresh: () => undefined, ...over,
  };
}
interface At { now: LiveAuction; up?: boolean; list?: ReadonlySet<string> }
/** The page, with the price it opened at long read. */
function open(first: LiveAuction, rest: Omit<At, "now"> = {}) {
  const { result, rerender, unmount } = renderHook(({ now, up = false, list = NOBODY }: At) => useBids(now, { list, up, play }), { initialProps: { now: first, ...rest } });
  return {
    get bids() { return result.current!; },
    get none() { return result.current === null; },
    hear: (now: LiveAuction, more: Omit<At, "now"> = {}) => rerender({ now, ...rest, ...more }),
    down: () => act(() => result.current!.onPressIn()),
    lift: (key = 0) => act(() => result.current!.press(result.current!.bar.keys[key]!)),
    tap(key = 0) { this.down(); this.lift(key); },
    unmount,
  };
}
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const bidding = (...recent: LiveLot["recent"]) => lot({ recent, bids: recent.length, ...recent.at(-1) });
const by = (team_id: string, amount: number) => ({ team_id, amount });
const theirs = nowOf({ lot: bidding(by("tb", 2_000)) });
const mine = nowOf({ lot: bidding(by("tb", 2_000), by("ta", 2_100)) });
const quicker = nowOf({ lot: bidding(by("tb", 2_000), by("tb", 2_100)) });
const plain = (text?: string) => text?.replace(/\u00a0/g, " ");
const says = (page: ReturnType<typeof open>) => plain(page.bids.bar.keys[0]!.says);

beforeEach(() => {
  vi.useFakeTimers();
  out = [];
  felt = [];
});
afterEach(() => vi.useRealTimers());

describe("an owner's tap", () => {
  it("bids what the key says, once, and is felt when it counts", async () => {
    const page = open(theirs);
    page.tap();
    expect(out.map((o) => o.action)).toEqual([{ type: "bid", team_id: "ta", amount: 2_100 }]);
    page.hear({ ...theirs, busy: "bid" });
    expect(says(page)).toBe("Sending 2,100 pts");
    // Impatient.
    page.tap();
    expect(out).toHaveLength(1);
    expect(felt).toEqual([]);
    page.hear({ ...mine, busy: "bid" });
    expect(felt).toEqual(["sent"]);
    await out[0]!.answer(true);
    page.hear(mine);
    expect(felt).toEqual(["sent"]);
  });

  it("bids nothing when the price moved under the finger, and says what it is now", () => {
    const page = open(theirs);
    page.down();
    page.hear(quicker);
    page.lift();
    expect(out).toEqual([]);
    expect(felt).toEqual(["refused"]);
    expect(plain(page.bids.said?.text)).toBe("Now 2,200 pts. Tap again");
    // And nothing so soon after it that the eye was still on the last one.
    page.tap();
    expect(out).toEqual([]);
    pass(AIM_MS);
    page.tap();
    expect(out.map((o) => o.action)).toEqual([{ type: "bid", team_id: "ta", amount: 2_200 }]);
    expect(page.bids.said).toBeNull();
  });

  it("is taken for a new player after a longer look", () => {
    const page = open(nowOf({ lot: null }));
    page.hear(nowOf({ lot: lot({ seq: 2 }) }));
    pass(AIM_NEW_PLAYER_MS - 50);
    page.tap();
    expect(out).toEqual([]);
    pass(AIM_NEW_PLAYER_MS);
    page.tap();
    expect(out).toHaveLength(1);
  });

  it("has nothing to send without a line, and while they hold the bid", () => {
    const page = open({ ...theirs, line: "none" });
    page.tap();
    page.hear(mine);
    pass(1_000);
    page.tap();
    expect(out).toEqual([]);
    expect(felt).toEqual([]);
  });
});

describe("the answer to it", () => {
  it("refused: felt once, with who was quicker, and then what is left stands there again", async () => {
    const page = open(theirs);
    page.tap();
    const notice = { tone: "error", code: "stale", text: "The price has moved" } as const;
    await out[0]!.answer(false);
    page.hear({ ...theirs, notice });
    expect(page.bids.said?.text).toBe("The price has moved");
    page.hear({ ...quicker, notice });
    expect(page.bids.said?.text).toBe("Tigers were quicker");
    pass(6_000);
    expect(page.bids.said).toBeNull();
    expect(felt).toEqual(["refused"]);
    expect(out).toHaveLength(1);
  });

  it("counted and was passed in one piece of news: outbid, and no more, whatever the answer", async () => {
    for (const ok of [true, false]) {
      const page = open(theirs);
      page.tap();
      const now = nowOf({ lot: bidding(by("tb", 2_000), by("ta", 2_100), by("tb", 2_200)) });
      page.hear(now);
      await out.at(-1)!.answer(ok);
      page.hear({ ...now, notice: ok ? null : { tone: "error", code: "no_connection", text: "No answer" } });
      expect(page.bids.said).toBeNull();
      page.unmount();
    }
    expect(felt).toEqual(["outbid", "outbid"]);
  });

  it("counts by the server's word where the new price is late", async () => {
    const page = open(theirs);
    page.tap();
    await out[0]!.answer(true);
    expect(felt).toEqual(["sent"]);
    page.hear(mine);
    expect(felt).toEqual(["sent"]);
  });
});

describe("the server has their bid, and no news of it comes", () => {
  it("stays on its way and is not asked for again", async () => {
    const page = open(theirs);
    page.tap();
    page.hear({ ...theirs, busy: "bid" });
    // After some seconds nothing waits for the news any more.
    await out[0]!.answer(true);
    page.hear(theirs);
    expect(says(page)).toBe("Sending 2,100 pts");
    page.tap();
    expect(out).toHaveLength(1);
    page.hear(mine);
    expect(says(page)).toBe("You hold the bid");
    expect(felt).toEqual(["sent"]);
  });

  it("any news ends it: also an Undo that gives the old price back, or a new start with the same numbers", async () => {
    const at = (rev: number, lot: LiveLot | null) => {
      const now = nowOf({ lot });
      return { ...now, live: { ...now.live!, rev } };
    };
    for (const [news, key] of [
      [[at(5, bidding(by("tb", 2_000)))], "Bid 2,100 pts"],
      [[at(1, null), at(2, lot()), at(3, bidding(by("tb", 200)))], "Bid 300 pts"],
    ] as const) {
      const page = open(at(3, bidding(by("tb", 2_000))));
      page.tap();
      await out.at(-1)!.answer(true);
      expect(says(page)).toBe("Sending 2,100 pts");
      for (const now of news) page.hear(now);
      expect(says(page)).toBe(key);
      page.unmount();
    }
  });
});

describe("the auction moves on while their bid has no answer yet", () => {
  const bid = (amount: number) => ({ type: "bid", team_id: "ta", amount });

  it("somebody was quicker: felt and said at once, the next one can go, and the old answer adds nothing", async () => {
    const page = open(theirs);
    page.tap();
    page.hear({ ...theirs, busy: "bid" });
    page.hear(quicker);
    expect(felt).toEqual(["refused"]);
    expect(page.bids.said?.text).toBe("Tigers were quicker");
    pass(AIM_MS);
    expect(says(page)).toBe("Bid 2,200 pts");
    page.tap();
    expect(out.map((o) => o.action)).toEqual([bid(2_100), bid(2_200)]);
    page.hear({ ...quicker, busy: "bid" });
    expect(page.bids.said).toBeNull();
    await out[0]!.answer(false);
    expect(felt).toEqual(["refused"]);
    await out[1]!.answer(true);
    expect(felt).toEqual(["refused", "sent"]);
  });

  it("no answer comes at all: what has been felt and read by then is not told again", async () => {
    const page = open(theirs);
    page.tap();
    page.hear(quicker);
    pass(25_000);
    await out[0]!.answer(false);
    page.hear({ ...quicker, notice: { tone: "error", code: "no_connection", text: "No answer" } });
    expect(page.bids.said).toBeNull();
    expect(felt).toEqual(["refused"]);
  });

  it("somebody else is up: the key is free for them, and nothing is felt or said of the last one", async () => {
    const page = open(theirs);
    page.tap();
    page.hear(nowOf({ lot: lot({ seq: 2 }) }));
    pass(AIM_NEW_PLAYER_MS);
    page.tap();
    expect(out.map((o) => o.action)).toEqual([bid(2_100), bid(200)]);
    await out[0]!.answer(false);
    expect(felt).toEqual([]);
    expect(page.bids.said).toBeNull();
  });

  it("sold before it got there: that is felt while nobody else is up", async () => {
    const page = open(theirs);
    page.tap();
    page.hear(nowOf({ last: { seq: 1, player_id: "p1", name: "Asha Rao", outcome: "sold", team_id: "tb", price: 2_000, at: "2026-12-16T10:05:00.000Z" } }));
    await out[0]!.answer(false);
    expect(felt).toEqual(["refused"]);
  });

  it("taken back by the auctioneer, and somebody else bids as much: nobody was quicker", async () => {
    const page = open(theirs);
    page.tap();
    page.hear(mine);
    await out[0]!.answer(true);
    page.hear(nowOf({ lot: bidding(by("tb", 2_000)) }));
    page.hear(nowOf({ lot: bidding(by("tb", 2_000), by("tb", 2_100)) }));
    expect(page.bids.said).toBeNull();
    expect(felt).toEqual(["sent"]);
  });
});

describe("an amount set beside the key", () => {
  it("is bid at once: it was their own tap that changed the key", () => {
    const page = open(theirs);
    act(() => page.bids.choose(2_500));
    expect(says(page)).toBe("Bid 2,500 pts");
    page.tap();
    expect(out.map((o) => o.action)).toEqual([{ type: "bid", team_id: "ta", amount: 2_500 }]);
  });

  it("goes when the price has passed it, and an Undo does not bring it back", () => {
    const page = open(theirs);
    act(() => page.bids.choose(2_500));
    page.hear(quicker);
    expect(page.bids.chosen).toBe(2_500);
    page.hear(nowOf({ lot: bidding(by("tb", 2_000), by("tb", 2_500)) }));
    expect(page.bids.chosen).toBeNull();
    page.hear(theirs);
    expect(says(page)).toBe("Bid 2,100 pts");
  });

  it("offers no more than their richer team can pay", () => {
    const teams = [team("ta", "Lions", "owner-a"), team("tb", "Tigers"), team("tc", "Bears", "owner-a")];
    const page = open(nowOf({ teams, lot: bidding(by("tb", 2_000)), sales: [sale("p3", "Chetan Shah", "ta", 6_000)] }, { mine: ["ta", "tc"] }));
    expect(page.bids.most).toBe(9_800);
    page.tap(1);
    expect(out.map((o) => o.action)).toEqual([{ type: "bid", team_id: "tc", amount: 2_100 }]);
  });
});

describe("what comes by itself", () => {
  it("is felt once, and not for what stood there as the page opened", () => {
    const page = open(mine, { list: new Set(["p2"]) });
    page.hear({ ...mine });
    expect(felt).toEqual([]);
    page.hear(nowOf({ lot: bidding(by("ta", 2_100), by("tb", 2_200)) }));
    page.hear(nowOf({ last: { seq: 1, player_id: "p1", name: "Asha Rao", outcome: "sold", team_id: "ta", price: 2_300, at: "2026-12-16T10:05:00.000Z" } }));
    page.hear(nowOf({ lot: lot({ seq: 2, player_id: "p2", name: "Bala Iyer" }) }));
    expect(felt).toEqual(["outbid", "won", "wanted"]);
    expect(page.bids.wanted).toBe(true);
  });

  it("is nothing for who only follows", () => {
    const page = open({ ...theirs, mine: [] });
    page.hear({ ...mine, mine: [] });
    expect(page.none).toBe(true);
    expect(felt).toEqual([]);
  });

  it("calls them from what they type for somebody new and for a bid gone past theirs, not for the line", () => {
    const passed = nowOf({ lot: bidding(by("tb", 2_000), by("ta", 2_100), by("tb", 2_200)) });
    const page = open(theirs);
    const after = (...news: LiveAuction[]) => news.map((now) => { page.hear(now); return page.bids.look; });
    // A bid that the auctioneer took for them is nothing to stop typing for.
    const [before, held, outbid] = after(theirs, mine, passed);
    expect(held).toBe(before);
    expect(outbid).not.toBe(held);
    const same = after({ ...passed, line: "old" }, { ...passed, line: "none" }, passed, nowOf({ status: "paused", lot: passed.live!.lot }));
    expect(new Set(same)).toEqual(new Set([outbid]));
    expect(after(nowOf({ lot: lot({ seq: 2 }) }))).not.toContain(outbid);
  });

  it("says on the key when nobody more comes up", () => {
    const sales = ["p1", "p2", "p3"].map((id) => sale(id, id, "tb", 200));
    const last = (reoffer_unsold: boolean) => nowOf({ sales, unsold: ["p4"], rules: { reoffer_unsold } });
    const page = open(last(false));
    expect(says(page)).toBe("Everybody has come up");
    page.hear(last(true));
    expect(says(page)).toBe("The first player is coming");
  });

  it("no bar before the start and after the end", () => {
    for (const status of ["setup", "finished"] as const) expect(open(nowOf({ status })).none).toBe(true);
  });

  it("closes a player whose clock ran out, if the auctioneer's phone did not", () => {
    const rules = { auto_close: true, timer_seconds: 20 };
    const over = nowOf({ rules, lot: bidding(by("ta", 2_000)) });
    const page = open(over, { up: true });
    pass(2_400);
    expect(out).toEqual([]);
    pass(1_700);
    expect(out.map((o) => o.action)).toEqual([{ type: "close" }]);
    page.unmount();
    // Where the auctioneer takes the bids, an owner's phone ends nothing.
    open(nowOf({ rules: { ...rules, owner_bidding: false }, lot: over.live!.lot }), { up: true });
    pass(10_000);
    expect(out).toHaveLength(1);
  });
});

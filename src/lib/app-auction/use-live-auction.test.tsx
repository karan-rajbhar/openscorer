import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionDoc, LiveDoc, LiveLot } from "~/lib/auction/types";

// The app has its own copy of React: its hooks run in the one that draws here.
vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));
type Said = "connecting" | "connected" | "error" | "paused";
/** The four listeners, by their table: the test says what each hears. */
const ears = new Map<string, { next: (data: unknown) => void; status?: (said: Said) => void }>();
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, table: string, _id: string, ear: { next: (data: unknown) => void }) => {
    ears.set(table, ear);
    return () => ears.delete(table);
  },
}));

const who = vi.hoisted(() => ({ user: null as { id: string } | null, loading: false, viewer: undefined as { organiser: boolean } | null | undefined }));
const screen = vi.hoisted(() => ({ on: false, warm: false }));
const line = vi.hoisted(() => ({ down: false, watchers: new Set<() => void>(), cameThrough: vi.fn() }));
const clock = vi.hoisted(() => ({ ahead: null as number | null, watched: 0, heard: [] as string[] }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: who.user, loading: who.loading }) }));
vi.mock("~/lib/hooks/useWakeLock", () => ({ useWakeLock: (on: boolean) => { screen.on = on; } }));
vi.mock("~/lib/hooks/useKeepConnectionWarm", () => ({ useKeepConnectionWarm: (on: boolean) => { screen.warm = on; } }));
vi.mock("../../../mobile/src/data/tournament", () => ({ useViewerQuery: () => ({ data: who.viewer }) }));
vi.mock("../../../mobile/src/matches/line", () => ({
  lineDown: () => line.down,
  watchLine: (changed: () => void) => { line.watchers.add(changed); return () => line.watchers.delete(changed); },
  cameThrough: line.cameThrough,
}));
vi.mock("../../../mobile/src/auction/server-clock", () => ({
  serverAhead: () => clock.ahead,
  heardChange: (stamp: string) => clock.heard.push(stamp),
  watchServerClock: () => { clock.watched++; return () => { clock.watched--; }; },
}));

import { useLiveAuction, useOrganiser, type LiveAuction } from "../../../mobile/src/auction/use-live-auction";

const auction = (over: Partial<AuctionDoc> = {}) => ({
  tournament_id: "t1", name: "Harvest Cup", status: "live", rules: { ...defaultRules(), owner_bidding: true },
  teams: [{ id: "a", name: "Lions", short_name: "LIO", logo_url: null, owners: [{ id: "owner", name: "Asha" }] }, { id: "b", name: "Tigers", short_name: null, logo_url: null, owners: [] }],
  owner_ids: ["owner"], ...over,
});
const lot = (over: Partial<LiveLot> = {}): LiveLot => ({
  seq: 1, player_id: "p1", name: "Ravi", category_id: null, base: 1_000, reoffer: false, bids: 0, amount: null, team_id: null, deadline: null, opened_at: "", recent: [], ...over,
});
const live = (over: Partial<LiveDoc> = {}) => ({
  status: "live", lot: lot(), last: null, undo: null, teams: [], lots: 1, draw_from: null, screen: "auto", rev: 4, results_version: 0, version: 4, recent_command_ids: [], updated_at: "2026-12-24T12:00:00.000Z", ...over,
});
const player = (id: string, name: string) => ({ id, name });

const hear = (table: string, data: unknown) => act(() => ears.get(table)!.next(data));
const say = (said: Said) => act(() => ears.get("auction_live")!.status!(said));
/** All four answer, and the line is there. */
function answered(over: { auction?: unknown; live?: unknown } = {}) {
  say("connected");
  hear("auctions", "auction" in over ? over.auction : auction());
  hear("auction_pool", { players: [player("p1", "Ravi"), player("p2", "Kiran")] });
  hear("auction_results", { sales: [], unsold: [], adjustments: {}, version: 0 });
  hear("auction_live", "live" in over ? over.live : live());
}
const open = (runs = false) => renderHook(() => useLiveAuction("t1", { runs })).result;
const here = (now: ReturnType<typeof open>) => { expect(now.current.there).toBe("here"); return now.current as LiveAuction; };

beforeEach(() => {
  ears.clear();
  line.watchers.clear();
  Object.assign(who, { user: null, viewer: undefined, loading: false });
  line.down = false;
  Object.assign(clock, { ahead: null, watched: 0, heard: [] });
});

describe("the auction behind both its pages", () => {
  it("is there once all of it has answered, with one listener for each document", () => {
    const now = open();
    expect(now.current.there).toBe("loading");
    expect([...ears.keys()].sort()).toEqual(["auction_live", "auction_pool", "auction_results", "auctions"]);
    say("connected");
    hear("auctions", auction());
    // Nobody up, it would say, while the player is on the way.
    expect(now.current.there).toBe("loading");
    answered();
    expect(here(now).sum.on_block?.name).toBe("Ravi");
    expect(here(now).status).toBe("live");
  });

  it("tells a tournament without an auction from a line without an answer", () => {
    const now = open();
    const none = () => ["auctions", "auction_pool", "auction_results", "auction_live"].forEach((table) => hear(table, null));
    // The phone's own empty store answers.
    say("connecting");
    none();
    expect(now.current.there).toBe("failed");
    // The line is back, and there is an auction after all.
    answered();
    expect(now.current.there).toBe("here");
    none();
    expect(now.current.there).toBe("missing");
  });

  it("says that a price may be old once it was loaded, and that nothing gets through", () => {
    const now = open();
    answered();
    expect(here(now).line).toBe("good");
    for (const said of ["connecting", "error", "paused"] as const) {
      say(said);
      expect(here(now).line).toBe("old");
    }
    line.down = true;
    act(() => line.watchers.forEach((changed) => changed()));
    expect(here(now).line).toBe("none");
    line.down = false;
    act(() => line.watchers.forEach((changed) => changed()));
    say("connected");
    expect(here(now).line).toBe("good");
  });

  it("knows by the next price that the line carries again, and not by what the phone still had", () => {
    open();
    answered();
    line.cameThrough.mockClear();
    say("connecting");
    // The price of before, out of the phone's own store.
    hear("auction_live", live());
    expect(line.cameThrough).not.toHaveBeenCalled();
    hear("auction_live", live({ version: 5, updated_at: "2026-12-24T12:00:09.000Z" }));
    say("connected");
    expect(line.cameThrough).toHaveBeenCalledTimes(1);
    // A line that was silent for a moment only: the listener never knew.
    hear("auction_live", live({ version: 6, updated_at: "2026-12-24T12:00:12.000Z" }));
    expect(line.cameThrough).toHaveBeenCalledTimes(2);
  });

  it("asks for the line and the server's time only while an auction goes on", () => {
    const now = open();
    expect(clock.watched).toBe(1);
    answered({ auction: auction({ status: "setup" }), live: null });
    expect(here(now).status).toBe("setup");
    expect([clock.watched, line.watchers.size]).toEqual([0, 0]);
    answered({ live: live({ status: "paused" }) });
    expect([clock.watched, line.watchers.size]).toEqual([1, 1]);
    // Each change tells the time.
    hear("auction_live", live({ updated_at: "2026-12-24T12:00:09.000Z" }));
    expect(clock.heard).toEqual(["2026-12-24T12:00:00.000Z", "2026-12-24T12:00:09.000Z"]);
    answered({ live: live({ status: "finished" }) });
    expect([clock.watched, line.watchers.size]).toEqual([0, 0]);
  });

  it("keeps the screen on for who works with it, and the connection for who sends", () => {
    open();
    answered();
    expect(screen).toEqual({ on: false, warm: false });
    who.user = { id: "owner" };
    const now = open();
    answered();
    expect(here(now).mine).toEqual(["a"]);
    expect(screen).toEqual({ on: true, warm: true });
    // The auctioneer takes the bids: this phone sends none.
    hear("auctions", auction({ rules: defaultRules() }));
    expect(screen).toEqual({ on: true, warm: false });
    hear("auction_live", live({ status: "paused" }));
    expect(screen).toEqual({ on: false, warm: false });
    who.user = { id: "organiser" };
    open(true);
    answered({ auction: auction({ rules: defaultRules() }) });
    expect(screen).toEqual({ on: true, warm: true });
  });

  it("follows who is signed in", () => {
    who.user = { id: "owner" };
    const { result, rerender } = renderHook(() => useLiveAuction("t1"));
    answered();
    expect(here(result).mine).toEqual(["a"]);
    who.user = null;
    rerender();
    expect(here(result).mine).toEqual([]);
    expect(screen.on).toBe(false);
  });

  it("knows an organiser once the server has said so, and nobody by a guess", () => {
    const organiser = (user: string | null, viewer?: { organiser: boolean } | null, loading = false) => {
      Object.assign(who, { user: user && { id: user }, viewer, loading });
      return renderHook(() => useOrganiser("t1")).result.current;
    };
    expect([organiser(null, undefined, true), organiser("asha")]).toEqual([undefined, undefined]);
    expect([organiser("asha", { organiser: true }), organiser("asha", { organiser: false }), organiser("asha", null)]).toEqual([true, false, false]);
    // Signed out: nobody is asked.
    expect(organiser(null)).toBe(false);
  });

  it("works the lists out once for each player, not again with each bid", () => {
    const now = open();
    answered();
    const before = here(now).sum;
    hear("auction_live", live({ rev: 5, lot: lot({ bids: 1, amount: 1_000, team_id: "a" }) }));
    expect(here(now).live?.lot?.amount).toBe(1_000);
    expect(here(now).sum).toBe(before);
    hear("auction_live", live({ rev: 9, lot: lot({ seq: 2, player_id: "p2", name: "Kiran" }) }));
    expect(here(now).sum.on_block?.name).toBe("Kiran");
  });
});

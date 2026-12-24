import { describe, expect, it } from "vitest";
import { copiedSaid, finishSaid, overSaid, placeRefusal, putBackSaid, removeSaid, squadsDue, squadsSaid, undoEnds, waitsFor } from "../../../mobile/src/auction/sheet-words";
import type { LiveAuction } from "../../../mobile/src/auction/use-live-auction";
import { auctionData, lot, sale } from "~/components/auction/__fixtures__/auction";
import { shortRefusal } from "~/lib/auction/errors";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionDoc, LiveDoc, LiveLot } from "~/lib/auction/types";

const rules = { ...defaultRules(), categories: [{ id: "m", name: "Marquee", base_price: 5_000, max_per_team: 2 }] };
const auction = { rules } as AuctionDoc;
const live = (more: Partial<LiveDoc> = {}) => ({ lot: null, last: null, undo: null, teams: [{ id: "a", spent: 38_000, count: 5, cats: { m: 2 } }, { id: "b", spent: 20_000, count: 15, cats: {} }], ...more }) as LiveDoc;
const last = { seq: 7, player_id: "asha", name: "Asha Rao", outcome: "sold", team_id: "a", price: 12_000, at: "" } as const;

describe("what the auctioneer changes by hand", () => {
  it("waits for the player who is up, for the line and for the start", () => {
    const now = (more: Partial<Pick<LiveAuction, "status" | "live" | "line">>) => waitsFor({ status: "live", live: live(), line: "good", ...more });
    expect([now({}), now({ status: "paused" }), now({ line: "old" })]).toEqual([null, null, null]);
    expect(now({ live: live({ lot: {} as LiveLot }) })).toBe("Finish with this player first");
    expect(now({ line: "none" })).toBe("No connection just now");
    expect(now({ status: "finished" })).toBe("The auction is not running");
  });

  it("is refused by the rules of a bid, before it is sent", () => {
    const why = (team: string, category_id: string | null, price: number | null) => placeRefusal({ auction, live: live() }, team, { category_id }, price);
    // A captain costs nothing.
    expect([why("a", null, 0), why("a", null, 4_500)]).toEqual([null, null]);
    expect([null, 0.5, -1, 2_000_000_000].map((price) => why("a", null, price))).toEqual(Array(4).fill("bad_amount"));
    expect([why("a", "m", 0), why("b", null, 0)].map((code) => shortRefusal(code!))).toEqual(["Category limit reached", "Squad full"]);
    expect([why("a", null, 62_001), why("gone", null, 0)]).toEqual(["purse_exceeded", "unknown_team"]);
  });

  it("says that it ends Undo, and where Undo is the better way", () => {
    expect(undoEnds(live({ last, undo: 7 }))).toBe("After this, Undo no longer brings Asha Rao back.");
    expect(undoEnds(live({ last, undo: 7 }), "binod")).toBe("After this, Undo no longer brings Asha Rao back.");
    expect(undoEnds(live({ last, undo: 7 }), "asha")).toBe("Undo brings them up again with all their bids. This does not.");
    // Nothing that Undo would bring back.
    expect([undoEnds(null), undoEnds(live({ last }), "asha")]).toEqual([null, null]);
  });
});

describe("what is asked once", () => {
  it("names what a player put back does", () => {
    expect(putBackSaid({ price: 12_000 }, "Lions", rules)).toBe("They leave Lions, which gets 12,000\u00a0pts back, and can come up again.");
    expect(putBackSaid({ price: 0 }, "Lions", rules)).toBe("They leave Lions and can come up again.");
    // The squads went into the teams before: only a trade takes anybody out of one again.
    expect(putBackSaid({ price: 0 }, "Lions", rules, true)).toBe("They leave Lions and can come up again. If they are in the squad on the team's page by now, take them out there too.");
  });

  it("says before the end who has not come up", () => {
    expect(finishSaid(2, "Tigers has fewer than 3 players.")).toBe(
      "2 players have not come up. Tigers has fewer than 3 players. You can open it again later.",
    );
    expect([12, 1, 0].map((left) => finishSaid(left, null))).toEqual([
      "12 players have not come up. You can open it again later.",
      "1 player has not come up. You can open it again later.",
      "You can open it again later.",
    ]);
  });

  it("names what goes with an auction that is removed, and what stays", () => {
    expect(removeSaid(96)).toBe("Its rules, the list of 96 players and any names sent in go with it. The teams and the players' own pages stay.");
    expect(removeSaid(1)).toContain("the list of 1 player and");
    expect(removeSaid(0)).toBe("Its rules and any names sent in go with it. The teams and the players' own pages stay.");
  });

  it("names what goes when the bidding starts over, and what stays", () => {
    const over = (options: Parameters<typeof auctionData>[0], more: { trades?: number; synced?: boolean } = {}) => {
      const { auction, results, live: at } = auctionData(options);
      return overSaid({ auction: { ...auction!, squads_synced_at: more.synced ? "2026-12-16T10:00:00.000Z" : null }, results: { ...results!, trades: Array(more.trades ?? 0).fill({}) }, live: at });
    };
    const early = { ...sale("p1", "Asha Rao", "ta", 0), kind: "pre" as const };
    const sold = [sale("p2", "Bala Iyer", "ta", 300), { ...sale("p3", "Chetan Shah", "tb", 0), kind: "direct" as const }];
    expect(over({ sales: [early, ...sold], lot: lot({ player_id: "p4", name: "Dev Patel" }) }, { trades: 2 })).toEqual([
      "All bids are deleted. 2 players leave their teams, 2 trades are taken back and Dev Patel comes off the block. This cannot be undone.",
      "The rules, the teams with their owners and the list of players stay. So does the 1 player placed before the start.",
    ]);
    expect(over({ sales: [early, { ...early, player_id: "p2" }, sold[1]!], status: "finished" }, { trades: 1, synced: true })).toEqual([
      "All bids are deleted. 1 player leaves their team and 1 trade is taken back. This cannot be undone.",
      "The rules, the teams with their owners and the list of players stay. So do the 2 players placed before the start.",
      "Squads you have already put into the teams stay as they are. Who goes to another team the next time stands in both: take them out on the team's page.",
    ]);
    // Begun, and nobody sold yet.
    expect(over({})).toEqual([
      "All bids are deleted. This cannot be undone.",
      "The rules, the teams with their owners and the list of players stay.",
    ]);
  });
});

describe("under \"Put the squads into the teams\"", () => {
  const at = (minute: number) => `2026-12-16T10:0${minute}:00.000Z`;
  const by = (synced: number | null, sales: number[], trades: number[] = []) => {
    const { auction, results } = auctionData();
    return { auction: { ...auction!, squads_synced_at: synced === null ? null : at(synced) }, results: { ...results!, sales: sales.map((m) => ({ ...sale("p1", "Asha Rao", "ta", 0), at: at(m) })), trades: trades.map((m) => ({ at: at(m) }) as never) } };
  };
  const said = (...of: Parameters<typeof by>) => squadsSaid(by(...of));

  it("says what it is for, and that it is done", () => {
    expect(said(null, [1])).toBe("Then matches and scoring use them");
    expect(said(5, [1, 4], [3])).toBe("They are in. Do it again after a change");
  });

  it("asks for it again after a trade, and after the bidding started over", () => {
    expect(said(5, [1, 4], [3, 6])).toBe("The squads have changed since. Put them in again");
    expect(said(5, [7])).toBe("The squads have changed since. Put them in again");
  });

  it("they are the next thing to do until the teams have them as the auction left them", () => {
    const due = (...of: Parameters<typeof by>) => squadsDue({ ...by(...of), sum: { sold: of[1].length } });
    expect([due(null, [1]), due(5, [1, 4], [3, 6]), due(5, [7])]).toEqual([true, true, true]);
    expect(due(5, [1, 4], [3])).toBe(false);
    // Nobody is in one: the server would refuse.
    expect([due(null, []), due(5, [])]).toEqual([false, false]);
  });
});

describe("after the squads went into the teams", () => {
  const sync = { added: 0, removed: 0, missing: [], skipped: [], team_ids: [], covered: 4 };

  it("says what was done", () => {
    expect(copiedSaid({ ...sync, added: 12 })).toEqual({ done: "12 added to squads", left: [] });
    expect(copiedSaid({ ...sync, added: 2, removed: 1 }).done).toBe("2 added to squads, 1 moved out");
    expect(copiedSaid(sync).done).toBe("The squads are as the auction left them");
  });

  it("names whom it left out, and says nothing was done where nothing was", () => {
    const said = copiedSaid({ ...sync, covered: 0, skipped: [{ team_id: "a", name: "Ash Rooks" }, { team_id: "b", name: "Bay Crows" }], missing: ["Ola Reed"] });
    expect(said.done).toBeNull();
    expect(said.left).toEqual([
      "Not yours to change: Ash Rooks, Bay Crows. Whoever runs one of them can do it from the auction's page.",
      "Their profile is gone: Ola Reed.",
    ]);
    expect(copiedSaid({ ...sync, skipped: [{ team_id: "a", name: "Ash Rooks" }] }).left[0]).toContain("Whoever runs that team");
  });
});

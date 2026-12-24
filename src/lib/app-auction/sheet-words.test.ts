import { describe, expect, it } from "vitest";
import { copiedSaid, finishSaid, placeRefusal, putBackSaid, removeSaid, undoEnds, waitsFor } from "../../../mobile/src/auction/sheet-words";
import type { LiveAuction } from "../../../mobile/src/auction/use-live-auction";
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

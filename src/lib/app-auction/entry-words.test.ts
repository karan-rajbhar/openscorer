import { describe, expect, it } from "vitest";
import { bidFor, entryPlace, entryRows } from "../../../mobile/src/auction/entry-words";
import type { CupMatch, TournamentPage } from "../../../mobile/src/data/tournament";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionDoc, AuctionTeam } from "~/lib/auction/types";

type State = TournamentPage["tournament"]["auction_status"];

const cup = (auction_status: State, { status = "ongoing", played = false } = {}) => ({
  tournament: { id: "cup", status, auction_status } as TournamentPage["tournament"],
  matches: (played ? ["completed", "scheduled"] : ["scheduled"]).map((s) => ({ status: s }) as CupMatch),
});
const team = (name: string, ...owners: string[]) => ({ id: name, name, owners: owners.map((id) => ({ id, name: null })) }) as AuctionTeam;
const auction = (owner_bidding = true) => ({ rules: { ...defaultRules(), owner_bidding }, teams: [team("Thunder", "asha"), team("Lions", "binod", "asha-too"), team("Hawks", "binod")] }) as AuctionDoc;

const BOARD = "/tournaments/cup/auction";
const RUN = `${BOARD}/run`;

describe("where the way to the auction stands", () => {
  it("is on the Overview until it is over and the first match has begun, then with the teams", () => {
    for (const state of ["setup", "live", "paused", "finished"] as const) expect(entryPlace(cup(state)), state).toBe("overview");
    expect(entryPlace(cup("finished", { played: true }))).toBe("teams");
    // One that is held in mid-season.
    expect(entryPlace(cup("live", { played: true }))).toBe("overview");
  });

  it("is nowhere without an auction, nor for one that never began when the tournament closed", () => {
    expect([undefined, null].map((state) => entryPlace(cup(state)))).toEqual([null, null]);
    expect(entryPlace(cup("setup", { status: "completed" }))).toBeNull();
    expect(entryPlace(cup("finished", { status: "completed" }))).toBe("overview");
  });
});

describe("the way to the auction, by who is looking", () => {
  const rows = (state: State, who: Parameters<typeof entryRows>[1], more?: Parameters<typeof cup>[1]) => entryRows(cup(state, more), who);
  const anybody = { organiser: false, auction: auction(), userId: "chitra" };
  const signedOut = { organiser: false };
  const owner = { organiser: false, auction: auction(), userId: "asha" };
  const organiser = { organiser: true, auction: auction(), userId: "chitra" };

  it("leads the organisers to what is still to do, the owners to the players, and nobody else before the start", () => {
    expect(rows("setup", organiser)).toEqual([{ title: "Get the auction ready", to: RUN }]);
    expect(rows("setup", owner)).toEqual([{ title: "The player auction is coming", note: "Look at the players, mark whom you want", to: BOARD }]);
    expect([rows("setup", anybody), rows("setup", signedOut)]).toEqual([[], []]);
  });

  it("says while it is on what each can do there", () => {
    const on = "The player auction is on";
    for (const state of ["live", "paused"] as const) {
      expect(rows(state, organiser)).toEqual([{ title: on, note: "Run the auction", to: RUN }]);
      expect(rows(state, owner)).toEqual([{ title: on, note: "Bid for Thunder", to: BOARD }]);
      expect(rows(state, { ...owner, auction: auction(false) })).toEqual([{ title: on, note: "Your money and your list", to: BOARD }]);
      expect(rows(state, anybody)).toEqual([{ title: on, note: "Follow the bids", to: BOARD }]);
      expect(rows(state, signedOut)).toEqual([{ title: on, note: "Follow the bids", to: BOARD }]);
    }
  });

  // Not the auctioneer's keys for who only came to bid, and the other way round.
  it("has both ways for an organiser who owns a team", () => {
    const both = { ...organiser, userId: "asha" };
    expect(rows("live", both)).toEqual([{ title: "The player auction is on", note: "Bid for Thunder", to: BOARD }, { title: "Run the auction", to: RUN }]);
    expect(rows("setup", both).map((r) => r.to)).toEqual([RUN, BOARD]);
  });

  it("leads to the squads once it is over, and the organisers to what comes after", () => {
    const over = { title: "The player auction", note: "Who went where, and for how much" };
    expect([rows("finished", anybody), rows("finished", owner)]).toEqual([[{ ...over, to: BOARD }], [{ ...over, to: BOARD }]]);
    expect(rows("finished", organiser)).toEqual([{ ...over, to: RUN }]);
    // Closed, there is nothing left to run; one nobody finished is over too.
    expect(rows("finished", organiser, { status: "completed" })).toEqual([{ ...over, to: BOARD }]);
    expect(rows("paused", organiser, { status: "completed" })).toEqual([{ ...over, to: BOARD }]);
  });
});

it("names the teams somebody bids for", () => {
  expect(bidFor(auction(), ["Thunder"])).toBe("Bid for Thunder");
  expect(bidFor(auction(), ["Lions", "Hawks"])).toBe("Bid for Lions and Hawks");
  expect(bidFor(auction(), ["Lions", "Hawks", "Thunder"])).toBe("Bid for your 3 teams");
  expect([bidFor(auction(), []), bidFor(auction(false), ["Thunder"])]).toEqual([null, null]);
});

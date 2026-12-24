import { describe, expect, it } from "vitest";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionTeam, PoolPlayer } from "~/lib/auction/types";
import { fewOf, FIRST_TIME, NEXT, noOwnerSaid, readyOf } from "../../../mobile/src/auction/setup/ready-words";

const NAMES = ["Lions", "Tigers", "Falcons", "Crows"];
/** The first so many of them; `owned`: those somebody signed in bids for. */
const teams = (n: number, owned: string[] = []) => NAMES.slice(0, n).map((name) => ({ id: name, name, owners: owned.includes(name) ? [{ id: "o", name: "Asha Rao" }] : [] }) as unknown as AuctionTeam);
const players = (n: number) => ({ players: Array(n).fill({}) as PoolPlayer[] });
const auction = (n: number, rules = {}, owned?: string[]) => ({ rules: { ...defaultRules(), ...rules }, teams: teams(n, owned) });

describe("the one large key before the start", () => {
  const next = (...of: Parameters<typeof readyOf>) => { const { next: key } = readyOf(...of); return key && NEXT[key]; };

  it("is what is still missing, one after the other, and then the start", () => {
    expect(next(auction(0), players(0))).toBe("Choose the teams");
    expect(next(auction(1), players(60))).toBe("Choose the teams");
    expect(next(auction(4), players(0))).toBe("Add the players");
    expect(next(auction(4), players(60))).toBe("Start the auction");
  });

  it("is not there before the players were read: 60 may be in", () => {
    expect(next(auction(4), null)).toBeNull();
    // Of the teams it is known.
    expect(next(auction(1), null)).toBe("Choose the teams");
  });

  it("waits for no owner, and for no full squads: the auctioneer can bid for a team, and start with a few", () => {
    const bids = auction(4, { owner_bidding: true });
    expect(readyOf(bids, players(1)).rows.find((row) => row.key === "owners")).toMatchObject({ done: false });
    expect(next(bids, players(1))).toBe("Start the auction");
  });
});

it("what there is to do stands first, and the rules, which are always there, last", () => {
  const keys = (rules = {}) => readyOf(auction(2, rules), players(1)).rows.map((row) => row.key);
  expect(keys()).toEqual(["players", "teams", "rules"]);
  expect(keys({ owner_bidding: true })).toEqual(["players", "teams", "owners", "rules"]);
});

it("the first time it is said what an auction is, and that no money moves", () => {
  expect(FIRST_TIME).toContain("Nothing is charged");
});

describe("too few players for the squads", () => {
  it("says how many that is for each team, and what could be asked for instead", () => {
    expect(fewOf(auction(4), players(24))).toEqual({ said: "24 players for 4 teams is 6 each", rule: "The rules ask for at least 11 in a squad.", offer: 6 });
    // Whoever is over goes to one of them all the same.
    expect(fewOf(auction(4), players(27))).toMatchObject({ said: "27 players for 4 teams is 6 each", offer: 6 });
  });

  it("offers nothing where not every team gets one", () => {
    expect(fewOf(auction(4), players(3))).toMatchObject({ said: "3 players for 4 teams is not one each", offer: null });
    expect(fewOf(auction(4), players(1))).toMatchObject({ said: "1 player for 4 teams is not one each", offer: null });
  });

  it("is nothing where there are enough, none yet, or no teams to share them", () => {
    expect(fewOf(auction(4), players(44))).toBeNull();
    expect(fewOf(auction(4), players(0))).toBeNull();
    expect(fewOf(auction(4), null)).toBeNull();
    expect(fewOf(auction(1), players(5))).toBeNull();
  });
});

describe("a team without an owner, said once more as the auction starts", () => {
  const bids = (n: number, owned?: string[]) => noOwnerSaid(auction(n, { owner_bidding: true }, owned));

  it("can be bid for by the auctioneer", () => {
    expect(bids(4, ["Lions", "Tigers"])).toBe("Falcons and Crows have no owner signed in. You can bid for them yourself.");
    expect(bids(4, ["Lions", "Tigers", "Crows"])).toBe("Falcons has no owner signed in. You can bid for it yourself.");
    expect(bids(4, ["Tigers"])).toBe("Lions and 2 more have no owner signed in. You can bid for them yourself.");
    expect(bids(4)).toBe("No team has an owner signed in. You can bid for all of them yourself.");
  });

  it("is nothing where each has one, or where owners do not bid", () => {
    expect(bids(2, ["Lions", "Tigers"])).toBeNull();
    expect(noOwnerSaid(auction(4))).toBeNull();
  });
});

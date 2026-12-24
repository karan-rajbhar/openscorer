import { describe, expect, it } from "vitest";
import { askedFor, askingSaid, fixedSaid, goneSaid, leftOutSaid, lostSaid, ownersOffSaid, ownersSaid, tickedOf } from "../../../mobile/src/auction/setup/teams-words";
import { auctionData, lot, sale, team } from "~/components/auction/__fixtures__/auction";
import { summarise } from "~/lib/auction/summary";

const owned = (...names: (string | null)[]) => ({ owners: names.map((name, i) => ({ id: `o${i}`, name })) });

describe("who bids for a team, under its name", () => {
  it("names who has signed in, and who was only asked", () => {
    expect(ownersSaid(owned(), [])).toBe("No owner yet");
    expect(ownersSaid(owned("Asha Rao"), [])).toBe("Owner: Asha Rao");
    expect(ownersSaid(owned("Asha Rao", null, "Dev Patel"), [])).toBe("Owners: Asha Rao, somebody and Dev Patel");
    expect(ownersSaid(owned(), ["ravi@example.com"])).toBe("ravi@example.com has not signed in yet");
    expect(ownersSaid(owned("Asha Rao"), ["a@example.com", "b@example.com"])).toBe("Owner: Asha Rao\n2 invited have not signed in yet");
  });

  it("does not say that there is none before it is known who was asked", () => {
    expect(ownersSaid(owned(), undefined)).toBeNull();
    expect(ownersSaid(owned("Asha Rao"), undefined)).toBe("Owner: Asha Rao");
  });
});

it("who was asked by two organisers stands there once, and is taken back from both", () => {
  const asked = (invite_id: string, team_id: string, email: string) => ({ invite_id, team_id, email });
  const invites = [asked("i1", "a", "ravi@example.com"), asked("i2", "b", "ravi@example.com"), asked("i3", "a", "asha@example.com"), asked("i4", "a", "ravi@example.com")];
  expect(askedFor(invites, "a")).toEqual([{ email: "ravi@example.com", ids: ["i1", "i4"] }, { email: "asha@example.com", ids: ["i3"] }]);
  expect(askedFor(invites, "c")).toEqual([]);
});

describe("the teams to choose from", () => {
  const untouched = { changes: {}, before: null };

  it("are ticked as the auction has them, also when somebody else changes that", () => {
    expect(tickedOf(["a", "b", "c"], ["a", "b"], untouched)).toEqual(["a", "b"]);
    expect(tickedOf(["a", "b", "c"], ["b", "c"], untouched)).toEqual(["b", "c"]);
  });

  it("stay as they were tapped, whatever comes in meanwhile", () => {
    const tapped = { changes: { a: false, c: true }, before: null };
    expect(tickedOf(["a", "b", "c"], ["a", "b"], tapped)).toEqual(["b", "c"]);
    expect(tickedOf(["a", "b", "c", "d"], ["a", "d"], tapped)).toEqual(["c", "d"]);
  });

  it("are ticked when they were just added, and can be unticked", () => {
    const added = { changes: {}, before: ["a", "b"] };
    expect(tickedOf(["a", "b", "new"], ["a"], added)).toEqual(["a", "new"]);
    expect(tickedOf(["a", "b", "new"], ["a"], { ...added, changes: { new: false } })).toEqual(["a"]);
  });

  it("are never sent when they have left the tournament: the server would take none of them", () => {
    expect(tickedOf(["a"], ["a", "gone"], untouched)).toEqual(["a"]);
    expect(tickedOf(["a"], ["a"], { changes: { gone: true }, before: null })).toEqual(["a"]);
  });
});

describe("what a team left out takes with it", () => {
  const teams = [team("ta", "Lions", "owner-a"), team("tb", "Tigers"), team("tc", "Bears", "owner-c")];
  const { auction, pool, results } = auctionData({ status: "setup", teams, sales: [sale("p1", "Asha Rao", "ta", 0), sale("p2", "Bala Iyer", "tb", 0), sale("p3", "Chetan Shah", "tb", 0)] });
  const out = (...ids: string[]) => lostSaid(summarise(auction!, pool, results, null).teams.filter((t) => ids.includes(t.team.id)));

  it("is said before it is saved", () => {
    expect(out("ta")).toBe("Lions loses its owner and 1 player, who goes back to the list.");
    expect(out("tb")).toBe("Tigers loses 2 players, who go back to the list.");
    expect(out("tc")).toBe("Bears loses its owner.");
    expect(out("ta", "tb")).toBe("Lions and Tigers lose their owner and 3 players, who go back to the list.");
    expect(out("ta", "tb", "tc")).toBe("Lions and 2 more lose their owners and 3 players, who go back to the list.");
  });

  it("is nothing where nobody was given to it", () => {
    expect(out()).toBeNull();
    expect(lostSaid(summarise(auctionData({ teams: [team("tb", "Tigers")] }).auction!, pool, null, null).teams)).toBeNull();
  });
});

describe("the page's own lines", () => {
  it("name the teams of the tournament that do not take part", () => {
    expect(["", "Hawks", "Hawks,Owls", "Hawks,Owls,Kites"].map((names) => leftOutSaid(names ? names.split(",") : []))).toEqual([
      null,
      "Hawks is in the tournament and does not take part.",
      "Hawks and Owls are in the tournament and do not take part.",
      "Hawks and 2 more are in the tournament and do not take part.",
    ]);
  });

  it("name the teams of the auction that have left the tournament", () => {
    expect([[], ["Hawks"], ["Hawks", "Owls"]].map(goneSaid)).toEqual([
      null,
      "Hawks is no longer in the tournament and leaves the auction.",
      "Hawks and Owls are no longer in the tournament and leave the auction.",
    ]);
  });

  it("name the teams that only asked for a place", () => {
    expect([[], ["Hawks"], ["Hawks", "Owls", "Kites"]].map(askingSaid)).toEqual([
      null,
      { title: "A team wants to play", note: "Hawks. Accept it in the tournament first" },
      { title: "3 teams want to play", note: "Hawks and 2 more. Accept them in the tournament first" },
    ]);
  });

  it("say from the start on why no team can go, and how one could", () => {
    expect(fixedSaid("setup")).toBeNull();
    for (const status of ["live", "paused", "finished"] as const) expect(fixedSaid(status)).toMatch(/^The teams are fixed since the auction started\. .*start the bidding over/);
  });

  it("say what an owner is for while the rules let none bid, and what comes first", () => {
    const said = (options: Parameters<typeof auctionData>[0]) => {
      const { auction, live } = auctionData(options);
      return ownersOffSaid({ status: auction!.status, live });
    };
    expect(said({ status: "setup" })).toEqual({ text: "An owner bids for their team from their own phone. For now the auctioneer enters every bid.", open: true });
    expect(said({ lot: lot() })).toEqual({ text: "An owner bids for their team from their own phone. For now the auctioneer enters every bid. Sell or pass the player on the block, then let owners bid.", open: false });
    expect(said({ status: "finished" })).toBeNull();
  });
});

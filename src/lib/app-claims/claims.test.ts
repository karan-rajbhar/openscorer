import { describe, expect, it } from "vitest";
import {
  answerSaid, askedLine, claimTitle, effectLine, figuresLine, inTime, lastPlayedLine, leftToAnswer, matchesLine, namedOf, noMeans, runsAll, spentLink, standsLine, tallyOf, teamsLine,
} from "../../../mobile/src/claims/claims";
import { claim, player, toAnswer } from "./made-up";

const team = (id: string, name = id) => ({ id, name });

describe("a player one may be", () => {
  it("is known by what they have done, without what is nought", () => {
    expect(tallyOf(player())).toEqual([["Matches", 12], ["Runs", 154], ["Wickets", 6]]);
    expect(tallyOf(player({ matches: 1, runs: 1, wickets: 0 }))).toEqual([["Match", 1], ["Run", 1]]);
    expect(tallyOf(player({ matches: 0, runs: 0, wickets: 0 }))).toEqual([]);
    expect(figuresLine(player())).toBe("12 matches, 154 runs, 6 wickets");
    expect([0, 1, 7].map(matchesLine)).toEqual(["No matches yet", "1 match", "7 matches"]);
  });

  it("and by where: every team that is told", () => {
    expect(teamsLine(player({ teams: [team("a", "Mill Owls"), team("b", "Lakeside Juniors")], moreTeams: 2 }))).toBe("Mill Owls, Lakeside Juniors and 2 more");
    expect(teamsLine(player({ teams: [] }))).toBe("");
    expect(lastPlayedLine(player())).toMatch(/^Last played .*12 Dec/);
    expect(lastPlayedLine(player({ lastPlayed: null }))).toBeNull();
  });

  it("is the same on their own page", () => {
    const teams = ["a", "b", "c", "d", "e"].map((id) => ({ team: team(id) }));
    expect(namedOf({ user: { id: "p1", full_name: "nils", avatar_url: null }, teams }, { matches: 3, runs: 40, wickets: 0 }, "2026-12-12")).toEqual({
      id: "p1", name: "nils", photo: null, teams: [team("a"), team("b"), team("c")], moreTeams: 2, matches: 3, runs: 40, wickets: 0, lastPlayed: "2026-12-12",
    });
  });
});

describe("who may send a player's link from their page", () => {
  const led = { team: { captain_id: "me" } };
  const owned = { team: { created_by: "x", club: { owner_id: "me" } } };

  it("runs every team they are in", () => {
    expect(runsAll([led, owned], "me")).toBe(true);
    expect(runsAll([led, { team: { created_by: "x", club: { owner_id: "y" } } }], "me")).toBe(false);
  });

  it("is nobody where there is no team, or no account", () => {
    expect(runsAll([], "me")).toBe(false);
    expect(runsAll([{ team: { captain_id: null } }], undefined)).toBe(false);
  });
});

describe("how it stands", () => {
  it("has a title above the line both the site and the app say", () => {
    expect(claimTitle(claim("asked"))).toBe("You said you are nils");
    for (const state of ["waits", "moving", "done"] as const) expect(claimTitle(claim(state))).toBe("nils is you");
    expect(claimTitle(claim("refused"))).toBe("The answer is no");
  });

  it("says each figure once where they stand large above it", () => {
    expect(effectLine(player())).toBe("All of it becomes yours, and so does the place in the squad. This cannot be undone.");
    expect(standsLine(claim("done"))).toBe("All of it is yours now.");
    expect(standsLine(claim("asked"))).toBe("Waiting for Ravi or Asha for Lakeside Juniors to say yes.");
    const without = player({ matches: 0, runs: 0, wickets: 0 });
    expect(effectLine(without)).toBe("The place in the squad becomes yours. This cannot be undone.");
    expect(standsLine(claim("done", { player: without }))).toBe("The place in the squad is yours now.");
  });
});

describe("an answer", () => {
  it("is asked for with two teams by name, and of more with the first", () => {
    const of = (...names: string[]) => toAnswer({ teams: names.map((n) => team(n)) });
    expect(askedLine(of("Mill Owls"), 0)).toBe("Mill Owls");
    expect(askedLine(of("Mill Owls", "Lakeside Juniors"), 3)).toBe("Mill Owls and Lakeside Juniors · 3 more after this");
    // Forty of them would push both buttons off a small phone.
    expect(askedLine(of("Lakeside Juniors", ...Array.from({ length: 39 }, (_, n) => `Sunday ${n}`)), 0)).toBe("Lakeside Juniors and 39 more");
  });

  it("is asked about once more before a no", () => {
    expect(noMeans(toAnswer())).toBe("Nils Holm is told that nils is someone else, and cannot ask again.");
  });

  it("is said back, also when it came too late: somebody said no, or somebody else is that player", () => {
    expect(answerSaid(toAnswer(), true, "done")).toBe("nils is Nils Holm now.");
    expect(answerSaid(toAnswer(), false, "refused")).toBe("You said nils is someone else.");
    expect(answerSaid(toAnswer(), true, "refused")).toBe("This is no longer open.");
  });

  it("leaves nobody to ask about for a player who is somebody by now", () => {
    const [first, same, other] = [toAnswer(), toAnswer({ id: "c2" }), toAnswer({ id: "c3", player: player({ id: "p2" }) })];
    const left = (state: Parameters<typeof leftToAnswer>[2]) => leftToAnswer([first, same, other], first, state).map((c) => c.id);
    for (const state of ["done", "moving", "waits"] as const) expect(left(state)).toEqual(["c3"]);
    // Still open: another team has to say yes, or it is not that one.
    for (const state of ["asked", "refused"] as const) expect(left(state)).toEqual(["c2", "c3"]);
  });
});

describe("a link that gives nothing any more", () => {
  it("says whom to ask", () => {
    expect(spentLink({ state: "over", from: "Ravi" })).toEqual({ title: "This link no longer works", note: "Ask Ravi for a new one." });
    expect(spentLink({ state: "used", from: null })).toEqual({ title: "This link was used already", note: "If that was not you, tell whoever sent it." });
  });
});

describe("what nobody waits for", () => {
  it("counts when it is there in time, and is nothing when it is late or fails", async () => {
    expect(await inTime(Promise.resolve(["nils"]), 50)).toEqual(["nils"]);
    expect(await inTime(new Promise((done) => setTimeout(done, 200, ["late"])), 10)).toBeNull();
    expect(await inTime(Promise.reject(new Error("no line")), 50)).toBeNull();
  });
});

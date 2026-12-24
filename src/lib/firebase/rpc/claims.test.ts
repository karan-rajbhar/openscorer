import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { DataSource } from "../datasource";
import { bumpLiveState } from "../live-state";
import { runScoringTransaction } from "../scoring/tx";
import { ACCOUNT_USAGE } from "./allowance";
import { becameWhom, claimIdOf, PLAYER_CLAIMS, PLAYER_MERGES } from "./claim-docs";
import {
  answerClaim,
  claimPlayer,
  claimsAfterMatch,
  claimsToAnswer,
  findMyself,
  makePlayerLink,
  MAX_OPEN,
  moveClaim,
  myClaims,
  PLAYER_LINKS,
  playersWithoutAccount,
  readPlayerLink,
  takePlayerLink,
  withdrawClaim,
  type ClaimContext,
  type ClaimOutcome,
} from "./claims";
import { giveTo, mergePlayer, moveSome, removeLeftoverPlayer } from "./merge-player";
import { ensureOwnProfile, updateOwnUsername } from "./profiles";
import { ME, PLAYER, world } from "./__fixtures__/claims";

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const MINE = claimIdOf(PLAYER, ME);
/** Another account called the same. */
const OTHER = "other";

type World = Awaited<ReturnType<typeof world>>;

/** `ctx` with its database failing once, at the first write of this kind. */
function failingOnce(ctx: ClaimContext, method: "delete" | "update", table: string): ClaimContext {
  let failed = false;
  const ds = new Proxy(ctx.ds, {
    get(target, key: keyof DataSource) {
      const own = target[key] as unknown as (...args: unknown[]) => unknown;
      if (typeof own !== "function") return own;
      return (...args: unknown[]) => {
        if (key === method && args[0] === table && !failed) {
          failed = true;
          throw new Error("14 UNAVAILABLE");
        }
        return own.apply(target, args);
      };
    },
  });
  return { ...ctx, ds };
}

const spent = async (w: World, uid: string) =>
  ((await w.ds.getById(ACCOUNT_USAGE, uid))?.counts ?? {}) as Record<string, number>;

/** Whoever was asked just now, whatever the team. */
const whoIn = (...outcomes: ClaimOutcome[]) =>
  outcomes.flatMap((o) => o.ask.flatMap((a) => a.people.map((p) => p.id)));

/** As many matches as this, one after the other. */
const matches = async (w: World, n: number) => {
  for (let i = 1; i <= n; i += 1) await w.match(`m${i}`, [PLAYER, "a"]);
};

describe("\"That's me\"", () => {
  it("asks whoever runs the team, and a yes gives every match and the place in the squad", async () => {
    const w = await world();
    await matches(w, 2);

    const asked = await claimPlayer(w.as(ME), PLAYER);
    expect(asked.claim).toMatchObject({
      state: "asked",
      moved: 0,
      player: { id: PLAYER, name: "edvin", matches: 2, runs: 20, teams: [{ id: "t1", name: "Lakeside Juniors" }] },
      waitingFor: [{ team: { id: "t1" }, people: ["Ravi Shinde"] }],
    });
    expect(whoIn(asked)).toEqual(["cap1"]);
    expect(w.matchesOf(PLAYER)).toEqual(["m1", "m2"]);

    const answer = await answerClaim(w.as("cap1"), MINE, true);
    expect(answer.claim).toMatchObject({ state: "done", moved: 2, waitingFor: [] });

    expect(w.matchesOf(PLAYER)).toEqual([]);
    expect(w.matchesOf(ME)).toEqual(["m1", "m2"]);
    expect(w.squadsOf(ME)).toEqual(["t1"]);
    expect(w.career(ME)).toMatchObject({ total_matches: 2, total_runs: 20 });
    expect(w.career(PLAYER)).toBeUndefined();
    expect(await w.ds.getById("users", PLAYER)).toBeNull();
    // Their own name, not the one the scorer gave them.
    expect(JSON.stringify((await w.ds.getById("teams", "t1"))?.roster)).toContain("Edvin Norling");
  });

  it("keeps who went into whom, by whose yes, and what was moved", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    expect(await w.ds.getById(PLAYER_MERGES, PLAYER)).toMatchObject({
      to: ME,
      username: PLAYER,
      how: "asked",
      by: ["cap1"],
      matches: ["m1"],
      squads: [{ id: `t1-${PLAYER}`, team_id: "t1", user_id: PLAYER }],
      profile: { id: PLAYER, full_name: "edvin", is_placeholder: true },
      done_at: expect.any(String),
    });
  });

  it("is one claim however often it is tapped, and nobody is asked twice", async () => {
    const w = await world();
    const taps = await Promise.all([1, 2].map(() => claimPlayer(w.as(ME), PLAYER)));
    taps.push(await claimPlayer(w.as(ME), PLAYER));
    expect(taps.map((t) => [t.claim.id, t.claim.state])).toEqual(Array(3).fill([MINE, "asked"]));
    expect(whoIn(...taps)).toEqual(["cap1"]);
    expect(w.all(PLAYER_CLAIMS)).toHaveLength(1);
  });

  it("is done at once for whoever runs every team of theirs", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await w.match("m1", [PLAYER]);
    await w.ds.update("teams", "t1", { created_by: ME });
    await w.ds.update("teams", "t2", { vice_captain_id: ME });
    expect((await claimPlayer(w.as(ME), PLAYER)).claim).toMatchObject({ state: "done", moved: 1 });
    expect(w.squadsOf(ME)).toEqual(["t1", "t2"]);
    expect(w.all(PLAYER_MERGES)[0]).toMatchObject({ by: [ME] });
    // Nobody had to be asked, so it is none of the day's ten.
    expect(await spent(w, ME)).toEqual({});
  });

  it("adds to the matches the account has of its own", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.match("m2", [ME, "a"], { side: "t2" });
    await w.inSquad("t2", ME);
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    expect(w.matchesOf(ME)).toEqual(["m1", "m2"]);
    expect(w.squadsOf(ME)).toEqual(["t1", "t2"]);
    expect(w.career(ME)).toMatchObject({ total_matches: 2, total_runs: 20 });
  });

  it.each([
    ["captain", null, "captain"],
    ["wicket_keeper", "player", "wicket_keeper"],
    ["player", "captain", "captain"],
    [null, "wicket_keeper", "wicket_keeper"],
  ])("leaves one place in a squad that has both, for a %s and a %s that of a %s", async (theirs, own, role) => {
    const w = await world();
    await w.inSquad("t1", ME);
    await w.ds.update("team_players", `t1-${PLAYER}`, { role_in_team: theirs });
    await w.ds.update("team_players", `t1-${ME}`, { role_in_team: own });
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    expect(w.squadsOf(ME)).toEqual(["t1"]);
    expect((await w.ds.getById("teams", "t1"))?.roster).toEqual([
      expect.objectContaining({ user_id: ME, role_in_team: role }),
    ]);
  });

  it("can be taken back until it moves, by the one who said it", async () => {
    const w = await world();
    await claimPlayer(w.as(ME), PLAYER);
    await expect(withdrawClaim(w.as("cap2"), MINE)).rejects.toThrow("not_authorized");
    await withdrawClaim(w.as(ME), MINE);
    expect(w.all(PLAYER_CLAIMS)).toEqual([]);
    // The first answer may have been lost on the way.
    await expect(withdrawClaim(w.as(ME), MINE)).resolves.toBeUndefined();
    await expect(answerClaim(w.as("cap1"), MINE, true)).rejects.toThrow("claim_taken_back");
    expect((await claimPlayer(w.as(ME), PLAYER)).claim.state).toBe("asked");

    // Their phone still said "Waiting for Ravi Shinde".
    await answerClaim(w.as("cap1"), MINE, true);
    await expect(withdrawClaim(w.as(ME), MINE)).rejects.toThrow("claim_is_moving");
    expect(await myClaims(w.as(ME))).toMatchObject([{ state: "done" }]);
  });

  it("tells both what there is by the time of the yes, not of the question", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await claimPlayer(w.as(ME), PLAYER);
    for (const id of ["m2", "m3", "m4"]) await w.match(id, [PLAYER, "a"]);
    const now = { matches: 4, runs: 40 };
    expect(await claimsToAnswer(w.as("cap1"), null)).toMatchObject([{ player: now }]);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim).toMatchObject({ state: "done", moved: 4, player: now });
    expect(await myClaims(w.as(ME))).toMatchObject([{ moved: 4, player: now }]);
  });

  it("is not asked again after a no, but the captain can still put them together", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await claimPlayer(w.as(ME), PLAYER);
    expect((await answerClaim(w.as("cap1"), MINE, false)).claim.state).toBe("refused");
    await expect(claimPlayer(w.as(ME), PLAYER)).rejects.toThrow("said_no_before");
    expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
    // Somebody else may ask.
    await w.person(OTHER, "Edvin Moberg");
    expect((await claimPlayer(w.as(OTHER), PLAYER)).claim.state).toBe("asked");

    await mergePlayer(w.as("cap1"), { teamId: "t1", from: PLAYER, to: ME });
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });

  it("is refused for an account, for nobody, and signed out", async () => {
    const w = await world();
    await expect(claimPlayer(w.as(ME), "cap2")).rejects.toThrow("player_has_account");
    await expect(claimPlayer(w.as(ME), "nobody")).rejects.toThrow("player_not_found");
    await expect(claimPlayer(w.as(null), PLAYER)).rejects.toThrow("Authentication required");
    expect(w.all(PLAYER_CLAIMS)).toEqual([]);
  });

  it("is refused for somebody they played with, and says in how many matches", async () => {
    const w = await world();
    await w.match("m1", [PLAYER, ME]);
    await w.match("m2", [PLAYER]);
    // In play: no records of it yet.
    await w.match("m3", [ME, PLAYER], { live: true });
    await expect(claimPlayer(w.as(ME), PLAYER)).rejects.toThrow("players_played_together: 2 edvin");
    expect(w.all(PLAYER_CLAIMS)).toEqual([]);
  });

  it("comes to nothing when they have played together by the time of the yes", async () => {
    const w = await world();
    await claimPlayer(w.as(ME), PLAYER);
    await w.match("m1", [PLAYER, ME]);
    await expect(answerClaim(w.as("cap1"), MINE, true)).rejects.toThrow("they_played_together: 1");
    expect((await myClaims(w.as(ME)))[0]?.state).toBe("refused");
    expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
  });

  it(`waits for ${MAX_OPEN} answers at most, and asks ten times a day`, async () => {
    const w = await world();
    for (let i = 1; i <= 12; i += 1) {
      await w.added(`p${i}`, `edvin ${i}`);
      await w.inSquad("t1", `p${i}`);
    }
    for (let i = 1; i <= MAX_OPEN; i += 1) await claimPlayer(w.as(ME), `p${i}`);
    await expect(claimPlayer(w.as(ME), "p6")).rejects.toThrow("too_many_open");
    // The same one again is no more than there was.
    expect((await claimPlayer(w.as(ME), "p1")).claim.state).toBe("asked");

    for (let i = 1; i <= MAX_OPEN; i += 1) await withdrawClaim(w.as(ME), claimIdOf(`p${i}`, ME));
    for (let i = 6; i <= 10; i += 1) await claimPlayer(w.as(ME), `p${i}`);
    await withdrawClaim(w.as(ME), claimIdOf("p10", ME));
    await expect(claimPlayer(w.as(ME), "p11")).rejects.toThrow("claim_limit");
    expect(await spent(w, ME)).toEqual({ claim: 10 });
  });

  it(`waits for ${MAX_OPEN} at most when they are all said at once, too`, async () => {
    const w = await world();
    const ids = Array.from({ length: 9 }, (_, i) => `p${i + 1}`);
    for (const id of ids) {
      await w.added(id, "Edvin");
      await w.inSquad("t1", id);
    }
    const said = await Promise.allSettled(ids.map((id) => claimPlayer(w.as(ME), id)));
    expect(w.all(PLAYER_CLAIMS)).toHaveLength(MAX_OPEN);
    expect(said.filter((s) => s.status === "fulfilled")).toHaveLength(MAX_OPEN);
    expect(new Set(said.flatMap((s) => (s.status === "rejected" ? [(s.reason as Error).message] : [])))).toEqual(
      new Set(["too_many_open"]),
    );
  });
});

describe("who says yes", () => {
  it("is every team that has them, whoever runs each", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await w.match("m1", [PLAYER]);
    const { claim, ask } = await claimPlayer(w.as(ME), PLAYER);
    expect(ask.map((a) => [a.team.id, a.people.map((p) => p.id)])).toEqual([["t1", ["cap1"]], ["t2", ["cap2"]]]);
    expect(claim.waitingFor.map((x) => [x.team.id, x.people])).toEqual([
      ["t1", ["Ravi Shinde"]],
      ["t2", ["Asha More"]],
    ]);

    const first = await answerClaim(w.as("cap1"), MINE, true);
    expect(first.claim).toMatchObject({ state: "asked", waitingFor: [{ team: { id: "t2" } }] });
    expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
    // Who has answered is not asked any more.
    expect(await claimsToAnswer(w.as("cap1"), null)).toEqual([]);
    expect(await claimsToAnswer(w.as("cap1"), "t1")).toEqual([]);
    expect(await claimsToAnswer(w.as("cap2"), null)).toMatchObject([{ id: MINE, teams: [{ id: "t2" }] }]);

    expect((await answerClaim(w.as("cap2"), MINE, true)).claim.state).toBe("done");
    expect(w.squadsOf(ME)).toEqual(["t1", "t2"]);
    expect(w.all(PLAYER_MERGES)[0]?.by).toEqual(["cap1", "cap2"]);
  });

  it("one no among them is a no", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    expect((await answerClaim(w.as("cap2"), MINE, false)).claim.state).toBe("refused");
    expect(w.squadsOf(PLAYER)).toEqual(["t1", "t2"]);
  });

  it("is one tap for somebody who runs them all, and none for the claimer's own team", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await w.ds.update("teams", "t2", { captain_id: "cap1" });
    await claimPlayer(w.as(ME), PLAYER);
    const [waiting] = await claimsToAnswer(w.as("cap1"), null);
    expect(waiting?.teams.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("done");

    const other = await world({ squads: ["t1", "t2"] });
    await other.ds.update("teams", "t1", { captain_id: ME });
    expect(whoIn(await claimPlayer(other.as(ME), PLAYER))).toEqual(["cap2"]);
    // `cap1` made it and runs it too, but it has said so.
    expect(await claimsToAnswer(other.as("cap1"), null)).toEqual([]);
    expect((await answerClaim(other.as("cap2"), MINE, true)).claim.state).toBe("done");
  });

  it("is an admin of its club as well, and nobody else", async () => {
    const w = await world();
    await w.person("boss", "Meera Joshi");
    await w.person("member", "Sam");
    await w.ds.insert("clubs", [{ id: "c1", name: "Lakeside", owner_id: "owner" }]);
    await w.ds.insert("club_memberships", [
      { id: "b", club_id: "c1", user_id: "boss", role: "admin", status: "active" },
      { id: "m", club_id: "c1", user_id: "member", role: "member", status: "active" },
      { id: "x", club_id: "c1", user_id: "cap2", role: "admin", status: "left" },
    ]);
    await w.ds.update("teams", "t1", { club_id: "c1", vice_captain_id: PLAYER });
    // Not the player themselves, who runs it by name only and has no account.
    expect((await claimPlayer(w.as(ME), PLAYER)).claim.waitingFor[0]?.people).toEqual(["Ravi Shinde", "Meera Joshi"]);
    for (const uid of ["member", "cap2", "scorer", ME]) {
      expect(await claimsToAnswer(w.as(uid), null)).toEqual([]);
      expect(await claimsToAnswer(w.as(uid), "t1")).toEqual([]);
      await expect(answerClaim(w.as(uid), MINE, true)).rejects.toThrow("not_authorized");
    }
    expect((await answerClaim(w.as("boss"), MINE, true)).claim.state).toBe("done");
    // The place they had by name is theirs with an account.
    expect(await w.ds.getById("teams", "t1")).toMatchObject({ vice_captain_id: ME });
  });

  it("is the teams they played for when no squad has them", async () => {
    const w = await world({ squads: [] });
    await w.match("m1", [PLAYER], { side: "t2" });
    const asked = await claimPlayer(w.as(ME), PLAYER);
    expect(whoIn(asked)).toEqual(["cap2"]);
    expect(asked.claim.player.teams).toEqual([{ id: "t2", name: "Hilltop" }]);
    await expect(answerClaim(w.as("cap1"), MINE, true)).rejects.toThrow("not_authorized");
    expect((await answerClaim(w.as("cap2"), MINE, true)).claim).toMatchObject({ state: "done", moved: 1 });
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });

  it("is nobody for one who never played and is in no team", async () => {
    const w = await world({ squads: [] });
    await expect(claimPlayer(w.as(ME), PLAYER)).rejects.toThrow("no_team_to_ask");
  });

  it("is looked at again when a team was added or has gone since", async () => {
    const w = await world();
    await claimPlayer(w.as(ME), PLAYER);
    await w.inSquad("t2", PLAYER);
    const { claim } = await answerClaim(w.as("cap1"), MINE, true);
    expect(claim).toMatchObject({ state: "asked", waitingFor: [{ team: { id: "t2" } }] });
    // Now it is before the other captain as well.
    expect(await claimsToAnswer(w.as("cap2"), null)).toHaveLength(1);

    await w.ds.delete("team_players", `t2-${PLAYER}`);
    expect((await moveClaim(w.as(ME), MINE)).claim.state).toBe("done");
  });

  it("does not count when they no longer run the team", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await w.ds.update("teams", "t1", { captain_id: "cap3" });
    await w.person("cap3", "Dev Rao");
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap3"), MINE, true);
    await w.ds.update("teams", "t1", { captain_id: null });

    const { claim } = await answerClaim(w.as("cap2"), MINE, true);
    expect(claim).toMatchObject({ state: "asked", waitingFor: [{ team: { id: "t1" }, people: ["Ravi Shinde"] }] });
    await expect(answerClaim(w.as("cap3"), MINE, true)).rejects.toThrow("not_authorized");
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("done");
    expect(w.all(PLAYER_MERGES)[0]?.by).toEqual(["cap1", "cap2"]);
  });

  it("is nobody any more once the claimer runs the team themselves", async () => {
    const w = await world();
    await claimPlayer(w.as(ME), PLAYER);
    await w.ds.update("teams", "t1", { captain_id: ME });
    expect((await claimPlayer(w.as(ME), PLAYER)).claim.state).toBe("done");
    expect(w.all(PLAYER_MERGES)[0]?.by).toEqual([ME]);
  });

  it("is not a blocked account, nor is anything given to one", async () => {
    const w = await world();
    await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
    await claimPlayer(w.as(ME), PLAYER);
    w.blocked.add("cap1");
    await expect(answerClaim(w.as("cap1"), MINE, true)).rejects.toThrow("account_blocked");
    w.blocked.add(ME);
    await expect(claimPlayer(w.as(ME), PLAYER)).rejects.toThrow("account_blocked");
    // Blocked after they asked.
    await expect(answerClaim(w.as("cap2"), MINE, true)).rejects.toThrow("claimer_blocked");
    expect(w.squadsOf(PLAYER)).toEqual(["t1"]);
    expect(await w.ds.getById(PLAYER_CLAIMS, MINE)).toMatchObject({ state: "refused" });
  });
});

describe("one wins", () => {
  it("when two say yes at the same moment", async () => {
    const w = await world();
    await matches(w, 3);
    await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
    await claimPlayer(w.as(ME), PLAYER);
    const answers = await Promise.all(["cap1", "cap2"].map((uid) => answerClaim(w.as(uid), MINE, true)));
    expect(answers.map((a) => a.claim.state)).toEqual(["done", "done"]);
    expect(w.matchesOf(ME)).toEqual(["m1", "m2", "m3"]);
    expect(w.career(ME)).toMatchObject({ total_matches: 3, total_runs: 30 });
    expect(w.squadsOf(ME)).toEqual(["t1"]);
  });

  it("when one says yes and one says no at the same moment", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
    await claimPlayer(w.as(ME), PLAYER);
    const [yes, no] = await Promise.all([
      answerClaim(w.as("cap1"), MINE, true),
      answerClaim(w.as("cap2"), MINE, false),
    ]);
    // Whichever it is, both hear the same.
    const state = (await w.ds.getById(PLAYER_CLAIMS, MINE))?.state;
    expect([yes.claim.state, state]).toEqual([state, state]);
    expect(w.matchesOf(state === "done" ? ME : PLAYER)).toEqual(["m1"]);
    expect(["done", "refused", "moving"]).toContain(no.claim.state);
  });

  it("when two claim one player: the other hears no", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.person(OTHER, "Edvin Moberg");
    await claimPlayer(w.as(ME), PLAYER);
    await claimPlayer(w.as(OTHER), PLAYER);
    expect(await claimsToAnswer(w.as("cap1"), "t1")).toHaveLength(2);
    await answerClaim(w.as("cap1"), MINE, true);

    const theirs = claimIdOf(PLAYER, OTHER);
    expect(await claimsToAnswer(w.as("cap1"), null)).toEqual([]);
    expect(await myClaims(w.as(OTHER))).toMatchObject([{ id: theirs, state: "refused" }]);
    // The captain had both before them, and taps the second as well.
    expect((await answerClaim(w.as("cap1"), theirs, true)).claim.state).toBe("refused");
    expect(w.matchesOf(ME)).toEqual(["m1"]);
    // Gone: there is nothing left to claim.
    await w.person("late", "Edvin Dahl");
    await expect(claimPlayer(w.as("late"), PLAYER)).rejects.toThrow("player_not_found");
  });

  it("when both are said yes to at the same moment", async () => {
    const w = await world();
    await matches(w, 3);
    await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
    await w.person(OTHER, "Edvin Moberg");
    await claimPlayer(w.as(ME), PLAYER);
    await claimPlayer(w.as(OTHER), PLAYER);
    const answers = await Promise.allSettled([
      answerClaim(w.as("cap1"), MINE, true),
      answerClaim(w.as("cap2"), claimIdOf(PLAYER, OTHER), true),
    ]);
    const states = w.all(PLAYER_CLAIMS).map((c) => String(c.state)).sort();
    expect(states).toEqual(["done", "refused"]);
    const winner = w.all(PLAYER_CLAIMS).find((c) => c.state === "done")!.user_id as string;
    expect(w.matchesOf(winner)).toEqual(["m1", "m2", "m3"]);
    expect(w.matchesOf(winner === ME ? OTHER : ME)).toEqual([]);
    expect(answers.filter((a) => a.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
  });

  it("when a captain put them together with somebody else by hand meanwhile", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.person(OTHER, "Edvin Moberg");
    await claimPlayer(w.as(ME), PLAYER);
    await mergePlayer(w.as("cap1"), { teamId: "t1", from: PLAYER, to: OTHER });
    expect(await myClaims(w.as(ME))).toMatchObject([{ state: "refused" }]);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("refused");
    expect(w.matchesOf(OTHER)).toEqual(["m1"]);
    expect(w.all(PLAYER_MERGES)[0]).toMatchObject({ to: OTHER, how: "hand", by: ["cap1"], matches: ["m1"] });
  });

  it("when the captain's hand comes between the yes and the first match", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.person(OTHER, "Edvin Moberg");
    const hand = { from: PLAYER, to: OTHER, how: "hand" as const, by: ["cap1"] };
    await runScoringTransaction(w.as("cap1"), (t) => giveTo(t, hand));
    // What the yes had begun looks again before each match.
    await expect(moveSome(w.as("cap1"), PLAYER, ME)).rejects.toThrow("player_gone");
    expect([w.matchesOf(PLAYER), w.matchesOf(ME)]).toEqual([["m1"], []]);
  });

  it("but nobody has when two without an account are put together: they are offered the one left", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.added("twin", "Edvine");
    await w.inSquad("t1", "twin");
    await claimPlayer(w.as(ME), PLAYER);
    await mergePlayer(w.as("cap1"), { teamId: "t1", from: PLAYER, to: "twin" });
    expect(await myClaims(w.as(ME))).toEqual([]);
    expect(await findMyself(w.as(ME))).toMatchObject([{ id: "twin", matches: 1 }]);
  });

  it("and nobody hears no when a scorer takes out a player who never played", async () => {
    const w = await world();
    await w.match("m1", ["a"]);
    await claimPlayer(w.as(ME), PLAYER);
    await removeLeftoverPlayer(w.ds, "cap1", { matchId: "m1", teamId: "t1", userId: PLAYER });
    expect(await myClaims(w.as(ME))).toEqual([]);
  });

  it("when the player signs in with the captain's invitation first", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.ds.insert("users_private", [{ id: PLAYER, email: "edvin@example.com" }]);
    await claimPlayer(w.as(ME), PLAYER);
    await ensureOwnProfile(w.ds, {
      id: OTHER,
      email: "edvin@example.com",
      phone: null,
      user_metadata: { full_name: "Edvin Moberg" },
    });
    expect(w.matchesOf(OTHER)).toEqual(["m1"]);
    expect(await myClaims(w.as(ME))).toMatchObject([{ state: "refused" }]);
    await expect(answerClaim(w.as("cap1"), MINE, true)).resolves.toMatchObject({ claim: { state: "refused" } });
  });
});

describe("an invited player", () => {
  const signsIn = (w: World) =>
    ensureOwnProfile(w.ds, {
      id: OTHER,
      email: "edvin@example.com",
      phone: null,
      user_metadata: { full_name: "Edvin Moberg" },
    });

  it("can be claimed too, and once said yes to the invitation is void", async () => {
    const w = await world();
    await w.match("m1", [PLAYER], { live: true });
    await w.ds.insert("users_private", [{ id: PLAYER, email: "edvin@example.com" }]);
    await claimPlayer(w.as(ME), PLAYER);
    expect(await w.ds.getById("users_private", PLAYER)).toMatchObject({ email: "edvin@example.com" });
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("waits");

    expect(await signsIn(w)).toMatchObject({ action: "created" });
    await w.over("m1");
    await claimsAfterMatch(w.as("scorer"), "m1");
    expect(w.matchesOf(ME)).toEqual(["m1"]);
    expect(w.matchesOf(OTHER)).toEqual([]);
  });

  it("invited when half of it has moved, gets an account of their own", async () => {
    const w = await world();
    await matches(w, 12);
    await claimPlayer(w.as(ME), PLAYER);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim).toMatchObject({ state: "moving", moved: 10 });
    await w.ds.insert("users_private", [{ id: PLAYER, email: "edvin@example.com" }]);
    expect(await signsIn(w)).toMatchObject({ action: "created" });
    expect((await moveClaim(w.as(ME), MINE)).claim).toMatchObject({ state: "done", moved: 12 });
    expect(w.matchesOf(ME)).toHaveLength(12);
    expect(w.matchesOf(OTHER)).toEqual([]);
  });
});

describe("an old link to a player", () => {
  /** By their id, by their handle, and by that as it was written once. */
  const LINKS = [PLAYER, "@edvin_1", "%40Edvin_1", "edvin_1"];
  const lead = (w: World) => Promise.all(LINKS.map((link) => becameWhom(w.raw, link)));
  const toAll = (id: string | null) => LINKS.map(() => id);
  const named = async (more: object = {}) => {
    const w = await world();
    await w.ds.update("users", PLAYER, { username: "edvin_1" });
    await w.match("m1", [PLAYER], more);
    return w;
  };

  it("leads to whom they have become, once they are no more", async () => {
    const w = await named({ live: true });
    await claimPlayer(w.as(ME), PLAYER);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("waits");
    expect(await lead(w)).toEqual(toAll(null));
    await w.over("m1");
    await claimsAfterMatch(w.as("scorer"), "m1");
    expect(await lead(w)).toEqual(toAll(ME));
    // Nobody went by that, or is there as they always were.
    for (const other of ["@edvin_2", "@me", ME, "@", "a/b"]) expect(await becameWhom(w.raw, other)).toBeNull();
  });

  it("leads to who was invited, whatever they call themselves by then", async () => {
    const w = await named();
    await w.ds.insert("users_private", [{ id: PLAYER, email: "edvin@example.com" }]);
    await ensureOwnProfile(w.ds, {
      id: OTHER,
      email: "edvin@example.com",
      phone: null,
      user_metadata: { full_name: "Edvin Moberg" },
    });
    expect(await updateOwnUsername(w.ds, OTHER, "moberg")).toMatchObject({ ok: true });
    expect(await lead(w)).toEqual(toAll(OTHER));
  });

  it("leads all the way when they became one who became somebody", async () => {
    const w = await named();
    await w.added("edvin-b", "edvin b");
    await w.inSquad("t1", "edvin-b");
    await mergePlayer(w.as("cap1"), { teamId: "t1", from: PLAYER, to: "edvin-b" });
    expect(await lead(w)).toEqual(toAll("edvin-b"));
    await claimPlayer(w.as(ME), "edvin-b");
    await answerClaim(w.as("cap1"), claimIdOf("edvin-b", ME), true);
    expect(await lead(w)).toEqual(toAll(ME));
  });

  it("by a handle two of them had, leads to where the last one went", async () => {
    const w = await named();
    await mergePlayer(w.as("cap1"), { teamId: "t1", from: PLAYER, to: "cap2" });
    await w.added("edvin-b", "edvin");
    await w.inSquad("t1", "edvin-b");
    await w.ds.update("users", "edvin-b", { username: "edvin_1" });
    await claimPlayer(w.as(ME), "edvin-b");
    await answerClaim(w.as("cap1"), claimIdOf("edvin-b", ME), true);
    expect(await becameWhom(w.raw, "@edvin_1")).toBe(ME);
    expect(await becameWhom(w.raw, PLAYER)).toBe("cap2");
  });
});

describe("while a team of theirs plays", () => {
  it("nothing moves, and all of it does when the match ends", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.match("m2", [PLAYER, "a"], { live: true });
    await claimPlayer(w.as(ME), PLAYER);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim).toMatchObject({ state: "waits", moved: 0 });
    expect(w.matchesOf(PLAYER)).toEqual(["m1", "m2"]);
    expect(w.squadsOf(PLAYER)).toEqual(["t1"]);
    // Looked at again and again, by either side.
    for (const uid of [ME, "cap1"]) {
      expect((await moveClaim(w.as(uid), MINE)).claim.state).toBe("waits");
    }
    await expect(moveClaim(w.as("cap2"), MINE)).rejects.toThrow("not_authorized");

    await w.over("m2");
    const [moved, ...more] = await claimsAfterMatch(w.as("scorer"), "m2");
    expect(more).toEqual([]);
    // With the one it waited for.
    expect(moved?.claim).toMatchObject({ state: "done", moved: 2, player: { matches: 2, runs: 20 } });
    expect(w.matchesOf(ME)).toEqual(["m1", "m2"]);
    expect(w.career(ME)).toMatchObject({ total_matches: 2, total_runs: 20 });
    expect(w.squadsOf(ME)).toEqual(["t1"]);
  });

  it("goes on when either app asks, should the end of the match have passed unnoticed", async () => {
    for (const uid of [ME, "cap1"]) {
      const w = await world();
      await w.match("m1", [PLAYER], { live: true });
      await claimPlayer(w.as(ME), PLAYER);
      await answerClaim(w.as("cap1"), MINE, true);
      await w.over("m1");
      expect((await moveClaim(w.as(uid), MINE)).claim.state).toBe("done");
      expect(w.matchesOf(ME)).toEqual(["m1"]);
    }
  });

  it("waits for each of two matches", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await w.match("m1", [PLAYER], { live: true });
    // Not in this one so far, but the team plays and its scorer has the squad.
    await w.match("m2", ["a"], { live: true, side: "t2" });
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    expect((await answerClaim(w.as("cap2"), MINE, true)).claim.state).toBe("waits");
    await w.over("m1");
    expect((await claimsAfterMatch(w.as("scorer"), "m1"))[0]?.claim.state).toBe("waits");
    expect(w.matchesOf(ME)).toEqual([]);
    await w.over("m2");
    expect((await claimsAfterMatch(w.as("scorer"), "m2"))[0]?.claim.state).toBe("done");
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });

  it("goes on when the match was deleted", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.match("m2", [PLAYER], { live: true });
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    await w.ds.delete("matches", "m2");
    await w.ds.delete("innings", "m2-1");
    expect((await claimsAfterMatch(w.as("scorer"), "m2"))[0]?.claim.state).toBe("done");
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });

  it("is not held up by a match nobody ended, which moves with the rest", async () => {
    const w = await world();
    await w.match("m1", [PLAYER], { live: true, touched: daysAgo(3) });
    await claimPlayer(w.as(ME), PLAYER);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("done");
    expect(w.matchesOf(ME)).toEqual(["m1"]);

    // One of five days may well be three without a ball.
    const long = await world();
    await long.match("m1", [PLAYER], { live: true, touched: daysAgo(3), days: 5 });
    await claimPlayer(long.as(ME), PLAYER);
    expect((await answerClaim(long.as("cap1"), MINE, true)).claim.state).toBe("waits");
  });

  it("is not held up by that one either once it has moved, which writes to it", async () => {
    const w = await world();
    await matches(w, 12);
    await w.match("m13", [PLAYER], { live: true, touched: daysAgo(3) });
    await claimPlayer(w.as(ME), PLAYER);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("moving");
    expect(w.matchesOf(ME)).toContain("m13");
    // As the move itself leaves it on the real database.
    await w.ds.update("live_state", "m13", { updated_at: new Date().toISOString() });
    expect((await moveClaim(w.as(ME), MINE)).claim.state).toBe("done");
    expect(w.matchesOf(ME)).toHaveLength(13);
  });

  it("is not held up by that one either once the next player's squad was written to it", async () => {
    const w = await world();
    await w.added("dev", "dev");
    await w.inSquad("t1", "dev");
    await w.person(OTHER, "Dev Rao");
    await w.match("m1", [PLAYER], { live: true, touched: daysAgo(3) });
    const yes = async (uid: string, player: string) => {
      await claimPlayer(w.as(uid), player);
      const { claim } = await answerClaim(w.as("cap1"), claimIdOf(player, uid), true);
      // Its scorer is told of the squad as it is now.
      await bumpLiveState(w.ds, "m1", w.db);
      return claim.state;
    };
    expect([await yes(ME, PLAYER), await yes(OTHER, "dev")]).toEqual(["done", "done"]);
  });

  it.each([
    [0, "waits"],
    [3, "done"],
  ])("for a match started %s days ago without a ball: %s", async (days, state) => {
    const w = await world();
    await w.match("m1", [], { live: true });
    await w.ds.update("matches", "m1", { actual_start_time: daysAgo(days) });
    await w.ds.update("live_state", "m1", { last_change: null });
    await claimPlayer(w.as(ME), PLAYER);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe(state);
  });

  it("can still be taken back, and then the player is free again", async () => {
    const w = await world();
    await w.match("m1", [PLAYER], { live: true });
    await w.person(OTHER, "Edvin Moberg");
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    await expect(claimPlayer(w.as(OTHER), PLAYER)).rejects.toThrow("player_gone");
    await withdrawClaim(w.as(ME), MINE);
    expect((await claimPlayer(w.as(OTHER), PLAYER)).claim.state).toBe("asked");
    await w.over("m1");
    expect(await claimsAfterMatch(w.as("scorer"), "m1")).toEqual([]);
    expect((await answerClaim(w.as("cap1"), claimIdOf(PLAYER, OTHER), true)).claim.state).toBe("done");
    expect(w.matchesOf(OTHER)).toEqual(["m1"]);
  });

  describe("whoever else claims them", () => {
    const THEIRS = claimIdOf(PLAYER, OTHER);
    /** Two say it in the middle of a match, and the first gets the yes. */
    async function yesToOne() {
      const w = await world();
      await w.match("m1", [PLAYER], { live: true });
      await w.person(OTHER, "Edvin Moberg");
      await claimPlayer(w.as(ME), PLAYER);
      await claimPlayer(w.as(OTHER), PLAYER);
      expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("waits");
      return w;
    }
    const asked = async (w: World, uid = "cap1") => (await claimsToAnswer(w.as(uid), null)).map((c) => c.id);

    it("is not asked about meanwhile, nor told no", async () => {
      const w = await yesToOne();
      for (const team of [null, "t1"]) expect(await claimsToAnswer(w.as("cap1"), team)).toEqual([]);
      // From a page that was open before. After a yes to one, a no to the other comes easily.
      for (const yes of [true, false]) {
        await expect(answerClaim(w.as("cap1"), THEIRS, yes)).rejects.toThrow("yes_to_another");
      }
      expect(await myClaims(w.as(OTHER))).toMatchObject([{ state: "asked" }]);
      expect((await claimPlayer(w.as(OTHER), PLAYER)).claim.state).toBe("asked");
    });

    it("is asked about again when the first takes it back", async () => {
      const w = await yesToOne();
      await withdrawClaim(w.as(ME), MINE);
      expect(await asked(w)).toEqual([THEIRS]);
      expect((await answerClaim(w.as("cap1"), THEIRS, true)).claim.state).toBe("waits");
      await w.over("m1");
      await claimsAfterMatch(w.as("scorer"), "m1");
      expect(w.matchesOf(OTHER)).toEqual(["m1"]);
    });

    it("is asked about again when nothing comes of the first", async () => {
      const w = await yesToOne();
      w.blocked.add(ME);
      await w.over("m1");
      expect((await claimsAfterMatch(w.as("scorer"), "m1"))[0]?.claim.state).toBe("refused");
      expect(await asked(w)).toEqual([THEIRS]);
      expect((await answerClaim(w.as("cap1"), THEIRS, true)).claim.state).toBe("done");
    });

    it("hears no when the first gets the matches", async () => {
      const w = await yesToOne();
      await w.over("m1");
      await claimsAfterMatch(w.as("scorer"), "m1");
      expect(w.matchesOf(ME)).toEqual(["m1"]);
      expect(await myClaims(w.as(OTHER))).toMatchObject([{ state: "refused" }]);
      expect(await asked(w)).toEqual([]);
    });

    it("hears no as soon as the first of them moves", async () => {
      const w = await world();
      await matches(w, 12);
      await w.person(OTHER, "Edvin Moberg");
      await claimPlayer(w.as(ME), PLAYER);
      await claimPlayer(w.as(OTHER), PLAYER);
      expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("moving");
      expect(await myClaims(w.as(OTHER))).toMatchObject([{ state: "refused" }]);
    });

    it("is one of two, when both get a yes at the same moment", async () => {
      const w = await world();
      await w.match("m1", [PLAYER], { live: true });
      await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
      await w.person(OTHER, "Edvin Moberg");
      await claimPlayer(w.as(ME), PLAYER);
      await claimPlayer(w.as(OTHER), PLAYER);
      const said = await Promise.allSettled([
        answerClaim(w.as("cap1"), MINE, true),
        answerClaim(w.as("cap2"), THEIRS, true),
      ]);
      const won = said.findIndex((s) => s.status === "fulfilled");
      expect(said[1 - won]).toMatchObject({ status: "rejected", reason: { message: "yes_to_another" } });
      const [first, second] = won === 0 ? [ME, OTHER] : [OTHER, ME];
      expect(w.all(PLAYER_CLAIMS).map((c) => [c.user_id, c.state])).toEqual(
        expect.arrayContaining([[first, "waits"], [second, "asked"]]),
      );
      // That yes counts for nothing: they are asked once more, not given it unseen.
      await withdrawClaim(w.as(first), claimIdOf(PLAYER, first));
      expect((await moveClaim(w.as(second), claimIdOf(PLAYER, second))).claim.state).toBe("asked");
      expect(await asked(w)).toEqual([claimIdOf(PLAYER, second)]);
    });
  });

  it("is overruled by a captain's own hand", async () => {
    const w = await world();
    await w.match("m1", [PLAYER], { live: true });
    await w.person(OTHER, "Edvin Moberg");
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    await mergePlayer(w.as("cap1"), { teamId: "t1", from: PLAYER, to: OTHER });
    expect(w.matchesOf(OTHER)).toEqual(["m1"]);
    expect(await myClaims(w.as(ME))).toMatchObject([{ state: "refused" }]);
    await w.over("m1");
    expect(await claimsAfterMatch(w.as("scorer"), "m1")).toEqual([]);
  });

  it("asks again when whoever said yes runs the team no longer once it is over", async () => {
    const w = await world();
    await w.person("cap3", "Dev Rao");
    await w.ds.update("teams", "t1", { captain_id: "cap3" });
    await w.match("m1", [PLAYER], { live: true });
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap3"), MINE, true);
    await w.ds.update("teams", "t1", { captain_id: null });
    await w.over("m1");
    expect((await claimsAfterMatch(w.as("scorer"), "m1"))[0]?.claim).toMatchObject({
      state: "asked",
      waitingFor: [{ people: ["Ravi Shinde"] }],
    });
    expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("done");
    expect(w.all(PLAYER_MERGES)[0]?.by).toEqual(["cap1"]);
  });

  it("comes to nothing for one who was blocked meanwhile, or is in that match too", async () => {
    const w = await world();
    await w.match("m1", [PLAYER], { live: true });
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    await w.over("m1");
    w.blocked.add(ME);
    expect((await claimsAfterMatch(w.as("scorer"), "m1"))[0]?.claim.state).toBe("refused");
    expect(w.matchesOf(PLAYER)).toEqual(["m1"]);

    const both = await world();
    await both.match("m1", [PLAYER], { live: true });
    await claimPlayer(both.as(ME), PLAYER);
    await answerClaim(both.as("cap1"), MINE, true);
    const [innings] = both.all("innings");
    await both.ds.update("innings", "m1-1", {
      batting: [...(innings!.batting as object[]), { ...(innings!.batting as object[])[0], user_id: ME }],
    });
    await both.over("m1");
    expect((await claimsAfterMatch(both.as("scorer"), "m1"))[0]?.claim.state).toBe("refused");
    expect(both.matchesOf(PLAYER)).toEqual(["m1"]);
  });

  it("goes on for the others when one fails", async () => {
    const w = await world();
    await w.added("p2", "Tobias");
    await w.inSquad("t1", "p2");
    await w.person("tobias", "Tobias Falk");
    await w.match("m1", [PLAYER, "p2"], { live: true });
    await claimPlayer(w.as(ME), PLAYER);
    await claimPlayer(w.as("tobias"), "p2");
    await answerClaim(w.as("cap1"), MINE, true);
    await answerClaim(w.as("cap1"), claimIdOf("p2", "tobias"), true);
    await w.over("m1");
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const moved = await claimsAfterMatch(failingOnce(w.as("scorer"), "delete", "users"), "m1");
    expect(said).toHaveBeenCalledOnce();
    said.mockRestore();
    expect(moved.map((m) => m.claim.state)).toEqual(["done"]);
    // The one that failed goes on when somebody looks.
    await moveClaim(w.as(ME), MINE);
    await moveClaim(w.as("tobias"), claimIdOf("p2", "tobias"));
    expect(w.all(PLAYER_CLAIMS).map((c) => c.state)).toEqual(["done", "done"]);
    expect(w.matchesOf(PLAYER)).toEqual([]);
    expect(w.matchesOf("p2")).toEqual([]);
  });
});

describe("many matches", () => {
  it("move ten at a time, and say how far it is", async () => {
    const w = await world();
    await matches(w, 23);
    await claimPlayer(w.as(ME), PLAYER);
    const seen = [await answerClaim(w.as("cap1"), MINE, true)];
    while (seen.at(-1)!.claim.state === "moving" && seen.length < 9) {
      // Now the one, now the other.
      seen.push(await moveClaim(w.as(seen.length % 2 ? ME : "cap1"), MINE));
    }
    // Looked at once more: the same answer, but it was not finished just now.
    seen.push(await moveClaim(w.as("cap1"), MINE));
    expect(seen.map(({ claim, finished }) => [claim.state, claim.moved, claim.player.matches, finished])).toEqual([
      ["moving", 10, 23, false],
      ["moving", 20, 23, false],
      ["done", 23, 23, true],
      ["done", 23, 23, false],
    ]);
    expect(w.matchesOf(ME)).toHaveLength(23);
    expect(w.career(ME)).toMatchObject({ total_matches: 23, total_runs: 230 });
    expect((w.all(PLAYER_MERGES)[0]?.matches as string[]).length).toBe(23);
  });

  it("stopped in the middle, every match is whole and the other side's phone takes it up", async () => {
    const w = await world();
    await matches(w, 12);
    await claimPlayer(w.as(ME), PLAYER);
    // The ninth match of the batch cannot be saved.
    let moves = 0;
    const run = w.db.runTransaction.bind(w.db);
    const flaky = Object.assign(Object.create(w.db) as typeof w.db, {
      runTransaction: (work: Parameters<typeof run>[0]) => {
        moves += 1;
        if (moves === 11) throw new Error("14 UNAVAILABLE");
        return run(work);
      },
    });
    await expect(answerClaim({ ...w.as("cap1"), db: flaky }, MINE, true)).rejects.toThrow("14 UNAVAILABLE");
    const [theirs, mine] = [w.matchesOf(PLAYER), w.matchesOf(ME)];
    expect(mine.length).toBeGreaterThan(0);
    expect(theirs.length).toBeGreaterThan(2);
    expect([...theirs, ...mine].sort()).toHaveLength(12);
    expect(theirs.filter((m) => mine.includes(m))).toEqual([]);

    expect((await myClaims(w.as(ME)))[0]?.state).toBe("moving");
    for (let i = 0; i < 3; i += 1) await moveClaim(w.as(ME), MINE);
    expect(w.matchesOf(ME)).toHaveLength(12);
    expect(w.career(ME)).toMatchObject({ total_matches: 12, total_runs: 120 });
    expect(w.squadsOf(ME)).toEqual(["t1"]);
    expect(await w.ds.getById(PLAYER_CLAIMS, MINE)).toMatchObject({ state: "done", moved: 12 });
  });

  it.each([
    ["the contact details", "delete", "users_private"],
    ["the figures", "delete", "player_career_stats"],
    ["the profile", "delete", "users"],
    ["the claim", "update", PLAYER_CLAIMS],
  ] as const)("stopped after the last match, before %s, it is finished all the same", async (_, method, table) => {
    const w = await world({ squads: ["t1", "t2"] });
    await w.match("m1", [PLAYER]);
    await w.ds.update("teams", "t2", { captain_id: "cap1" });
    await claimPlayer(w.as(ME), PLAYER);
    await expect(answerClaim(failingOnce(w.as("cap1"), method, table), MINE, true)).rejects.toThrow("14 UNAVAILABLE");
    // It is theirs: it can only be finished now.
    await expect(withdrawClaim(w.as(ME), MINE)).rejects.toThrow("claim_is_moving");
    await w.person(OTHER, "Edvin Moberg");
    await expect(claimPlayer(w.as(OTHER), PLAYER)).rejects.toThrow(/player_gone|player_not_found/);

    expect((await moveClaim(w.as(ME), MINE)).claim).toMatchObject({ state: "done", moved: 1 });
    expect(w.matchesOf(ME)).toEqual(["m1"]);
    expect(w.squadsOf(ME)).toEqual(["t1", "t2"]);
    expect(await w.ds.getById("users", PLAYER)).toBeNull();
    const kept = w.all(PLAYER_MERGES)[0]!;
    expect((kept.squads as { id: string }[]).map((s) => s.id).sort()).toEqual([`t1-${PLAYER}`, `t2-${PLAYER}`]);
    expect(kept.done_at).toEqual(expect.any(String));
  });

  it.each([
    ["at once", false],
    ["when it is taken up again after stopping there", true],
  ])("take the one along that began with them while the last of them moved, %s", async (_, stops) => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    // The toss, with them as an opener, just before their place in the squad moves.
    const { update, query } = w.ds;
    let begun = false;
    vi.spyOn(w.ds, "update").mockImplementation(async (table, id, patch) => {
      if (table === "team_players" && !begun) {
        begun = true;
        await w.match("m2", [PLAYER], { live: true });
      }
      return update.call(w.ds, table, id, patch);
    });
    let stopped = !stops;
    vi.spyOn(w.ds, "query").mockImplementation(async (table, ...rest) => {
      if (table === "matches" && begun && !stopped) {
        stopped = true;
        throw new Error("14 UNAVAILABLE");
      }
      return query.call(w.ds, table, ...rest);
    });
    const byHand = () => mergePlayer(w.as("cap1"), { teamId: "t1", from: PLAYER, to: ME });
    if (stops) await expect(byHand()).rejects.toThrow("14 UNAVAILABLE");
    expect(await byHand()).toMatchObject({ done: true });
    expect(begun).toBe(true);
    expect(w.matchesOf(ME)).toEqual(["m1", "m2"]);
    expect(w.matchesOf(PLAYER)).toEqual([]);
    expect(await w.ds.getById("users", PLAYER)).toBeNull();
  });

  it("finished by two phones at once, loses nothing", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await matches(w, 11);
    await w.ds.update("teams", "t2", { captain_id: "cap1" });
    await claimPlayer(w.as(ME), PLAYER);
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("moving");
    const both = await Promise.all([ME, "cap1"].map((uid) => moveClaim(w.as(uid), MINE)));
    expect(both.map((b) => b.claim.state)).toEqual(["done", "done"]);
    expect(w.matchesOf(ME)).toHaveLength(11);
    expect(w.squadsOf(ME)).toEqual(["t1", "t2"]);
    expect(w.career(ME)).toMatchObject({ total_matches: 11, total_runs: 110 });
  });

  it("begun by two phones at once, are told as many as they were", async () => {
    const w = await world();
    await matches(w, 11);
    await claimPlayer(w.as(ME), PLAYER);
    // The yes was heard, and it stopped there.
    await w.ds.update(PLAYER_CLAIMS, MINE, { said: { t1: "cap1" } });
    // The first has moved ten of them when the second looks for the figures.
    const ds = new Proxy(w.ds, {
      get(target, key: keyof DataSource) {
        const own = target[key] as unknown as (...args: unknown[]) => unknown;
        if (key !== "getByIds") return typeof own === "function" ? own.bind(target) : own;
        return async (table: string, ids: string[]) => {
          if (table === "player_career_stats") {
            expect((await moveClaim(w.as(ME), MINE)).claim).toMatchObject({ state: "moving", moved: 10 });
          }
          return target.getByIds(table, ids);
        };
      },
    });
    const all = { matches: 11, runs: 110 };
    expect((await moveClaim({ ...w.as("cap1"), ds }, MINE)).claim).toMatchObject({ state: "moving", moved: 10, player: all });
    expect((await moveClaim(w.as(ME), MINE)).claim).toMatchObject({ state: "done", moved: 11, player: all });
  });

  it("wait again when their team starts to play in the middle", async () => {
    const w = await world();
    await matches(w, 12);
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    await w.match("m13", [PLAYER], { live: true });
    expect((await moveClaim(w.as(ME), MINE)).claim).toMatchObject({ state: "waits", moved: 10 });
    await expect(withdrawClaim(w.as(ME), MINE)).rejects.toThrow("claim_is_moving");
    await w.over("m13");
    await claimsAfterMatch(w.as("scorer"), "m13");
    expect(w.matchesOf(ME)).toHaveLength(13);
    expect(w.matchesOf(PLAYER)).toEqual([]);
  });

  it("go on by themselves after a match, however many there are", async () => {
    const w = await world();
    await matches(w, 25);
    await w.match("m26", [PLAYER], { live: true });
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    await w.over("m26");
    expect((await claimsAfterMatch(w.as("scorer"), "m26"))[0]).toMatchObject({ claim: { state: "done" }, finished: true });
    expect(w.matchesOf(ME)).toHaveLength(26);
  });

  it("can be finished by a captain's hand, for the same person only", async () => {
    const w = await world();
    await matches(w, 12);
    await w.person(OTHER, "Edvin Moberg");
    await claimPlayer(w.as(ME), PLAYER);
    await answerClaim(w.as("cap1"), MINE, true);
    const args = { teamId: "t1", from: PLAYER };
    await expect(mergePlayer(w.as("cap1"), { ...args, to: OTHER })).rejects.toThrow("player_gone");
    expect(await mergePlayer(w.as("cap1"), { ...args, to: ME })).toMatchObject({ done: true });
    expect(w.matchesOf(ME)).toHaveLength(12);
    expect(await w.ds.getById(PLAYER_CLAIMS, MINE)).toMatchObject({ state: "done", moved: 12 });
  });
});

describe("the player's own link", () => {
  const send = (w: World, uid = "cap1") => makePlayerLink(w.as(uid), "t1", PLAYER);

  it("gives whoever opens it everything at once", async () => {
    const w = await world();
    await matches(w, 2);
    const { token, until, player } = await send(w);
    expect(player).toMatchObject({ matches: 2, teams: [{ id: "t1" }] });
    expect(Date.parse(until) - Date.now()).toBeGreaterThan(29.9 * DAY);

    const taken = await takePlayerLink(w.as(ME), token);
    expect(taken).toMatchObject({ claim: { state: "done", moved: 2 }, finished: true });
    expect(w.matchesOf(ME)).toEqual(["m1", "m2"]);
    expect(w.all(PLAYER_MERGES)[0]).toMatchObject({ how: "link", by: ["cap1"], to: ME });
    // The answer was lost, or they are back to look: once more, and the same.
    const again = await takePlayerLink(w.as(ME), token);
    expect(again).toMatchObject({ claim: { state: "done", moved: 2 }, finished: false });
    // None of the day's ten: it was the captain's yes.
    expect(await spent(w, ME)).toEqual({});
    expect(await spent(w, "cap1")).toEqual({ invite: 1 });
  });

  it("is a secret of 144 bits, of which only the hash is kept", async () => {
    const w = await world();
    const { token } = await send(w);
    expect(Buffer.from(token, "base64url")).toHaveLength(18);
    expect(JSON.stringify(w.all(PLAYER_LINKS))).not.toContain(token);
    expect(w.all(PLAYER_LINKS)[0]?.id).toMatch(/^[0-9a-f]{64}$/);
  });

  it("opened by two phones at once, is one person's", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.person(OTHER, "Edvin Moberg");
    const { token } = await send(w);
    const taken = await Promise.allSettled([ME, OTHER].map((uid) => takePlayerLink(w.as(uid), token)));
    const winners = taken.filter((t) => t.status === "fulfilled");
    expect(winners).toHaveLength(1);
    expect(winners[0]?.value.claim.state).toBe("done");
    const [who, other] = taken[0]?.status === "fulfilled" ? [ME, OTHER] : [OTHER, ME];
    expect(w.matchesOf(who)).toEqual(["m1"]);
    expect(w.matchesOf(other)).toEqual([]);
    expect(await readPlayerLink(w.as(other), token)).toEqual({ state: "used", player: null, from: null });
    await expect(takePlayerLink(w.as(other), token)).rejects.toThrow("link_was_used");
  });

  it("opened by one person's two taps, is done once", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    const { token } = await send(w);
    const taps = await Promise.all([1, 2].map(() => takePlayerLink(w.as(ME), token)));
    expect(taps.map((t) => t.claim.state)).toEqual(["done", "done"]);
    expect(w.career(ME)).toMatchObject({ total_matches: 1, total_runs: 10 });
  });

  it("no longer works when a new one was made, after 30 days, or for nobody", async () => {
    const w = await world();
    const first = await send(w);
    const second = await send(w);
    expect(w.all(PLAYER_LINKS)).toHaveLength(1);
    await expect(takePlayerLink(w.as(ME), first.token)).rejects.toThrow("link_is_over");
    expect((await readPlayerLink(w.as(ME), first.token)).state).toBe("over");
    expect((await readPlayerLink(w.as(ME), second.token)).state).toBe("open");

    await w.ds.update(PLAYER_LINKS, String(w.all(PLAYER_LINKS)[0]?.id), { until: daysAgo(0.001) });
    expect((await readPlayerLink(w.as(ME), second.token)).state).toBe("over");
    await expect(takePlayerLink(w.as(ME), second.token)).rejects.toThrow("link_is_over");
    await expect(takePlayerLink(w.as(ME), "x".repeat(24))).rejects.toThrow("link_is_over");
    expect(w.squadsOf(PLAYER)).toEqual(["t1"]);
  });

  it("no longer works when the one who made it runs the team no more, or is blocked", async () => {
    const w = await world();
    await w.ds.update("teams", "t1", { captain_id: "cap2" });
    const { token } = await send(w, "cap2");
    w.blocked.add("cap2");
    await expect(takePlayerLink(w.as(ME), token)).rejects.toThrow("link_is_over");
    w.blocked.clear();
    await w.ds.update("teams", "t1", { captain_id: null });
    expect((await readPlayerLink(w.as(ME), token)).state).toBe("over");
    await expect(takePlayerLink(w.as(ME), token)).rejects.toThrow("link_is_over");
    // Nor when the player has come into a team they do not run.
    await w.ds.update("teams", "t1", { captain_id: "cap2" });
    await w.inSquad("tx", PLAYER);
    await expect(takePlayerLink(w.as(ME), token)).rejects.toThrow("link_is_over");
    expect(w.squadsOf(PLAYER)).toEqual(["t1", "tx"]);
  });

  it("is made by somebody who runs all their teams, for a player without an account", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await expect(send(w)).rejects.toThrow("in_other_teams");
    await expect(send(w, "scorer")).rejects.toThrow("not_authorized");
    await expect(send(w, ME)).rejects.toThrow("not_authorized");
    await expect(makePlayerLink(w.as(null), "t1", PLAYER)).rejects.toThrow("Authentication required");
    // Runs the other team of theirs, not this one.
    await expect(makePlayerLink(w.as("cap2"), "t1", PLAYER)).rejects.toThrow("not_authorized");
    await w.ds.update("teams", "t2", { captain_id: "cap1" });
    expect((await send(w)).player.teams).toEqual([{ id: "t1", name: "Lakeside Juniors" }]);
    await expect(makePlayerLink(w.as("cap1"), "t1", ME)).rejects.toThrow("player_has_account");
  });

  it("becomes a question when the names are nothing alike, and stays good for the right one", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await w.person("tobias", "Tobias Falk");
    const { token } = await send(w);
    const asked = await takePlayerLink(w.as("tobias"), token);
    expect(asked.claim.state).toBe("asked");
    expect(whoIn(asked)).toEqual(["cap1"]);
    expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
    expect((await readPlayerLink(w.as("tobias"), token)).state).toBe("yours");
    // Opened again: still the same question.
    expect((await takePlayerLink(w.as("tobias"), token)).ask).toEqual([]);

    expect((await readPlayerLink(w.as(ME), token)).state).toBe("open");
    expect((await takePlayerLink(w.as(ME), token)).claim.state).toBe("done");
    expect(await myClaims(w.as("tobias"))).toMatchObject([{ state: "refused" }]);
  });

  /** What a link for `player` is to an account called `name`. */
  async function linkIs(name: string, player: string) {
    const w = await world();
    await w.ds.update("users", PLAYER, { full_name: player });
    await w.person("who", name);
    return (await takePlayerLink(w.as("who"), (await send(w)).token)).claim.state;
  }

  it.each([
    ["Edvin", "Edvin Norling"],
    ["Edvine N", "Edvin Norling"],
    ["E Norling", "Edvin Norling"],
    ["Norling", "Edvin Norling"],
    ["Edvin Norling", "edvin 10"],
  ])("is done at once for %s where the player is called %s", async (name, player) => {
    expect(await linkIs(name, player)).toBe("done");
  });

  it.each([
    // A brother's first name, a namesake's surname.
    ["Tobias Norling", "Edvin Norling"],
    ["Edvin Brandt", "Edvin Norling"],
    // An account without a name is called "Player".
    ["Player", "Player 7"],
    ["", "Player 7"],
  ])("asks about \"%s\" where the player is called %s", async (name, player) => {
    expect(await linkIs(name, player)).toBe("asked");
  });

  describe("where it did not fit", () => {
    const TOBIAS = claimIdOf(PLAYER, "tobias");
    /** Tobias opens a link that is edvin's, and then calls himself so. */
    async function renamed({ askedBefore = false } = {}) {
      const w = await world();
      await w.match("m1", [PLAYER]);
      await w.person("tobias", "Tobias Falk");
      if (askedBefore) await claimPlayer(w.as("tobias"), PLAYER);
      const { token } = await send(w);
      expect((await takePlayerLink(w.as("tobias"), token)).claim.state).toBe("asked");
      await w.ds.update("users", "tobias", { full_name: "edvin" });
      return { w, token, open: async (link = token) => (await takePlayerLink(w.as("tobias"), link)).claim.state };
    }

    it.each([[false], [true]])("stays a question under another name (asked by themselves before: %s)", async (askedBefore) => {
      const { w, open } = await renamed({ askedBefore });
      expect(await open()).toBe("asked");
      expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
      // It is not in the way of a yes, nor of the one it was meant for.
      expect((await answerClaim(w.as("cap1"), TOBIAS, true)).claim.state).toBe("done");
      expect(w.matchesOf("tobias")).toEqual(["m1"]);
    });

    it("stays one when they take it back and open the link again", async () => {
      const { w, open } = await renamed();
      await withdrawClaim(w.as("tobias"), TOBIAS);
      expect(w.all(PLAYER_CLAIMS)).toEqual([]);
      expect(await open()).toBe("asked");
      // Or say it by themselves in between.
      await withdrawClaim(w.as("tobias"), TOBIAS);
      await claimPlayer(w.as("tobias"), PLAYER);
      expect(await open()).toBe("asked");
      expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
    });

    it("stays one with every newer link", async () => {
      const { w, open } = await renamed();
      for (let i = 0; i < 2; i += 1) expect(await open((await send(w)).token)).toBe("asked");
      expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
      expect((await takePlayerLink(w.as(ME), (await send(w)).token)).claim.state).toBe("done");
    });
  });

  it("is a yes to somebody who had asked already", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    await claimPlayer(w.as(ME), PLAYER);
    const before = { asked_at: daysAgo(2), updated_at: daysAgo(2) };
    await w.ds.update(PLAYER_CLAIMS, MINE, before);
    const { token } = await send(w);
    const { claim } = await takePlayerLink(w.as(ME), token);
    expect(claim).toMatchObject({ id: MINE, state: "done", askedAt: before.asked_at });
  });

  it("is one to somebody who asks while it is on its way", async () => {
    const w = await world();
    await w.match("m1", [PLAYER]);
    const { token } = await send(w);
    await claimPlayer(w.as(ME), PLAYER);
    expect((await takePlayerLink(w.as(ME), token)).claim.state).toBe("done");
  });

  describe("after a no", () => {
    /** Asked, and told no; then time goes on. */
    const toldNo = async (w: World, uid = ME, by = "cap1") => {
      await claimPlayer(w.as(uid), PLAYER);
      await answerClaim(w.as(by), claimIdOf(PLAYER, uid), false);
      await new Promise((resolve) => setTimeout(resolve, 2));
    };

    it.each([
      ["called like the player", ME],
      ["called otherwise", "tobias"],
    ])("asks once more by a link made later, and says so to the captain (%s)", async (_, uid) => {
      const w = await world();
      await w.match("m1", [PLAYER]);
      await w.person("tobias", "Tobias Falk");
      await toldNo(w, uid);
      const { token } = await send(w);
      expect((await readPlayerLink(w.as(uid), token)).state).toBe("open");
      const taps = await Promise.all([1, 2].map(() => takePlayerLink(w.as(uid), token)));
      // However often, and by however many.
      taps.push(await takePlayerLink(w.as(uid), token), await takePlayerLink(w.as(uid), (await send(w)).token));
      expect(taps.map((t) => t.claim.state)).toEqual(Array(4).fill("asked"));
      expect(whoIn(...taps)).toEqual(["cap1"]);
      expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
      expect(await claimsToAnswer(w.as("cap1"), null)).toMatchObject([{ saidNo: { by: null } }]);

      expect((await answerClaim(w.as("cap1"), claimIdOf(PLAYER, uid), true)).claim.state).toBe("done");
      expect(w.matchesOf(uid)).toEqual(["m1"]);
    });

    it("names who said it to the others who run the team, and nobody where none was said", async () => {
      const w = await world();
      await w.person(OTHER, "Edvin Moberg");
      await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
      await toldNo(w, ME, "cap2");
      await takePlayerLink(w.as(ME), (await send(w)).token);
      await claimPlayer(w.as(OTHER), PLAYER);
      const before = async (uid: string) =>
        Object.fromEntries((await claimsToAnswer(w.as(uid), "t1")).map((c) => [c.who.id, c.saidNo]));
      expect(await before("cap1")).toEqual({ [ME]: { by: "Asha More" }, [OTHER]: undefined });
      expect(await before("cap2")).toEqual({ [ME]: { by: null }, [OTHER]: undefined });
    });

    it("stands again when that question is taken back, and by the same link they can ask again", async () => {
      const w = await world();
      await toldNo(w);
      const { token } = await send(w);
      await takePlayerLink(w.as(ME), token);
      await withdrawClaim(w.as(ME), MINE);
      expect(await claimsToAnswer(w.as("cap1"), null)).toEqual([]);
      await expect(claimPlayer(w.as(ME), PLAYER)).rejects.toThrow("said_no_before");
      expect((await takePlayerLink(w.as(ME), token)).claim.state).toBe("asked");
      expect(await claimsToAnswer(w.as("cap1"), null)).toMatchObject([{ saidNo: { by: null } }]);
      // Not once the captain has thought better of it.
      await w.match("m1", [PLAYER], { live: true });
      expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("waits");
      await withdrawClaim(w.as(ME), MINE);
      expect((await claimPlayer(w.as(ME), PLAYER)).claim.state).toBe("asked");
      expect((await claimsToAnswer(w.as("cap1"), null))[0]).not.toHaveProperty("saidNo");
    });

    it("and one more no, that link is over for them", async () => {
      const w = await world();
      await toldNo(w);
      const { token } = await send(w);
      await takePlayerLink(w.as(ME), token);
      await answerClaim(w.as("cap1"), MINE, false);
      await expect(takePlayerLink(w.as(ME), token)).rejects.toThrow("said_no_before");
      await new Promise((resolve) => setTimeout(resolve, 2));
      expect((await takePlayerLink(w.as(ME), (await send(w)).token)).claim.state).toBe("asked");
    });

    it("is a yes where the no was not a person's", async () => {
      const w = await world();
      await claimPlayer(w.as(ME), PLAYER);
      await w.match("m1", [PLAYER, ME]);
      await expect(answerClaim(w.as("cap1"), MINE, true)).rejects.toThrow("they_played_together");
      // Somebody had put in the wrong one, and mended it.
      for (const table of ["matches", "innings", "player_matches"]) {
        for (const { id } of w.all(table)) await w.ds.delete(table, id);
      }
      await new Promise((resolve) => setTimeout(resolve, 2));
      expect((await takePlayerLink(w.as(ME), (await send(w)).token)).claim.state).toBe("done");
    });

    it("does not count when it was made before", async () => {
      const w = await world();
      const { token } = await send(w);
      await new Promise((resolve) => setTimeout(resolve, 2));
      await toldNo(w);
      await expect(takePlayerLink(w.as(ME), token)).rejects.toThrow("said_no_before");
      expect(w.squadsOf(PLAYER)).toEqual(["t1"]);
      expect(w.all(PLAYER_LINKS)[0]?.used_by).toBeNull();
      // Nor does a newer link let them ask without it.
      await send(w);
      await expect(claimPlayer(w.as(ME), PLAYER)).rejects.toThrow("said_no_before");
    });

    it("is refused all the same for somebody they played with", async () => {
      const w = await world();
      await toldNo(w);
      await w.match("m1", [PLAYER, ME]);
      const { token } = await send(w);
      await expect(takePlayerLink(w.as(ME), token)).rejects.toThrow("players_played_together: 1 edvin");
      expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
      expect(await myClaims(w.as(ME))).toMatchObject([{ state: "refused" }]);
    });
  });

  it("is to be sent on by the one who made it, who can look at it", async () => {
    const w = await world();
    const { token } = await send(w);
    await expect(takePlayerLink(w.as("cap1"), token)).rejects.toThrow("link_is_own");
    expect(await readPlayerLink(w.as("cap1"), token)).toMatchObject({ state: "own", from: "Ravi Shinde" });
    expect(await readPlayerLink(w.as(null), token)).toMatchObject({
      state: "open",
      from: "Ravi Shinde",
      player: { id: PLAYER, name: "edvin" },
    });
    await expect(takePlayerLink(w.as(null), token)).rejects.toThrow("Authentication required");
  });

  it("is refused for somebody they played with, and stays good", async () => {
    const w = await world();
    await w.match("m1", [PLAYER, ME]);
    const { token } = await send(w);
    await expect(takePlayerLink(w.as(ME), token)).rejects.toThrow("players_played_together: 1 edvin");
    expect(w.all(PLAYER_LINKS)[0]?.used_by).toBeNull();
    expect((await readPlayerLink(w.as(null), token)).state).toBe("open");
  });

  it("taken during a match waits like any other, and is theirs already", async () => {
    const w = await world();
    await w.match("m1", [PLAYER], { live: true });
    const { token } = await send(w);
    expect((await takePlayerLink(w.as(ME), token)).claim.state).toBe("waits");
    expect((await readPlayerLink(w.as(ME), token)).state).toBe("yours");
    // Theirs, so there is no new link to it.
    await expect(send(w)).rejects.toThrow("player_gone");
    await w.over("m1");
    await claimsAfterMatch(w.as("scorer"), "m1");
    expect((await takePlayerLink(w.as(ME), token)).claim.state).toBe("done");
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });
});

describe("a player who leads a team by name", () => {
  const leads = async (w: World, uid = "cap1") =>
    (await claimsToAnswer(w.as(uid), null)).map((c) => c.player.leads);

  it("hands it on, and whoever is to say yes is told so as it stands then", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await w.ds.update("teams", "t2", { captain_id: "cap1" });
    await claimPlayer(w.as(ME), PLAYER);
    expect(await leads(w)).toEqual([undefined]);
    for (const role of ["captain_id", "vice_captain_id"]) {
      await w.ds.update("teams", "t1", { [role]: PLAYER });
      expect(await leads(w)).toEqual([["Lakeside Juniors"]]);
      // They may well make somebody else captain first.
      await w.ds.update("teams", "t1", { [role]: null });
      expect(await leads(w)).toEqual([undefined]);
    }
    await w.ds.update("teams", "t1", { captain_id: PLAYER });
    expect((await answerClaim(w.as("cap1"), MINE, true)).claim.state).toBe("done");
    expect(await w.ds.getById("teams", "t1")).toMatchObject({ captain_id: ME });
  });

  it("by running its club as well", async () => {
    const w = await world();
    await w.ds.insert("clubs", [{ id: "c1", name: "Lakeside", owner_id: "owner" }]);
    await w.ds.insert("club_memberships", [
      { id: "m1", club_id: "c1", user_id: PLAYER, role: "admin", status: "active" },
    ]);
    await w.ds.update("teams", "t1", { club_id: "c1" });
    await claimPlayer(w.as(ME), PLAYER);
    expect(await leads(w)).toEqual([["Lakeside Juniors"]]);
    await w.ds.update("club_memberships", "m1", { role: "member" });
    expect(await leads(w)).toEqual([undefined]);
  });

  it("is told of each team to whoever sends their link, and to nobody who opens it", async () => {
    const w = await world({ squads: ["t1", "t2"] });
    await w.ds.update("teams", "t2", { created_by: "cap1", vice_captain_id: PLAYER });
    await w.ds.update("teams", "t1", { captain_id: PLAYER });
    const { token, player } = await makePlayerLink(w.as("cap1"), "t1", PLAYER);
    expect(player.leads?.sort()).toEqual(["Hilltop", "Lakeside Juniors"]);
    expect((await readPlayerLink(w.as("cap1"), token)).player?.leads).toHaveLength(2);
    for (const uid of [null, ME]) expect((await readPlayerLink(w.as(uid), token)).player).not.toHaveProperty("leads");

    await w.ds.update("teams", "t1", { captain_id: null });
    await w.ds.update("teams", "t2", { vice_captain_id: null });
    expect((await makePlayerLink(w.as("cap1"), "t1", PLAYER)).player).not.toHaveProperty("leads");
  });
});

describe("who is called like me", () => {
  const names = async (w: World, uid = ME) => (await findMyself(w.as(uid))).map((p) => p.name);

  it("are players without an account, those with matches first", async () => {
    const w = await world();
    await w.person("k2", "Edvin Norling");
    for (const [id, name] of [
      ["a1", "Edvin Norling"],
      ["a2", "Edvine N"],
      ["a3", "Edvin Brandt"],
      ["a4", "Jonas Norling"],
      ["a5", "edwin 7"],
    ] as const) {
      await w.added(id, name);
      await w.inSquad("t2", id);
    }
    await w.match("m1", [PLAYER]);
    await w.match("m2", ["a5"], { side: "t2" });
    await w.match("m3", ["a5"], { side: "t2" });
    // Another surname is another person, and so is another first name.
    expect(await names(w)).toEqual(["edwin 7", "edvin", "Edvin Norling", "Edvine N"]);
    expect((await findMyself(w.as(ME)))[1]).toMatchObject({
      matches: 1,
      runs: 10,
      teams: [{ id: "t1", name: "Lakeside Juniors" }],
      moreTeams: 0,
      lastPlayed: expect.stringMatching(/^2026-12-01/),
    });
  });

  it("are not somebody they played with, asked for already, or were told they are not", async () => {
    const w = await world();
    for (const id of ["a1", "a2", "a3"]) {
      await w.added(id, "Edvin");
      await w.inSquad("t1", id);
    }
    await w.match("m1", ["a1", ME]);
    await claimPlayer(w.as(ME), "a2");
    await claimPlayer(w.as(ME), "a3");
    await answerClaim(w.as("cap1"), claimIdOf("a3", ME), false);
    expect((await findMyself(w.as(ME))).map((p) => p.id)).toEqual([PLAYER]);
  });

  it("are eight at most, and none in no team", async () => {
    const w = await world({ squads: [] });
    expect(await names(w)).toEqual([]);
    for (let i = 1; i <= 12; i += 1) {
      await w.added(`k${i}`, "Edvin");
      await w.inSquad("t1", `k${i}`);
    }
    expect(await names(w)).toHaveLength(8);
  });

  it("are nobody for an account without a name", async () => {
    const w = await world();
    await w.person("nameless", "Player");
    await w.added("p7", "Player 7");
    await w.inSquad("t1", "p7");
    expect(await names(w, "nameless")).toEqual([]);
  });

  it("say how many teams there are beyond three", async () => {
    const w = await world({ squads: ["t1", "t2", "tx"] });
    for (const id of ["d1", "d2"]) {
      await w.team(id, id, "cap1");
      await w.inSquad(id, PLAYER);
    }
    const [player] = await findMyself(w.as(ME));
    expect([player?.teams.length, player?.moreTeams]).toEqual([3, 2]);
  });
});

describe("the players without an account in a squad", () => {
  it("are told by name to anybody, with nothing that is not public", async () => {
    const w = await world();
    await w.added("a1", "Amit");
    await w.inSquad("t1", "a1");
    await w.inSquad("t1", "cap2");
    await w.ds.insert("users_private", [{ id: "a1", email: "amit@example.com" }]);
    await w.match("m1", [PLAYER]);
    const players = (await playersWithoutAccount(w.ds, "t1"))!;
    expect(players.map((p) => [p.name, p.matches])).toEqual([["Amit", 0], ["edvin", 1]]);
    expect(JSON.stringify(players)).not.toMatch(/@|email/);
    expect(await playersWithoutAccount(w.ds, "nowhere")).toBeNull();
  });
});

describe("what is told of a claim", () => {
  it("names who asks without their email, and is over after two weeks", async () => {
    const w = await world();
    await w.ds.insert("users_private", [{ id: ME, email: "me@example.com" }, { id: "cap1", email: "cap@example.com" }]);
    await w.match("m1", [ME], { side: "t2" });
    await claimPlayer(w.as(ME), PLAYER);
    const waiting = await claimsToAnswer(w.as("cap1"), null);
    expect(waiting).toMatchObject([{ who: { id: ME, name: "Edvin Norling", username: ME, matches: 1 } }]);
    const mine = await myClaims(w.as(ME));
    expect(JSON.stringify([waiting, mine])).not.toMatch(/@|email/);
    expect(await myClaims(w.as("cap1"))).toEqual([]);

    await answerClaim(w.as("cap1"), MINE, true);
    expect(await myClaims(w.as(ME))).toHaveLength(1);
    await w.ds.update(PLAYER_CLAIMS, MINE, { updated_at: daysAgo(15) });
    expect(await myClaims(w.as(ME))).toEqual([]);
  });
});

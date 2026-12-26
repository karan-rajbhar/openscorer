import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { setBlock } from "~/lib/blocks/store";
import { answerClaim, claimPlayer, claimsToAnswer, makePlayerLink } from "./claims";
import { claimIdOf } from "./claim-docs";
import { mergePlayer, previewPlayerMerge } from "./merge-player";
import { addTeamPlayer, addTeamPlayers, ensureOwnProfile } from "./profiles";
import { assertHasSay, teamsWithSay } from "./whose-player";
import { callRpc } from "./index";
import { ME, PLAYER, world } from "./__fixtures__/claims";

/**
 * 27 Dec: one scorer had added a regular by name, and somebody else who set
 * up the next match picked that same player: "Only an admin of a team this
 * player is in or has played for can add them to a squad". `cap1` made
 * `edvin` for `t1`; `cap2` runs `t2` and has nothing to do with `t1`.
 */
describe("a player without an account, picked by somebody else", () => {
  let w: Awaited<ReturnType<typeof world>>;
  const MINE = claimIdOf(PLAYER, ME);
  const entry = (team: string, player = PLAYER) =>
    w.all("team_players").find((r) => r.team_id === team && r.user_id === player);
  const pick = () => addTeamPlayer(w.ds, "cap2", "t2", PLAYER);
  const say = async () => (await teamsWithSay(w.ds, PLAYER)).map((t) => t.id);
  const maySpeak = (who: string, every: boolean) =>
    assertHasSay(w.ds, who, PLAYER, { every }).then(() => true, (err: Error) => err.message);
  const REFUSED = "not_authorized: placeholder_in_other_teams";

  beforeEach(async () => {
    w = await world();
  });

  describe("plays for them", () => {
    it("picked alone, ticked with others, and for a match being scored", async () => {
      await expect(pick()).resolves.toEqual({ user_id: PLAYER, full_name: "edvin" });
      expect(entry("t2")).toMatchObject({ added_by: "cap2", guest: true });

      await w.team("t3", "Evening Side", "cap2");
      const ticked = await addTeamPlayers(w.ds, "cap2", "t3", [PLAYER, ME]);
      expect(ticked).toEqual({
        added: [{ user_id: PLAYER, full_name: "edvin" }, { user_id: ME, full_name: "Edvin Norling" }],
        refused: [],
      });
      expect(entry("t3")).toMatchObject({ guest: true });
      // Who has an account says themselves who they are.
      expect(entry("t3", ME)).not.toHaveProperty("guest");

      await w.team("t4", "Night Side", "cap2");
      await w.match("m1", [], { side: "t4", live: true });
      await addTeamPlayer(w.ds, "scorer", "t4", PLAYER, "m1", true);
      expect(entry("t4")).toMatchObject({ added_by: "scorer", guest: true });
    });

    it("as one player: every match is on the one profile", async () => {
      await w.match("m1", [PLAYER]);
      await pick();
      await w.match("m2", [PLAYER], { side: "t2" });
      expect(w.matchesOf(PLAYER)).toEqual(["m1", "m2"]);
      expect(w.career(PLAYER)).toMatchObject({ total_matches: 2, total_runs: 20 });
    });

    it("but not for somebody whom those who lead the player's team have blocked, except while scoring", async () => {
      await setBlock(w.ds, "cap1", "cap2", true);
      await expect(pick()).rejects.toThrow("This player cannot be added.");
      expect((await addTeamPlayers(w.ds, "cap2", "t2", [PLAYER])).refused).toEqual([
        { user_id: PLAYER, reason: "This player cannot be added." },
      ]);
      expect(entry("t2")).toBeUndefined();

      await w.match("m1", [], { side: "t2", live: true });
      await w.ds.update("matches", "m1", { created_by: "cap2" });
      await addTeamPlayer(w.ds, "cap2", "t2", PLAYER, "m1");
      expect(entry("t2")).toMatchObject({ guest: true });
    });
  });

  describe("stays the first team's", () => {
    it("who alone says what they are called and whose their matches become", async () => {
      await pick();
      await w.match("m1", [PLAYER], { side: "t2" });
      expect(await say()).toEqual(["t1"]);
      for (const every of [true, false]) {
        expect(await maySpeak("cap2", every)).toBe(REFUSED);
        // And needs no yes of those who only took them along.
        expect(await maySpeak("cap1", every)).toBe(true);
      }
      await expect(makePlayerLink(w.as("cap2"), "t2", PLAYER)).rejects.toThrow("from_another_team");
      await expect(makePlayerLink(w.as("cap1"), "t1", PLAYER)).resolves.toMatchObject({ player: { id: PLAYER } });

      await w.added("own", "Edvin Two");
      await w.inSquad("t2", "own");
      await expect(
        mergePlayer(w.as("cap2"), { teamId: "t2", from: PLAYER, to: "own" }),
      ).rejects.toThrow(REFUSED);
      expect(await w.ds.getById("users", PLAYER)).not.toBeNull();
    });

    it("also when they are taken out and put in again, having played", async () => {
      await pick();
      await w.match("m1", [PLAYER], { side: "t2" });
      await w.ds.delete("team_players", String(entry("t2")!.id));
      expect(await say()).toEqual(["t1"]);
      await pick();
      expect(entry("t2")).toMatchObject({ guest: true });
    });

    it("also once it has taken them out of its own squad, if they played for it", async () => {
      await w.match("m1", [PLAYER]);
      await pick();
      await w.match("m2", [PLAYER], { side: "t2" });
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      expect(await say()).toEqual(["t1"]);
      expect(await maySpeak("cap2", false)).toBe(REFUSED);
      // And has them back as its own.
      await addTeamPlayer(w.ds, "cap1", "t1", PLAYER);
      expect(entry("t1")).not.toHaveProperty("guest");
      expect(await say()).toEqual(["t1"]);
    });

    it("until nobody of it is left: then whoever has them says", async () => {
      await pick();
      await w.team("t3", "Evening Side", "scorer");
      await addTeamPlayer(w.ds, "scorer", "t3", PLAYER);
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      expect((await say()).sort()).toEqual(["t2", "t3"]);
      // Two teams have them now: either may put the name right, and both have to give them away.
      expect(await maySpeak("cap2", false)).toBe(true);
      expect(await maySpeak("cap2", true)).toBe(REFUSED);
    });
  });

  describe("is no guest", () => {
    it("in another team of whoever runs theirs", async () => {
      await w.team("t3", "Sunday Side", "cap1");
      await addTeamPlayer(w.ds, "cap1", "t3", PLAYER);
      expect(entry("t3")).not.toHaveProperty("guest");
    });

    it("in a team of whoever made the match, added by a scorer they invited", async () => {
      await w.team("t3", "Sunday Side", "cap1");
      await w.match("m1", [], { side: "t3", live: true });
      await w.ds.update("matches", "m1", { created_by: "cap1", match_admins: ["cap1", "cap2"] });
      await addTeamPlayer(w.ds, "cap2", "t3", PLAYER, "m1");
      expect(entry("t3")).not.toHaveProperty("guest");
      // The other side is somebody else's: it gets no say with it.
      await addTeamPlayer(w.ds, "cap2", "tx", PLAYER, "m1");
      expect(entry("tx")).toMatchObject({ guest: true });
    });

    it("when nobody has them", async () => {
      await w.added("orphan", "Imran Qureshi");
      await addTeamPlayer(w.ds, "cap2", "t2", "orphan");
      expect(entry("t2", "orphan")).not.toHaveProperty("guest");
    });
  });

  describe("signs in and says \"That's me\"", () => {
    it("and only the first team is asked, for the matches of both", async () => {
      await w.match("m1", [PLAYER]);
      await pick();
      await w.match("m2", [PLAYER], { side: "t2" });
      const { claim } = await claimPlayer(w.as(ME), PLAYER);
      expect(claim.waitingFor).toEqual([{ team: { id: "t1", name: "Lakeside Juniors" }, people: ["Ravi Shinde"] }]);
      expect(await claimsToAnswer(w.as("cap2"), null)).toEqual([]);
      for (const yes of [true, false]) {
        await expect(answerClaim(w.as("cap2"), MINE, yes)).rejects.toThrow("not_authorized");
      }
      expect((await answerClaim(w.as("cap1"), MINE, true)).claim).toMatchObject({ state: "done", moved: 2 });
      expect(w.matchesOf(ME)).toEqual(["m1", "m2"]);
      expect(w.squadsOf(ME)).toEqual(["t1", "t2"]);
      // With an account they are nobody's guest.
      expect(entry("t2", ME)?.guest ?? false).toBe(false);
    });

    it("but does not get to run a team that had its guest for a captain", async () => {
      await w.ds.update("teams", "t1", { vice_captain_id: PLAYER });
      await pick();
      await w.ds.update("teams", "t2", { captain_id: PLAYER });
      await w.ds.update("team_players", String(entry("t2")!.id), { role_in_team: "captain" });
      await claimPlayer(w.as(ME), PLAYER);
      await answerClaim(w.as("cap1"), MINE, true);
      // The team that said yes gave them that part too.
      expect(await w.ds.getById("teams", "t1")).toMatchObject({ vice_captain_id: ME });
      expect(await w.ds.getById("teams", "t2")).toMatchObject({ captain_id: null });
      // They were its captain, and past matches go on saying so.
      expect(entry("t2", ME)).toMatchObject({ role_in_team: "captain" });
    });

    it("nor by an invitation of the first team", async () => {
      await pick();
      await w.ds.update("teams", "t2", { captain_id: PLAYER });
      await w.ds.insert("users_private", [{ id: PLAYER, email: "edvin@example.com" }]);
      await ensureOwnProfile(w.ds, {
        id: "new",
        email: "edvin@example.com",
        phone: null,
        user_metadata: { full_name: "Edvin Norling" },
      });
      expect(w.squadsOf("new")).toEqual(["t1", "t2"]);
      expect(await w.ds.getById("teams", "t2")).toMatchObject({ captain_id: null });
      expect(entry("t2", "new")?.guest ?? false).toBe(false);
    });

    it("and waits for a match they are playing as a guest", async () => {
      await pick();
      await w.match("m1", [PLAYER], { side: "t2", live: true });
      await claimPlayer(w.as(ME), PLAYER);
      expect((await answerClaim(w.as("cap1"), MINE, true)).claim).toMatchObject({ state: "waits" });
      expect(w.matchesOf(PLAYER)).toEqual(["m1"]);
    });
  });

  describe("was added a second time meanwhile, because of the error", () => {
    beforeEach(async () => {
      await w.added("twin", "Edvin N");
      await w.inSquad("t2", "twin");
      await w.match("m2", ["twin"], { side: "t2" });
    });

    it("and is put together into the first, who stays the first team's", async () => {
      await w.match("m1", [PLAYER]);
      await expect(
        mergePlayer(w.as("cap2"), { teamId: "t2", from: "twin", to: PLAYER }),
      ).resolves.toMatchObject({ done: true });
      expect(w.matchesOf(PLAYER)).toEqual(["m1", "m2"]);
      expect(entry("t2")).toMatchObject({ guest: true });
      expect(await say()).toEqual(["t1"]);
    });

    it("who may be a guest there already", async () => {
      await pick();
      await mergePlayer(w.as("cap2"), { teamId: "t2", from: "twin", to: PLAYER });
      expect(w.all("team_players").filter((r) => r.team_id === "t2")).toHaveLength(1);
      expect(await say()).toEqual(["t1"]);
    });

    it("and in a team of one who has a say over both they are at home", async () => {
      await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
      await mergePlayer(w.as("cap2"), { teamId: "t2", from: "twin", to: PLAYER });
      expect(entry("t2")?.guest ?? false).toBe(false);
    });
  });

  it("replaced in a match, is not that side's to put together with somebody", async () => {
    const left = (match: string) =>
      callRpc("player_leftover", { p_user_id: PLAYER, p_match_id: match }, { ds: w.ds, db: null, uid: "cap2", user: null });
    await pick();
    await w.match("now", ["cap2"], { side: "t2" });
    // With no other match they can simply leave the squad.
    expect(await left("now")).toEqual({ placeholder: true, otherMatches: 0, guest: false });
    await w.match("m1", [PLAYER]);
    expect(await left("now")).toEqual({ placeholder: true, otherMatches: 1, guest: true });
    expect(await left("m1")).toEqual({ placeholder: true, otherMatches: 1, guest: false });
  });

  it("whoever makes a player of theirs one with them is told first whose the two are then", async () => {
    await w.added("twin", "Edvin N");
    await w.inSquad("t2", "twin");
    await w.match("m2", ["twin"], { side: "t2" });
    const preview = () => previewPlayerMerge(w.ds, "cap2", { teamId: "t2", from: "twin", to: PLAYER });
    expect(await preview()).toEqual({ matches: 1, together: 0, from: { id: "t1", name: "Lakeside Juniors" } });
    // Not where they have a say themselves.
    await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
    expect(await preview()).toEqual({ matches: 1, together: 0 });
  });

  it("whoever runs the team they play for is told whose they are", async () => {
    await pick();
    await w.added("own", "Imran Qureshi");
    await w.inSquad("t2", "own");
    const others = (uid: string | null) =>
      callRpc("players_of_others", { p_user_ids: [PLAYER, "own"] }, { ds: w.ds, db: null, uid, user: null });
    expect(await others("cap2")).toEqual({ [PLAYER]: { id: "t1", name: "Lakeside Juniors" } });
    expect(await others("cap1")).toEqual({ own: { id: "t2", name: "Hilltop" } });
    expect(await others(null)).toEqual({});
  });
});

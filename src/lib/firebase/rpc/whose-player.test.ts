import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { setBlock } from "~/lib/blocks/store";
import { answerClaim, claimPlayer, claimsToAnswer, makePlayerLink } from "./claims";
import { claimIdOf } from "./claim-docs";
import { deleteTeam } from "./delete-team";
import { mergePlayer, previewPlayerMerge, removeLeftoverPlayer } from "./merge-player";
import {
  addTeamPlayer,
  addTeamPlayers,
  createTeamPlayer,
  createTeamPlayers,
  ensureOwnProfile,
  remapUserId,
} from "./profiles";
import { assertHasSay, settleWhose, teamsWithSay, whoseAre } from "./whose-player";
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

    it("and if they never did: a squad they left is no way to somebody else's", async () => {
      await pick();
      await w.match("m2", [PLAYER], { side: "t2" });
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      expect(await say()).toEqual(["t1"]);
      expect(await maySpeak("cap2", false)).toBe(REFUSED);
      // Nor by way of another team of those who took them along.
      await w.team("t3", "Evening Side", "cap2");
      await addTeamPlayer(w.ds, "cap2", "t3", PLAYER);
      expect(entry("t3")).toMatchObject({ guest: true });
      await addTeamPlayer(w.ds, "cap1", "t1", PLAYER);
      expect(entry("t1")).not.toHaveProperty("guest");
      expect(await say()).toEqual(["t1"]);
    });

    it("until it is gone: then the team that took them along first", async () => {
      await pick();
      await w.team("t3", "Evening Side", "scorer");
      await new Promise((done) => setTimeout(done, 2));
      await addTeamPlayer(w.ds, "scorer", "t3", PLAYER);
      for (const table of ["team_players", "squad_leavers"]) {
        for (const row of w.all(table).filter((r) => r.team_id === "t1")) await w.raw.delete(table, row.id);
      }
      await w.ds.delete("teams", "t1");
      expect(await say()).toEqual(["t2"]);
      expect(await maySpeak("cap2", true)).toBe(true);
      expect(await maySpeak("scorer", false)).toBe(REFUSED);
      await expect(makePlayerLink(w.as("cap2"), "t2", PLAYER)).resolves.toMatchObject({ player: { id: PLAYER } });
      // One that comes later has no say with it.
      await w.team("t4", "Night Side", "cap1");
      await addTeamPlayer(w.ds, "cap1", "t4", PLAYER);
      expect(entry("t4")).toMatchObject({ guest: true });
      expect(await say()).toEqual(["t2"]);
    });
  });

  describe("has it written on them whose they are", () => {
    const home = async (player = PLAYER) => (await w.ds.getById("users", player))?.home_ids;
    const others = (uid: string, player = PLAYER) =>
      callRpc("players_of_others", { p_user_ids: [player] }, { ds: w.ds, db: null, uid, user: null });

    it("from the day they are made, before any squad has them", async () => {
      const insert = vi.spyOn(w.ds, "insert");
      const { user_id } = await createTeamPlayer(w.ds, "cap2", "t2", "Imran Qureshi");
      const { added } = await createTeamPlayers(w.ds, "cap2", "t2", ["Sohan Lal"], "request-0001", async () => null);
      const profiles = insert.mock.calls.filter(([table]) => table === "users").flatMap(([, rows]) => rows);
      expect(profiles.map((p) => [p.id, p.home_ids])).toEqual([[user_id, ["t2"]], [added[0]!.user_id, ["t2"]]]);
    });

    it("and before anybody else has them, if they are from before that", async () => {
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      await w.inSquad("tx", PLAYER);
      expect(await home()).toBeUndefined();
      await pick();
      // Who has them still says who they are, and who let them go may have them back.
      expect(await home()).toEqual(["tx", "t1"]);
      expect(await say()).toEqual(["tx"]);
      await addTeamPlayer(w.ds, "cap1", "t1", PLAYER);
      expect(entry("t1")).not.toHaveProperty("guest");
      expect((await say()).sort()).toEqual(["t1", "tx"]);
    });

    it("once, also when two take them along at the same moment", async () => {
      const seen = (await w.ds.getById("users", PLAYER))!;
      await pick();
      // This one had looked before that, and sees the squad of the other now.
      const guests = await settleWhose(w.ds, await whoseAre(w.ds, [seen]), "t3");
      expect([...guests]).toEqual([PLAYER]);
      expect(await home()).toEqual(["t1"]);
      expect(await say()).toEqual(["t1"]);
    });

    it("also when the first team lets them go at that very moment", async () => {
      const query = w.ds.query.bind(w.ds);
      let there = true;
      const looks = vi.spyOn(w.ds, "query").mockImplementation(async (table, ...rest) => {
        if (table === "team_players" && there && rest[0].length === 1 && rest[0][0]!.field === "user_id") {
          there = false;
          await w.ds.delete("team_players", `t1-${PLAYER}`);
        }
        return query(table, ...rest);
      });
      await pick();
      looks.mockRestore();
      expect(await home()).toEqual(["t1"]);
    });

    it("as one team of each who made one, however many sides they had them in", async () => {
      for (const n of [3, 4, 5]) {
        await w.team(`t${n}`, `Day Side ${n}`, n === 4 ? "scorer" : "cap1");
        await w.inSquad(`t${n}`, PLAYER);
      }
      const reads = vi.spyOn(w.ds, "getByIds");
      await pick();
      expect(await home()).toEqual(["t1", "t4"]);
      const teams = reads.mock.calls.filter(([table]) => table === "teams").flatMap(([, ids]) => ids);
      expect(teams).toHaveLength(new Set(teams).size);
      // Off one of those sides and still in another: they say as before who it is.
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      expect((await say()).sort()).toEqual(["t1", "t4"]);
      await w.ds.delete("team_players", `t3-${PLAYER}`);
      await w.ds.delete("team_players", `t5-${PLAYER}`);
      expect(await say()).toEqual(["t4"]);
    });

    it("with each captain of two sides that one person made, who had them until then", async () => {
      await w.person("org", "Meera Joshi");
      await w.ds.update("teams", "t1", { created_by: "org", captain_id: "cap1" });
      await w.ds.update("teams", "t2", { created_by: "org", captain_id: "cap2" });
      await w.inSquad("t2", PLAYER);
      await w.team("t9", "Ravi's Own", "cap1");
      await addTeamPlayer(w.ds, "cap1", "t9", PLAYER);
      expect(await home()).toEqual(["t1", "t2"]);
      for (const captain of ["cap1", "cap2"]) {
        expect(await maySpeak(captain, false)).toBe(true);
        expect(await maySpeak(captain, true)).toBe(REFUSED);
      }
      expect(await maySpeak("org", true)).toBe(true);
    });

    it("no longer once they have an account and say so themselves", async () => {
      await pick();
      await w.ds.insert("users_private", [{ id: PLAYER, email: "edvin@example.com" }]);
      await ensureOwnProfile(w.ds, { id: "new", email: "edvin@example.com", phone: null, user_metadata: {} });
      expect(await w.ds.getById("users", "new")).not.toHaveProperty("home_ids");
    });

    it("and is no more anybody's for being in another team of theirs, who have the say there too", async () => {
      await w.team("t3", "Sunday Side", "cap1", { captain_id: "cap2" });
      await addTeamPlayer(w.ds, "cap1", "t3", PLAYER);
      expect(await say()).toEqual(["t1"]);
      expect(await others("cap1")).toEqual({});
      expect(await others("cap2")).toEqual({ [PLAYER]: { id: "t1", name: "Lakeside Juniors" } });
    });

    it("nor for a scorer whom its captain invited", async () => {
      // Of another team of the captain's, which this scorer leads.
      await w.team("t3", "Sunday Side", "cap1", { captain_id: "cap2" });
      await w.match("m1", [], { side: "t3", live: true });
      await w.ds.update("matches", "m1", { created_by: "cap1", match_admins: ["cap1", "cap2"] });
      await addTeamPlayer(w.ds, "cap2", "t3", PLAYER, "m1");
      await pick();
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      expect(await say()).toEqual(["t1"]);
      expect(await maySpeak("cap2", false)).toBe(REFUSED);
    });

    it("nor by a match alone, in a side whose squad never had them", async () => {
      // Let go before that was noted: only what they played says whose they are.
      await w.match("m1", [PLAYER]);
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      await w.raw.delete("squad_leavers", `t1_${PLAYER}`);
      await w.match("m2", [PLAYER], { side: "t2" });
      await w.raw.update("matches", "m2", { created_at: "2026-12-30T09:00:00.000Z" });
      expect(await say()).toEqual(["t1"]);
    });

    it("nor by somebody put into the first team's squad for a match, and then made one with them", async () => {
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      await w.match("m1", [], { side: "t1", live: true });
      await w.ds.update("matches", "m1", { created_by: "cap2", team2_id: "t2" });
      const { user_id: made } = await createTeamPlayer(w.ds, "cap2", "t2", "Edvin N");
      await addTeamPlayer(w.ds, "cap2", "t1", made, "m1");
      await mergePlayer(w.as("cap2"), { teamId: "t2", from: made, to: PLAYER });
      expect(await say()).toEqual(["t1"]);
      // And taken off that squad again, by whoever put them there.
      await removeLeftoverPlayer(w.ds, "cap2", { matchId: "m1", teamId: "t1", userId: PLAYER });
      expect(entry("t1")).toBeUndefined();
      expect(await say()).toEqual(["t1"]);
      expect(await maySpeak("cap2", false)).toBe(REFUSED);
    });

    it("when nobody has them: the first team that takes them", async () => {
      await w.added("orphan", "Imran Qureshi");
      await addTeamPlayer(w.ds, "cap2", "t2", "orphan");
      expect(entry("t2", "orphan")).not.toHaveProperty("guest");
      expect(await home("orphan")).toEqual(["t2"]);
    });

    it("and is that of the next team of whoever deletes the first", async () => {
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      const { user_id } = await createTeamPlayer(w.ds, "cap1", "t1", "Imran Qureshi");
      await addTeamPlayer(w.ds, "cap2", "t2", user_id);
      await w.team("t3", "Next Season", "cap1");
      await addTeamPlayer(w.ds, "cap1", "t3", user_id);
      expect(await deleteTeam({ ...w.as("cap1"), deletePhotos: async () => undefined }, "t1")).toEqual({ stays: null, gone: [] });
      expect(await home(user_id)).toEqual(["t3"]);
    });
  });

  it("goes to the next team of whoever deletes the first, also when that stops half way and is sent again", async () => {
    await pick();
    await w.team("t3", "Next Season", "cap1");
    await addTeamPlayer(w.ds, "cap1", "t3", PLAYER);
    const ctx = { ...w.as("cap1"), deletePhotos: async () => undefined };
    // Whatever it asks for after the team is gone gets no answer.
    const query = w.ds.query.bind(w.ds);
    const stop = vi.spyOn(w.ds, "query").mockImplementation(async (...args) => {
      if (!(await w.raw.getById("teams", "t1"))) throw new Error("UNAVAILABLE");
      return query(...args);
    });
    await deleteTeam(ctx, "t1").catch(() => undefined);
    stop.mockRestore();
    await deleteTeam(ctx, "t1");
    expect(await w.ds.getById("teams", "t1")).toBeNull();
    expect(await say()).toEqual(["t3"]);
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
      expect(await w.ds.getById("users", ME)).not.toHaveProperty("home_ids");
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

    it("nor when it stopped half way, and they were made its captain once more", async () => {
      await pick();
      await w.ds.update("teams", "t2", { captain_id: PLAYER });
      await claimPlayer(w.as(ME), PLAYER);
      const update = w.ds.update.bind(w.ds);
      const stop = vi.spyOn(w.ds, "update").mockImplementation(async (table, ...rest) => {
        if (table === "team_players") throw new Error("UNAVAILABLE");
        return update(table, ...rest);
      });
      await expect(answerClaim(w.as("cap1"), MINE, true)).rejects.toThrow("UNAVAILABLE");
      stop.mockRestore();
      await w.ds.update("teams", "t2", { captain_id: PLAYER });
      expect((await answerClaim(w.as("cap1"), MINE, true)).claim).toMatchObject({ state: "done" });
      expect(await w.ds.getById("teams", "t2")).toMatchObject({ captain_id: null });
    });

    it("but goes on to lead a team of those who said who they are", async () => {
      await w.team("t3", "Sunday Side", "cap1", { captain_id: PLAYER });
      await addTeamPlayer(w.ds, "cap1", "t3", PLAYER);
      await claimPlayer(w.as(ME), PLAYER);
      await answerClaim(w.as("cap1"), MINE, true);
      expect(await w.ds.getById("teams", "t3")).toMatchObject({ captain_id: ME });
    });

    it("nor by the first team naming that captain its own, who was not asked", async () => {
      await pick();
      await w.ds.update("teams", "t2", { captain_id: PLAYER });
      await addTeamPlayer(w.ds, "cap1", "t1", "cap2");
      await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
      await claimPlayer(w.as(ME), PLAYER);
      await answerClaim(w.as("cap1"), MINE, true);
      expect(await w.ds.getById("teams", "t2")).toMatchObject({ captain_id: null });
    });

    it("nor by the yes of somebody else for whom the same person made a team", async () => {
      await w.person("org", "Meera Joshi");
      await w.ds.update("teams", "t1", { created_by: "org", captain_id: "cap1" });
      await pick();
      await w.ds.update("teams", "t2", { created_by: "org", vice_captain_id: "cap2", captain_id: PLAYER });
      await claimPlayer(w.as(ME), PLAYER);
      await answerClaim(w.as("cap1"), MINE, true);
      expect(await w.ds.getById("teams", "t2")).toMatchObject({ captain_id: null });
    });

    it("but goes on leading another side of the same club, whoever made that", async () => {
      await w.person("org", "Meera Joshi");
      await w.ds.update("teams", "t1", { club_id: "club" });
      await w.team("t3", "Lakeside Seniors", "org", { club_id: "club", captain_id: PLAYER });
      await w.ds.update("users", PLAYER, { home_ids: ["t1"] });
      await claimPlayer(w.as(ME), PLAYER);
      await answerClaim(w.as("cap1"), MINE, true);
      expect(await w.ds.getById("teams", "t3")).toMatchObject({ captain_id: ME });
    });

    it.each([
      ["one of whoever invited them by email", null, "signed-in"],
      ["not one when somebody else can have done that", "cap2", null],
    ])("and %s", async (_, captain_id, leads) => {
      await w.ds.update("teams", "t1", { captain_id, vice_captain_id: PLAYER });
      await w.team("t3", "Sunday Side", "cap1", { captain_id: PLAYER });
      await w.ds.update("users", PLAYER, { home_ids: ["t1"] });
      await remapUserId(w.ds, PLAYER, "signed-in");
      expect(await w.ds.getById("teams", "t1")).toMatchObject({ vice_captain_id: "signed-in" });
      expect(await w.ds.getById("teams", "t3")).toMatchObject({ captain_id: leads });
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

    it("also by one who has a say over both", async () => {
      await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
      await mergePlayer(w.as("cap2"), { teamId: "t2", from: "twin", to: PLAYER });
      expect(await say()).toEqual(["t1"]);
      expect(await maySpeak("cap2", true)).toBe(true);
    });

    const put = () => mergePlayer(w.as("cap2"), { teamId: "t2", from: "twin", to: PLAYER });

    it.each([
      ["", true],
      [", before that was noted", false],
    ])("also when the first team had let them go%s, from the first match on", async (_, noted) => {
      await w.match("m1", [PLAYER]);
      // More than move at once: this is how it stands when somebody closes the page half way.
      for (let i = 10; i < 20; i += 1) await w.match(`m${i}`, ["twin"], { side: "t2" });
      await w.ds.delete("team_players", `t1-${PLAYER}`);
      if (!noted) await w.raw.delete("squad_leavers", `t1_${PLAYER}`);
      expect(await put()).toMatchObject({ done: false });
      expect(await say()).toEqual(["t1"]);
      expect(await put()).toMatchObject({ done: true });
      expect(w.matchesOf(PLAYER)).toHaveLength(12);
      expect(entry("t2")).toMatchObject({ guest: true });
      expect(await say()).toEqual(["t1"]);
      expect(await maySpeak("cap2", false)).toBe(REFUSED);
    });

    it("and what has begun is finished, whoever has a say by then", async () => {
      for (let i = 10; i < 20; i += 1) await w.match(`m${i}`, ["twin"], { side: "t2" });
      expect(await put()).toMatchObject({ done: false });
      await w.team("t3", "Evening Side", "scorer");
      await w.inSquad("t3", "twin");
      await setBlock(w.ds, "cap1", "cap2", true);
      expect(await put()).toMatchObject({ done: true });
      expect(w.matchesOf("twin")).toEqual([]);
      for (const team of ["t2", "t3"]) expect(entry(team)).toMatchObject({ guest: true });
    });

    it("and what was on its way into the second goes on to the first as a guest too", async () => {
      await w.added("third", "Edvin N");
      await w.team("t3", "Evening Side", "cap2");
      await w.team("t4", "Night Side", "cap2");
      for (const team of ["t3", "t4"]) await w.inSquad(team, "third");
      await w.inSquad("t3", "twin");
      // More than move at once, and the page is closed half way.
      for (let i = 0; i < 12; i += 1) await w.match(`far-${i}`, ["third"], { side: "t3" });
      const join = (from: string, to: string) =>
        mergePlayer(w.as("cap2"), { teamId: "t3", from, to });
      expect(await join("third", "twin")).toMatchObject({ done: false });
      expect(await join("twin", PLAYER)).toMatchObject({ done: false });
      expect(await join("twin", PLAYER)).toMatchObject({ done: true });
      expect(await join("third", PLAYER)).toMatchObject({ done: true });
      expect(w.matchesOf(PLAYER)).toHaveLength(13);
      for (const team of ["t2", "t3", "t4"]) expect(entry(team)).toMatchObject({ guest: true });
      expect(await say()).toEqual(["t1"]);
    });

    it("but not by somebody whom those who lead the first team have blocked", async () => {
      await setBlock(w.ds, "cap1", "cap2", true);
      await expect(put()).rejects.toThrow("This player cannot be added.");
      expect(w.matchesOf("twin")).toEqual(["m2"]);
    });

    it("and is a guest again when the request that made the second one is sent again", async () => {
      const add = () => createTeamPlayer(w.ds, "cap2", "t2", "Edvin Three", null, null, "request-0001");
      const paste = () => createTeamPlayers(w.ds, "cap2", "t2", ["Edvin Four"], "request-0002", async () => null);
      for (const made of [(await add()).user_id, (await paste()).added[0]!.user_id]) {
        await mergePlayer(w.as("cap2"), { teamId: "t2", from: made, to: PLAYER });
      }
      for (const again of [add, paste]) {
        await w.ds.delete("team_players", String(entry("t2")!.id));
        await again();
        expect(entry("t2")).toMatchObject({ guest: true });
        // Nor does it make one of a guest who is still there.
        await again();
        expect(w.all("team_players").filter((r) => r.team_id === "t2" && r.user_id === PLAYER)).toEqual([
          expect.objectContaining({ guest: true }),
        ]);
      }
      expect(await say()).toEqual(["t1"]);
    });
  });

  describe("was made for an auction", () => {
    const pool = (id: string, more: object = {}) =>
      w.ds.insert("auction_pool", [
        { id, players: [{ id: "typed", name: "Imran Qureshi", ...more }], player_ids: ["typed"], version: 1 },
      ]);
    const whose = async () => (await teamsWithSay(w.ds, "typed")).map((t) => t.id);

    beforeEach(async () => {
      await w.person("org", "Meera Joshi");
      await w.added("typed", "Imran Qureshi");
      await w.ds.insert("tournaments", [
        { id: "cup", name: "Summer Cup", created_by: "org", club_id: null },
        { id: "other", name: "Winter Cup", created_by: "cap2", club_id: null },
      ]);
      await pool("cup", { added_new: true });
      // Somebody else's auction can list them too.
      await pool("other");
      await w.ds.insert("auctions", ["cup", "other"].map((id) => ({ id, status: "live", teams: [{ id: "t1", name: "Lakeside Juniors" }, { id: "t3", name: "Evening Side" }] })));
      await w.team("t3", "Evening Side", "scorer");
    });

    it("and is its organisers', not of whoever picks them first", async () => {
      expect(await whose()).toEqual(["cup"]);
      await addTeamPlayer(w.ds, "cap2", "t2", "typed");
      expect(entry("t2", "typed")).toMatchObject({ guest: true });
      await w.match("m2", ["typed"], { side: "t2" });
      expect(await whose()).toEqual(["cup"]);
      expect(await callRpc("players_of_others", { p_user_ids: ["typed"] }, { ds: w.ds, db: null, uid: "cap2", user: null })).toEqual({
        typed: { id: "cup", name: "Summer Cup", cup: true },
      });

      const { claim } = await claimPlayer(w.as(ME), "typed");
      const cup = { id: "cup", name: "Summer Cup", cup: true };
      expect(claim).toMatchObject({ state: "asked", waitingFor: [{ team: cup, people: ["Meera Joshi"] }] });
      expect(await claimsToAnswer(w.as("cap2"), null)).toEqual([]);
      expect(await claimsToAnswer(w.as("org"), null)).toMatchObject([{ id: claim.id, teams: [cup] }]);
      await expect(answerClaim(w.as("cap2"), claim.id, true)).rejects.toThrow("not_authorized");
      expect((await answerClaim(w.as("org"), claim.id, true)).claim).toMatchObject({ state: "done" });
      expect(w.matchesOf(ME)).toEqual(["m2"]);
    });

    it("until a team has bought them there", async () => {
      await w.ds.insert("auction_results", [{ id: "cup", sales: [{ player_id: "typed", team_id: "t1" }] }]);
      expect(await whose()).toEqual(["t1"]);
      await addTeamPlayer(w.ds, "cap2", "t2", "typed");
      await addTeamPlayer(w.ds, "cap1", "t1", "typed");
      expect(entry("t2", "typed")).toMatchObject({ guest: true });
      expect(entry("t1", "typed")).not.toHaveProperty("guest");
    });

    it("or it is over, and they are left over: then the first of its teams' that takes them", async () => {
      await w.ds.update("auctions", "cup", { status: "finished" });
      expect(await whose()).toEqual(["cup"]);
      await addTeamPlayer(w.ds, "scorer", "t3", "typed");
      expect(await whose()).toEqual(["t3"]);
      await addTeamPlayer(w.ds, "cap1", "t1", "typed");
      expect(entry("t1", "typed")).toMatchObject({ guest: true });
      expect(await whose()).toEqual(["t3"]);
    });

    it("or any other's, when nobody had them until then", async () => {
      await w.ds.update("auctions", "cup", { status: "finished" });
      await addTeamPlayer(w.ds, "cap2", "t2", "typed");
      expect(entry("t2", "typed")).not.toHaveProperty("guest");
      expect(await whose()).toEqual(["t2"]);
      await addTeamPlayer(w.ds, "cap1", "t1", "typed");
      expect(entry("t1", "typed")).toMatchObject({ guest: true });
    });

    it("and never one's that had taken them along while it went on", async () => {
      await addTeamPlayer(w.ds, "cap2", "t2", "typed");
      await w.ds.update("auctions", "cup", { status: "finished" });
      expect(await whose()).toEqual(["cup"]);
      await addTeamPlayer(w.ds, "cap1", "t1", "typed");
      expect(entry("t1", "typed")).not.toHaveProperty("guest");
      await w.ds.delete("team_players", String(entry("t1", "typed")!.id));
      expect(await whose()).toEqual(["t1"]);
    });

    it.each([[["cup"]], [undefined]])("and once that is over, that first team's for good (written: %s)", async (home_ids) => {
      if (home_ids) await w.ds.update("users", "typed", { home_ids });
      await w.ds.update("auctions", "cup", { status: "finished" });
      await addTeamPlayer(w.ds, "cap1", "t1", "typed");
      expect(await w.ds.getById("users", "typed")).toMatchObject({ home_ids: ["t1"] });
      await addTeamPlayer(w.ds, "cap2", "t2", "typed");
      await w.ds.delete("team_players", String(entry("t1", "typed")!.id));
      expect(await whose()).toEqual(["t1"]);
      // Put back after a mistake, they are its own.
      await addTeamPlayer(w.ds, "cap1", "t1", "typed");
      expect(entry("t1", "typed")).not.toHaveProperty("guest");
    });

    it("also if that team had taken them while it went on, and let them go since", async () => {
      await w.ds.update("users", "typed", { home_ids: ["cup"] });
      await addTeamPlayer(w.ds, "cap1", "t1", "typed");
      await w.ds.update("auctions", "cup", { status: "finished" });
      await w.ds.delete("team_players", String(entry("t1", "typed")!.id));
      await addTeamPlayer(w.ds, "cap2", "t2", "typed");
      expect(entry("t2", "typed")).toMatchObject({ guest: true });
      expect(await whose()).toEqual(["t1"]);
    });

    it.each([[["cup"]], [undefined]])("and the buyer's for good, once its captain made a player of theirs one with them (written: %s)", async (home_ids) => {
      if (home_ids) await w.ds.update("users", "typed", { home_ids });
      const sold = (team_id: string) => ({ sales: [{ player_id: "typed", team_id }] });
      await w.ds.insert("auction_results", [{ id: "cup", ...sold("t1") }]);
      await addTeamPlayer(w.ds, "cap2", "t2", "typed");
      await w.match("m1", [PLAYER]);
      await mergePlayer(w.as("cap1"), { teamId: "t1", from: PLAYER, to: "typed" });
      await w.ds.update("auction_results", "cup", sold("t2"));
      expect(w.matchesOf("typed")).toEqual(["m1"]);
      expect(await whose()).toEqual(["t1"]);
      await expect(makePlayerLink(w.as("cap2"), "t2", "typed")).rejects.toThrow("from_another_team");
    });

    it("but goes along with a trade whatever somebody else puts together with them", async () => {
      await w.ds.update("users", "typed", { home_ids: ["cup"] });
      const sold = (team_id: string) => ({ sales: [{ player_id: "typed", team_id }] });
      await w.ds.insert("auction_results", [{ id: "cup", ...sold("t1") }]);
      await w.added("own", "Imran Q");
      await w.inSquad("t2", "own");
      await mergePlayer(w.as("cap2"), { teamId: "t2", from: "own", to: "typed" });
      await w.ds.update("auction_results", "cup", sold("t3"));
      expect(await whose()).toEqual(["t3"]);
    });

    it("or has had them as its own", async () => {
      await w.inSquad("t1", "typed");
      expect(await whose()).toEqual(["t1"]);
      await w.ds.delete("team_players", "t1-typed");
      expect(await whose()).toEqual(["t1"]);
    });
  });

  it("asks about a club once, however many of its squads have them", async () => {
    await w.ds.insert("clubs", [{ id: "club", name: "Lakeside", owner_id: "cap1" }]);
    for (const n of [5, 6, 7, 8]) {
      await w.team(`t${n}`, `Day Side ${n}`, "cap1", { club_id: "club" });
      await w.inSquad(`t${n}`, PLAYER);
    }
    const query = vi.spyOn(w.ds, "query");
    expect(await maySpeak("cap2", false)).toBe(REFUSED);
    expect(query.mock.calls.filter(([table]) => table === "club_memberships")).toHaveLength(1);
  });

  it("taken off a squad after a mistake, does not lead it any more", async () => {
    await pick();
    await w.ds.update("teams", "t2", { captain_id: PLAYER });
    await w.match("m1", ["cap2"], { side: "t2" });
    await w.ds.update("matches", "m1", { created_by: "cap2" });
    await removeLeftoverPlayer(w.ds, "cap2", { matchId: "m1", teamId: "t2", userId: PLAYER });
    expect(entry("t2")).toBeUndefined();
    expect(await w.ds.getById("teams", "t2")).toMatchObject({ captain_id: null });
  });

  it("replaced in a match, is not that side's to put together with somebody", async () => {
    const left = (match: string) =>
      callRpc("player_leftover", { p_user_id: PLAYER, p_match_id: match }, { ds: w.ds, db: null, uid: "cap2", user: null });
    await pick();
    await w.match("now", ["cap2"], { side: "t2" });
    // With no other match they can simply leave the squad.
    expect(await left("now")).toEqual({ placeholder: true, otherMatches: 0, stays: false });
    await w.match("m1", [PLAYER]);
    expect(await left("now")).toEqual({ placeholder: true, otherMatches: 1, stays: true });
    expect(await left("m1")).toEqual({ placeholder: true, otherMatches: 1, stays: false });
  });

  it("in both squads of a match, is offered to be taken off only by who may take them off both", async () => {
    const stays = async (uid: string) =>
      ((await callRpc("player_leftover", { p_user_id: PLAYER, p_match_id: "m1" }, { ds: w.ds, db: null, uid, user: null })) as { stays: boolean }).stays;
    await pick();
    await w.match("m1", [], { live: true });
    await w.ds.update("matches", "m1", { created_by: "cap2", team2_id: "t2" });
    expect(await stays("cap2")).toBe(true);
    await w.ds.update("teams", "t1", { vice_captain_id: "cap2" });
    expect(await stays("cap2")).toBe(false);
  });

  it("typed for the wrong side of a match, goes along to the right one", async () => {
    await w.match("m1", [], { live: true });
    await w.ds.update("matches", "m1", { created_by: "cap1" });
    const { user_id } = await createTeamPlayer(w.ds, "cap1", "tx", "Imran Qureshi", null, "m1");
    await addTeamPlayer(w.ds, "cap1", "t1", user_id, "m1");
    await expect(removeLeftoverPlayer(w.ds, "cap1", { matchId: "m1", teamId: "tx", userId: user_id })).resolves.toEqual({ profile_removed: false });
    expect(w.squadsOf(user_id)).toEqual(["t1"]);
    expect((await teamsWithSay(w.ds, user_id)).map((team) => team.id)).toEqual(["t1"]);
    await expect(makePlayerLink(w.as("cap1"), "t1", user_id)).resolves.toMatchObject({ player: { id: user_id } });
  });

  it("typed by a scorer, goes along to no team but the other side's, and to none while they are playing", async () => {
    const { user_id } = await (async () => {
      await w.match("m1", [], { live: true });
      await w.ds.update("matches", "m1", { created_by: "cap1", match_admins: ["cap2"] });
      return createTeamPlayer(w.ds, "cap2", "t1", "Imran Qureshi", null, "m1");
    })();
    const away = () => removeLeftoverPlayer(w.ds, "cap2", { matchId: "m1", teamId: "t1", userId: user_id });
    const says = async () => (await teamsWithSay(w.ds, user_id)).map((team) => team.id);
    await addTeamPlayer(w.ds, "cap2", "t2", user_id);
    await expect(away()).resolves.toEqual({ profile_removed: false });
    expect(await says()).toEqual(["t1"]);
    // The first team plays them somewhere else now, and the other side is the scorer's.
    await addTeamPlayer(w.ds, "cap2", "t1", user_id, "m1");
    await w.ds.update("matches", "m1", { team2_id: "t2" });
    await w.match("m2", [user_id], { live: true });
    await w.ds.update("live_state", "m2", { refs: { names: { [user_id]: "Imran Qureshi" } } });
    await expect(away()).resolves.toEqual({ profile_removed: false });
    expect(await says()).toEqual(["t1"]);
  });

  it("let go by the first team, is not gone by a scorer who puts them back in it, nor theirs", async () => {
    await w.match("m1", [], { live: true });
    await w.ds.update("matches", "m1", { created_by: "cap2", team2_id: "t2" });
    // Typed long after that match was made.
    const { user_id } = await createTeamPlayer(w.ds, "cap1", "t1", "Imran Qureshi");
    await w.raw.update("users", user_id, { created_at: "2026-12-20T09:00:00.000Z" });
    await w.ds.delete("team_players", String(entry("t1", user_id)!.id));
    for (const also of [false, true]) {
      if (also) await addTeamPlayer(w.ds, "cap2", "t2", user_id);
      await addTeamPlayer(w.ds, "cap2", "t1", user_id, "m1");
      await expect(removeLeftoverPlayer(w.ds, "cap2", { matchId: "m1", teamId: "t1", userId: user_id })).resolves.toEqual({ profile_removed: false });
      expect((await teamsWithSay(w.ds, user_id)).map((team) => team.id)).toEqual(["t1"]);
    }
  });

  it("is not gone for good by whoever only took them along", async () => {
    await pick();
    await w.ds.delete("team_players", `t1-${PLAYER}`);
    await w.match("m1", [], { side: "t2", live: true });
    await w.ds.update("matches", "m1", { created_by: "cap2" });
    await expect(removeLeftoverPlayer(w.ds, "cap2", { matchId: "m1", teamId: "t2", userId: PLAYER })).resolves.toEqual({ profile_removed: false });
    await pick();
    await w.ds.delete("matches", "m1");
    expect(await deleteTeam({ ...w.as("cap2"), deletePhotos: async () => undefined }, "t2")).toEqual({ stays: null, gone: [] });
    expect(await w.ds.getById("users", PLAYER)).not.toBeNull();
    expect(await say()).toEqual(["t1"]);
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

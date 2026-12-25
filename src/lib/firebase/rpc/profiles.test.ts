import { describe, expect, it, vi } from "vitest";
import type { AppUser } from "../auth-types";
import { MemoryDataSource, type DataSource } from "../datasource";
import { derivedFieldsDataSource } from "../derived-fields";
import type { TeamsRow } from "../types";
import { similarNamePlayer } from "~/lib/player-search";
import { squadPlayerIdOf } from "~/lib/squad-player-id";
import { serializableFirestore } from "~/test/serializable-firestore";
import {
  ADD_PLAYERS_MAX,
  addTeamPlayer,
  addTeamPlayers,
  createTeamPlayer,
  createTeamPlayers,
  ensureOwnProfile,
  generateUniqueUsername,
  updateOwnUsername,
  USERNAMES_COLLECTION,
} from "./profiles";

function googleUser(id: string, email: string | null, name = "Ann"): AppUser {
  return {
    id,
    email,
    phone: null,
    user_metadata: { full_name: name },
    provider: "google.com",
  };
}

describe("ensureOwnProfile and users_private", () => {
  it("creates a public profile without contact details", async () => {
    const ds = new MemoryDataSource();
    const res = await ensureOwnProfile(ds, googleUser("u1", "Ann@Gmail.com"));
    expect(res.action).toBe("created");
    const profile = await ds.getById("users", "u1");
    expect(profile).toMatchObject({ full_name: "Ann", username: "ann" });
    expect(profile).not.toHaveProperty("email");
    expect(profile).not.toHaveProperty("phone");
    expect(await ds.getById("users_private", "u1")).toMatchObject({
      email: "ann@gmail.com",
      phone: null,
    });
  });

  it("does not write when nothing changed", async () => {
    const ds = new MemoryDataSource();
    await ensureOwnProfile(ds, googleUser("u1", "ann@gmail.com"));
    const profileBefore = await ds.getById("users", "u1");
    const privateBefore = await ds.getById("users_private", "u1");
    await new Promise((r) => setTimeout(r, 2));
    const res = await ensureOwnProfile(ds, googleUser("u1", "ann@gmail.com"));
    expect(res.action).toBe("updated");
    expect(await ds.getById("users", "u1")).toEqual(profileBefore);
    expect(await ds.getById("users_private", "u1")).toEqual(privateBefore);
  });

  it("fills users_private for a profile that predates it", async () => {
    const ds = new MemoryDataSource({
      users: [{ id: "u1", full_name: "Ann", username: "ann" }],
    });
    await ensureOwnProfile(ds, googleUser("u1", "ann@gmail.com"));
    expect(await ds.getById("users_private", "u1")).toMatchObject({
      email: "ann@gmail.com",
    });
  });

  it("re-maps a seeded profile found by its private email", async () => {
    const ds = new MemoryDataSource({
      users: [{ id: "seed-1", full_name: "John Smith", username: "john" }],
      users_private: [
        { id: "seed-1", email: "john@email.com", phone: "+1234" },
      ],
      team_players: [{ id: "tp1", team_id: "t1", user_id: "seed-1" }],
    });
    const res = await ensureOwnProfile(
      ds,
      googleUser("auth-1", "John@email.com", "John"),
    );
    expect(res).toMatchObject({ action: "remapped", username: "john" });
    expect(await ds.getById("users", "seed-1")).toBeNull();
    expect(await ds.getById("users_private", "seed-1")).toBeNull();
    expect(await ds.getById("users", "auth-1")).toMatchObject({
      full_name: "John Smith",
    });
    expect(await ds.getById("users_private", "auth-1")).toMatchObject({
      email: "john@email.com",
      phone: "+1234",
    });
    expect(await ds.getById("team_players", "tp1")).toMatchObject({
      user_id: "auth-1",
    });
  });

  it("gives an account without email a placeholder private email", async () => {
    const ds = new MemoryDataSource();
    await ensureOwnProfile(ds, googleUser("abcdef1234", null));
    expect(await ds.getById("users_private", "abcdef1234")).toMatchObject({
      email: "player-abcdef12@players.local",
    });
  });
});

describe("createTeamPlayer", () => {
  it("stores the placeholder email privately", async () => {
    const ds = new MemoryDataSource({
      teams: [{ id: "t1", created_by: "owner", club_id: null }],
    });
    const res = await createTeamPlayer(ds, "owner", "t1", "Sam Lee", 7);
    const profile = await ds.getById("users", res.user_id);
    expect(profile).toMatchObject({ full_name: "Sam Lee" });
    expect(profile).not.toHaveProperty("email");
    const priv = await ds.getById("users_private", res.user_id);
    expect(String(priv?.email)).toMatch(
      /^player\.samlee\.[0-9a-f]{8}@players\.local$/,
    );
  });

  it("makes one player for a request sent twice, under the id the phone worked out", async () => {
    const ds = new MemoryDataSource({
      teams: [{ id: "t1", created_by: "owner", club_id: null }],
    });
    const request = "1766000000000_ab12cd3";
    const expected = await squadPlayerIdOf("t1", request);

    const first = await createTeamPlayer(ds, "owner", "t1", "Sam Lee", null, null, request);
    // The reply was lost; the phone sends it again.
    const again = await createTeamPlayer(ds, "owner", "t1", "Sam Lee", null, null, request);

    expect(first.user_id).toBe(expected);
    expect(again.user_id).toBe(expected);
    expect(await ds.query("users", [])).toHaveLength(1);
    expect(
      await ds.query("team_players", [{ field: "team_id", op: "==", value: "t1" }]),
    ).toHaveLength(1);
  });

  it("writes one squad entry when the same request is served twice at once", async () => {
    const ds = new MemoryDataSource({
      teams: [{ id: "t1", created_by: "owner", club_id: null }],
    });
    const request = "1766000000000_cc33cc3";
    // The phone gave up waiting and asked again while the first was running.
    const [a, b] = await Promise.all([
      createTeamPlayer(ds, "owner", "t1", "Sam Lee", null, null, request),
      createTeamPlayer(ds, "owner", "t1", "Sam Lee", null, null, request),
    ]);
    expect(a.user_id).toBe(b.user_id);
    expect(
      await ds.query("team_players", [{ field: "team_id", op: "==", value: "t1" }]),
    ).toHaveLength(1);
    expect(await ds.query("users", [])).toHaveLength(1);
  });

  it("puts a player whose profile was made but not their squad entry in the squad", async () => {
    const ds = new MemoryDataSource({
      teams: [{ id: "t1", created_by: "owner", club_id: null }],
    });
    const request = "1766000000000_zz99zz9";
    const id = await squadPlayerIdOf("t1", request);
    // The first try got as far as the profile.
    await ds.insert("users", [{ id, full_name: "Sam Lee", username: "samlee", is_placeholder: true }]);

    const res = await createTeamPlayer(ds, "owner", "t1", "Sam Lee", null, null, request);

    expect(res.user_id).toBe(id);
    expect(
      await ds.query("team_players", [{ field: "user_id", op: "==", value: id }]),
    ).toHaveLength(1);
  });

  it("keeps a phone number out of the name, which stands on public pages", async () => {
    const ds = new MemoryDataSource({
      teams: [{ id: "t1", created_by: "owner", club_id: null }],
    });
    const pasted = " Asha  Rao +91 98765 43210";
    const add = () => createTeamPlayer(ds, "owner", "t1", pasted, 7, null, "1766000000000_ab12cd3");
    const made = await add();
    expect(made).toMatchObject({ full_name: "Asha Rao", username: "asha_rao", jersey_number: 7 });
    expect(ds.all("users")).toEqual([expect.objectContaining({ full_name: "Asha Rao", username: "asha_rao" })]);
    expect(JSON.stringify([ds.all("users"), ds.all("users_private"), ds.all("team_players")])).not.toMatch(/98765|43210/);
    // Asked again, as an older app does without cleaning it: the same player.
    expect(await add()).toEqual(made);
    expect(ds.all("users")).toHaveLength(1);
  });

  it("refuses a name that is nothing but a number, before anything is written", async () => {
    const teams = [{ id: "t1", created_by: "owner", club_id: null }];
    const ds = new MemoryDataSource({ teams });
    for (const nameless of ["98765 43210", "asha@example.com", " "]) {
      await expect(
        createTeamPlayer(ds, "owner", "t1", nameless, null, null, "1766000000000_ab12cd3"),
      ).rejects.toThrow("Enter the player's name");
    }
    for (const table of ["users", "users_private", "usernames", "team_players"] as const) {
      expect(ds.all(table)).toEqual([]);
    }
  });

  it("refuses a request id that is not one, and still asks who may add", async () => {
    const ds = new MemoryDataSource({
      teams: [{ id: "t1", created_by: "owner", club_id: null }],
    });
    await expect(
      createTeamPlayer(ds, "owner", "t1", "Sam Lee", null, null, "x y"),
    ).rejects.toThrow(/request/);
    await expect(
      createTeamPlayer(ds, "stranger", "t1", "Sam Lee", null, null, "1766000000000_ab12cd3"),
    ).rejects.toThrow(/not_authorized/);
    expect(await ds.query("users", [])).toHaveLength(0);
  });

  it("lets a match's invited scorer add players to its teams, also to correct it after it is over", async () => {
    const ds = new MemoryDataSource({
      teams: [
        { id: "t1", created_by: "owner", club_id: null },
        { id: "t2", created_by: "owner", club_id: null },
        { id: "t3", created_by: "owner", club_id: null },
      ],
      matches: [
        {
          id: "m1",
          created_by: "owner",
          match_admins: ["coscorer"],
          team1_id: "t1",
          team2_id: "t2",
          status: "live",
        },
      ],
    });
    // Not without the match, and not to a team outside it.
    await expect(
      createTeamPlayer(ds, "coscorer", "t1", "Ana", null),
    ).rejects.toThrow(/not_authorized/);
    await expect(
      createTeamPlayer(ds, "coscorer", "t3", "Ana", null, "m1"),
    ).rejects.toThrow(/not_authorized/);
    // Someone who does not score the match.
    await expect(
      createTeamPlayer(ds, "stranger", "t1", "Ana", null, "m1"),
    ).rejects.toThrow(/not_authorized/);

    for (const team of ["t1", "t2"]) {
      const res = await createTeamPlayer(ds, "coscorer", team, "Ana", null, "m1");
      const rows = await ds.query("team_players", [
        { field: "user_id", op: "==", value: res.user_id },
      ]);
      expect(rows).toMatchObject([{ team_id: team, added_by: "coscorer" }]);
    }

    // After the match: still, to put the player who really played in the
    // squad (a wrong player replaced); still never a team outside it.
    await ds.update("matches", "m1", { status: "completed" });
    await expect(
      createTeamPlayer(ds, "coscorer", "t1", "Ben", null, "m1"),
    ).resolves.toMatchObject({ full_name: "Ben" });
    await expect(
      createTeamPlayer(ds, "coscorer", "t3", "Ben", null, "m1"),
    ).rejects.toThrow(/not_authorized/);
  });
});

describe("addTeamPlayer", () => {
  it("adds a registered player to a squad once, for the same people who may create one", async () => {
    const ds = new MemoryDataSource({
      teams: [
        { id: "t1", created_by: "owner", club_id: null },
        { id: "t2", created_by: "owner", club_id: null },
      ],
      users: [{ id: "u1", full_name: "Sam Lee" }],
      matches: [
        {
          id: "m1",
          created_by: "owner",
          match_admins: ["coscorer"],
          team1_id: "t1",
          team2_id: "t2",
          status: "live",
        },
      ],
    });
    await expect(addTeamPlayer(ds, "coscorer", "t1", "u1")).rejects.toThrow(
      /not_authorized/,
    );
    await expect(
      addTeamPlayer(ds, "coscorer", "t1", "nobody", "m1"),
    ).rejects.toThrow(/player_not_found/);

    const res = await addTeamPlayer(ds, "coscorer", "t1", "u1", "m1");
    expect(res).toEqual({ user_id: "u1", full_name: "Sam Lee" });
    // Again (a retried request): still one squad row.
    await addTeamPlayer(ds, "coscorer", "t1", "u1", "m1");
    const rows = await ds.query("team_players", [
      { field: "user_id", op: "==", value: "u1" },
    ]);
    expect(rows).toMatchObject([{ team_id: "t1", added_by: "coscorer" }]);
  });
});

describe("addTeamPlayers (a squad filled in one go)", () => {
  const seed = () =>
    new MemoryDataSource({
      teams: [
        { id: "today", created_by: "owner", club_id: null },
        { id: "last-week", created_by: "owner", club_id: null },
        { id: "theirs", created_by: "someone", club_id: null },
      ],
      users: [
        { id: "u1", full_name: "Sam Lee" },
        { id: "u2", full_name: "Ravi Kumar" },
        // Players with no account: one of the owner's own teams, one of
        // somebody else's.
        { id: "p1", full_name: "Amit Kale", is_placeholder: true },
        { id: "p2", full_name: "Their Player", is_placeholder: true },
      ],
      team_players: [
        { id: "tp1", team_id: "last-week", user_id: "p1" },
        { id: "tp2", team_id: "theirs", user_id: "p2" },
        { id: "tp3", team_id: "today", user_id: "u2" },
      ],
    });
  const squadOf = async (ds: MemoryDataSource, team: string) =>
    (await ds.query("team_players", [{ field: "team_id", op: "==", value: team }]))
      .map((r) => String(r.user_id))
      .sort();

  it("adds everyone who may be added, each once, and says who could not be and why", async () => {
    const ds = seed();
    const res = await addTeamPlayers(ds, "owner", "today", [
      "u1",
      "u2", // in the squad already
      "p1",
      "p2", // another team's player
      "gone", // no such profile
      "u1", // asked twice
    ]);
    expect(res.added).toEqual([
      { user_id: "u1", full_name: "Sam Lee" },
      { user_id: "u2", full_name: "Ravi Kumar" },
      { user_id: "p1", full_name: "Amit Kale" },
    ]);
    expect(res.refused).toEqual([
      { user_id: "p2", reason: "not_authorized: placeholder_of_other_team" },
      { user_id: "gone", reason: "player_not_found" },
    ]);
    expect(await squadOf(ds, "today")).toEqual(["p1", "u1", "u2"]);
    const entry = (
      await ds.query("team_players", [{ field: "user_id", op: "==", value: "u1" }])
    )[0];
    expect(entry).toMatchObject({ added_by: "owner", is_playing_xi: true });

    // Sent again (the reply was lost): nobody is in the squad twice.
    await addTeamPlayers(ds, "owner", "today", ["u1", "p1"]);
    expect(await squadOf(ds, "today")).toEqual(["p1", "u1", "u2"]);
  });

  it("is for the people who may add one player, and for a squad's worth at a time", async () => {
    const ds = seed();
    await expect(addTeamPlayers(ds, "stranger", "today", ["u1"])).rejects.toThrow(
      /not_authorized/,
    );
    await expect(addTeamPlayers(ds, null, "today", ["u1"])).rejects.toThrow(
      /Authentication required/,
    );
    await expect(addTeamPlayers(ds, "owner", "nowhere", ["u1"])).rejects.toThrow(
      /team_not_found/,
    );
    const many = Array.from({ length: ADD_PLAYERS_MAX + 1 }, (_, i) => `x${i}`);
    await expect(addTeamPlayers(ds, "owner", "today", many)).rejects.toThrow(
      /too_many_players/,
    );
    expect(await squadOf(ds, "today")).toEqual(["u2"]);
  });
});

describe("createTeamPlayers (a squad from a pasted list of names)", () => {
  const REQUEST = "1766000000000_ab12cd3";
  const seed = () =>
    derivedFieldsDataSource(
      new MemoryDataSource({
        teams: [
          {
            id: "today",
            created_by: "owner",
            club_id: "c1",
            roster: [
              { id: "tp1", team_id: "today", user_id: "u1", user: { id: "u1", full_name: "Sam Lee" } },
            ],
          },
        ],
        users: [
          { id: "u1", full_name: "Sam Lee" },
          { id: "u2", full_name: "Ravi Kumar" },
        ],
        team_players: [{ id: "tp1", team_id: "today", user_id: "u1" }],
      }),
    );
  const everybody = (ds: DataSource) => ds.query("users", []);
  /** Looks at the names alone, as the search on OpenScorer does. */
  const looking = (ds: DataSource) => async (name: string) => {
    const known = (await everybody(ds)).map((u) => ({ id: u.id, name: String(u.full_name) }));
    return similarNamePlayer(name, known);
  };
  const add = (ds: DataSource, names: string[], request = REQUEST) =>
    createTeamPlayers(ds, "owner", "today", names, request, looking(ds));
  const squadOf = async (ds: DataSource) =>
    ((await ds.getById("teams", "today")) as unknown as TeamsRow).roster!.map((r) => r.user?.full_name).sort();

  it("adds who is nobody yet, and holds back whoever may be somebody", async () => {
    const ds = seed();
    const result = await add(ds, [
      "Sam Lee", // in the team by that very name
      " Imran  Qureshi 98765 43210 ",
      "Sandeep Patil",
      "Sandip Patil", // sounds like the one above
      "Ravi Kumar", // on OpenScorer
      "Samm Lee", // sounds like one in the team
      "x", // not a name
    ]);
    // Whoever is in the team already is answered too: a list goes round again as it grows.
    expect(result.added.map((p) => p.full_name)).toEqual(["Sam Lee", "Imran Qureshi", "Sandeep Patil"]);
    expect(result.added[0]!.user_id).toBe("u1");
    expect(result.held).toEqual([
      { name: "Sandip Patil", reason: "Sounds like Sandeep Patil, earlier in the list" },
      { name: "Ravi Kumar", reason: expect.stringMatching(/^Ravi Kumar is already on OpenScorer:/) },
      { name: "Samm Lee", reason: "Sam Lee is already in the team" },
    ]);
    expect(await squadOf(ds)).toEqual(["Imran Qureshi", "Sam Lee", "Sandeep Patil"]);
    expect(await ds.getById("users", result.added[1]!.user_id)).toMatchObject({ full_name: "Imran Qureshi", is_placeholder: true });
    const [entry] = await ds.query("team_players", [{ field: "user_id", op: "==", value: result.added[1]!.user_id }]);
    expect(entry).toMatchObject({ team_id: "today", added_by: "owner", is_playing_xi: true });
  });

  it("makes nobody twice when it is sent again, as no answer came", async () => {
    const ds = seed();
    const names = ["Imran Qureshi", "Sandeep Patil"];
    const first = await add(ds, names);
    // The same people for an answer: a new match counts them by it.
    expect(await add(ds, names)).toEqual(first);
    expect(await squadOf(ds)).toEqual(["Imran Qureshi", "Sam Lee", "Sandeep Patil"]);
    expect(await everybody(ds)).toHaveLength(4);
  });

  it("goes on where the first try ended half way: whom it made is no stranger", async () => {
    const ds = seed();
    const really = ds.insert.bind(ds);
    const insert = vi.spyOn(ds, "insert").mockImplementation(async (table, rows) => {
      if (table === "team_players") throw new Error("gone");
      return really(table, rows);
    });
    await expect(add(ds, ["Imran Qureshi"])).rejects.toThrow("gone");
    insert.mockRestore();
    expect(await everybody(ds)).toHaveLength(3);
    const result = await add(ds, ["Imran Qureshi", "Sandeep Patil"]);
    expect(result.held).toEqual([]);
    expect(await squadOf(ds)).toEqual(["Imran Qureshi", "Sam Lee", "Sandeep Patil"]);
    expect(await everybody(ds)).toHaveLength(4);
  });

  it("takes a name of a later list for somebody else, when the one it made then has another by now", async () => {
    const ds = seed();
    const { added: [amit] } = await add(ds, ["Amit"]);
    await ds.update("users", amit!.user_id, { full_name: "Vikram Sathe" });
    const later = await add(ds, ["Amit"], "1766000000000_zz99zz9");
    expect(later.added[0]!.user_id).not.toBe(amit!.user_id);
    expect(await squadOf(ds)).toEqual(["Amit", "Sam Lee", "Vikram Sathe"]);
  });

  it("counts the names, for whoever may add players and with a real list only", async () => {
    const ds = seed();
    const spend = vi.fn(async () => undefined);
    const by = (uid: string | null, names: unknown, team = "today", request = REQUEST) =>
      createTeamPlayers(ds, uid, team, names as string[], request, looking(ds), spend);
    await expect(by("stranger", ["Imran Qureshi"])).rejects.toThrow(/not_authorized/);
    await expect(by(null, ["Imran Qureshi"])).rejects.toThrow(/Authentication required/);
    await expect(by("owner", ["Imran Qureshi"], "nowhere")).rejects.toThrow(/team_not_found/);
    await expect(by("owner", ["Imran Qureshi"], "today", "no id")).rejects.toThrow(/request id/);
    for (const none of [[], ["x", " ", 7], { length: -1000 }, null]) {
      await expect(by("owner", none)).rejects.toThrow("Enter at least one name");
    }
    const many = Array.from({ length: 51 }, (_, i) => `Player Number ${i}`);
    await expect(by("owner", many)).rejects.toThrow("Add up to 50 names at a time");
    expect(spend).not.toHaveBeenCalled();
    await by("owner", ["Imran Qureshi", "Sandeep Patil", "x"]);
    expect(spend.mock.calls).toEqual([[2]]);
  });

  it("makes nobody when the day's limit is reached, nor when it could not look them up", async () => {
    const ds = seed();
    const gone = (what: string) => async () => { throw new Error(what); };
    await expect(createTeamPlayers(ds, "owner", "today", ["Imran Qureshi"], REQUEST, looking(ds), gone("limit"))).rejects.toThrow("limit");
    await expect(createTeamPlayers(ds, "owner", "today", ["Imran Qureshi"], REQUEST, gone("no search"))).rejects.toThrow("no search");
    expect(await everybody(ds)).toHaveLength(2);
  });

  it("looks a name up among the team's club first", async () => {
    const ds = seed();
    const similarTo = vi.fn(async () => null);
    await createTeamPlayers(ds, "owner", "today", ["Imran Qureshi"], REQUEST, similarTo);
    expect(similarTo).toHaveBeenCalledWith("Imran Qureshi", "c1");
  });
});

describe("addTeamPlayer for a placeholder", () => {
  it("adds one only for someone who runs a team that has it", async () => {
    const ds = new MemoryDataSource({
      teams: [
        { id: "t1", created_by: "owner", club_id: null },
        { id: "t2", created_by: "rival", club_id: null },
        { id: "t3", created_by: "owner", club_id: null },
        { id: "mine", created_by: "outsider", club_id: null },
      ],
      users: [
        { id: "p2", full_name: "Placeholder", is_placeholder: true },
        { id: "orphan", full_name: "Nobody's", is_placeholder: true },
      ],
      team_players: [{ id: "tp", team_id: "t2", user_id: "p2" }],
      matches: [
        {
          id: "m1",
          created_by: "owner",
          match_admins: ["coscorer"],
          team1_id: "t1",
          team2_id: "t2",
          status: "live",
        },
      ],
    });
    const squadOf = async (teamId: string) =>
      (
        await ds.query("team_players", [
          { field: "team_id", op: "==", value: teamId },
        ])
      ).map((r) => r.user_id);

    // An outsider, and a team admin with no say over the player's team.
    await expect(addTeamPlayer(ds, "outsider", "mine", "p2")).rejects.toThrow(
      /not_authorized/,
    );
    await expect(addTeamPlayer(ds, "owner", "t3", "p2")).rejects.toThrow(
      /not_authorized/,
    );
    await expect(addTeamPlayer(ds, "outsider", "mine", "orphan")).rejects.toThrow(
      /not_authorized/,
    );
    expect(await squadOf("mine")).toEqual([]);
    expect(await squadOf("t3")).toEqual([]);

    // The match's scorer, from the other side's squad ("Plays for ...").
    await addTeamPlayer(ds, "coscorer", "t1", "p2", "m1");
    expect(await squadOf("t1")).toEqual(["p2"]);
    // The player's own team admin, to another team of theirs.
    await addTeamPlayer(ds, "rival", "t2", "p2");
    await ds.update("teams", "t3", { captain_id: "rival" });
    await addTeamPlayer(ds, "rival", "t3", "p2");
    expect(await squadOf("t3")).toEqual(["p2"]);
  });
});

describe("addTeamPlayer for a placeholder, by a match's co-scorer", () => {
  // 29 Nov: the organiser makes two teams for the day's match and invites a
  // co-scorer. A regular who is in the organiser's older squads could not
  // be added by the co-scorer ("only an admin can add"), so the organiser
  // had to stop scoring and add each one from their own phone.
  const fixture = () =>
    new MemoryDataSource({
      teams: [
        { id: "old", created_by: "organiser", club_id: null },
        { id: "vinayak", created_by: "organiser", club_id: null },
        { id: "hitesh", created_by: "organiser", club_id: null },
        { id: "rivals", created_by: "rival", club_id: null },
        { id: "elsewhere", created_by: "organiser", club_id: null },
      ],
      users: [
        { id: "rohan", full_name: "Rohan", is_placeholder: true },
        { id: "theirs", full_name: "Theirs", is_placeholder: true },
        { id: "gone", full_name: "Gone", is_placeholder: true },
      ],
      team_players: [
        { id: "tp1", team_id: "old", user_id: "rohan" },
        { id: "tp2", team_id: "rivals", user_id: "theirs" },
      ],
      matches: [
        {
          id: "m1",
          created_by: "organiser",
          match_admins: ["organiser", "coscorer"],
          team1_id: "vinayak",
          team2_id: "hitesh",
          status: "live",
        },
        { id: "m0", team1_id: "old", team2_id: "rivals", status: "completed" },
      ],
      innings: [{ id: "i0", match_id: "m0", team_id: "old", innings_number: 1 }],
      player_matches: [
        {
          id: "m0_gone",
          match_id: "m0",
          user_id: "gone",
          batting: [{ innings_id: "i0" }],
          bowling: [],
        },
      ],
    });
  const squadOf = async (ds: MemoryDataSource, teamId: string) =>
    (
      await ds.query("team_players", [
        { field: "team_id", op: "==", value: teamId },
      ])
    )
      .map((r) => r.user_id)
      .sort();

  it("adds a regular from the creator's other squads to the match's teams", async () => {
    const ds = fixture();
    await addTeamPlayer(ds, "coscorer", "vinayak", "rohan", "m1");
    expect(await squadOf(ds, "vinayak")).toEqual(["rohan"]);
    // One the creator's team played with and then dropped, too.
    await addTeamPlayer(ds, "coscorer", "hitesh", "gone", "m1");
    expect(await squadOf(ds, "hitesh")).toEqual(["gone"]);
  });

  it("still refuses a player only someone else's teams have", async () => {
    const ds = fixture();
    await expect(
      addTeamPlayer(ds, "coscorer", "vinayak", "theirs", "m1"),
    ).rejects.toThrow(/placeholder_of_other_team/);
    // Not without the match, nor for a team outside it, nor for a stranger.
    await expect(
      addTeamPlayer(ds, "coscorer", "vinayak", "rohan"),
    ).rejects.toThrow(/not_authorized/);
    await expect(
      addTeamPlayer(ds, "coscorer", "elsewhere", "rohan", "m1"),
    ).rejects.toThrow(/not_authorized/);
    await expect(
      addTeamPlayer(ds, "stranger", "vinayak", "rohan", "m1"),
    ).rejects.toThrow(/not_authorized/);
    expect(await squadOf(ds, "vinayak")).toEqual([]);
  });
});

describe("addTeamPlayer for a placeholder in no squad", () => {
  it("adds them back for an admin of a team they played for", async () => {
    // Taken out of every squad by mistake; one batted for t1, one bowled
    // for t1 (in t2's innings), both against t2. A catch alone is no side's.
    const ds = new MemoryDataSource({
      teams: [
        { id: "t1", created_by: "owner", club_id: null },
        { id: "t2", created_by: "rival", club_id: null },
        { id: "t3", created_by: "owner", club_id: null },
        { id: "mine", created_by: "outsider", club_id: null },
      ],
      users: [
        { id: "bat", full_name: "Batter", is_placeholder: true },
        { id: "bowl", full_name: "Bowler", is_placeholder: true },
        { id: "held", full_name: "Catcher", is_placeholder: true },
      ],
      matches: [{ id: "m0", team1_id: "t1", team2_id: "t2", status: "completed" }],
      innings: [
        { id: "i1", match_id: "m0", team_id: "t1", innings_number: 1 },
        { id: "i2", match_id: "m0", team_id: "t2", innings_number: 2 },
      ],
      player_matches: [
        { id: "m0_bat", match_id: "m0", user_id: "bat", batting: [{ innings_id: "i1" }], bowling: [] },
        { id: "m0_bowl", match_id: "m0", user_id: "bowl", batting: [], bowling: [{ innings_id: "i2" }] },
        { id: "m0_held", match_id: "m0", user_id: "held", batting: [], bowling: [], fielding: { catches: 1, stumpings: 0, run_outs: 0 } },
      ],
    });
    const squads = async () =>
      (await ds.query("team_players", [])).map((r) => `${r.team_id}:${r.user_id}`).sort();

    for (const player of ["bat", "bowl"]) {
      // Not for the other side's admin, nor an outsider.
      await expect(addTeamPlayer(ds, "rival", "t2", player)).rejects.toThrow(
        /placeholder_of_other_team/,
      );
      await expect(addTeamPlayer(ds, "outsider", "mine", player)).rejects.toThrow(
        /placeholder_of_other_team/,
      );
    }
    await expect(addTeamPlayer(ds, "owner", "t1", "held")).rejects.toThrow(/placeholder_of_other_team/);
    expect(await squads()).toEqual([]);

    await addTeamPlayer(ds, "owner", "t1", "bat");
    await addTeamPlayer(ds, "owner", "t3", "bowl");
    expect(await squads()).toEqual(["t1:bat", "t3:bowl"]);
  });
});

describe("updateOwnUsername", () => {
  const people = () =>
    new MemoryDataSource({
      users: [
        { id: "u1", full_name: "Karan One", username: "karan_one" },
        { id: "u2", full_name: "Karan Two", username: "karan_two" },
      ],
    });

  it("shows the new handle in the squads too (Firestore stores it in the transaction)", async () => {
    // 11 Dec: renamed to @kishor_gst, GST TEAM's squad still said @kishor_1.
    const raw = new MemoryDataSource({
      users: [{ id: "u1", full_name: "Kishor", username: "kishor_1" }],
      teams: [{ id: "t1", name: "GST TEAM", created_by: "owner", roster: [] }],
      team_players: [],
    });
    Object.assign(raw, { firestore: serializableFirestore(raw) });
    const ds = derivedFieldsDataSource(raw);
    await ds.insert("team_players", [{ id: "tp1", team_id: "t1", user_id: "u1" }]);
    const rosterHandle = () =>
      (raw.all("teams")[0]!.roster as Array<{ user: { username: string } }>)[0]!
        .user.username;
    expect(rosterHandle()).toBe("kishor_1");

    expect(await updateOwnUsername(ds, "u1", "kishor_gst")).toMatchObject({ ok: true });
    expect(rosterHandle()).toBe("kishor_gst");
  });

  it("gives a handle saved by two people at once to one of them", async () => {
    const ds = people();
    Object.assign(ds, { firestore: serializableFirestore(ds) });
    const results = await Promise.all([
      updateOwnUsername(ds, "u1", "karan"),
      updateOwnUsername(ds, "u2", "karan"),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({
      ok: false,
      error: "This username is already taken",
    });
    const holders = ds.all("users").filter((u) => u.username === "karan");
    expect(holders).toHaveLength(1);
    expect(await ds.getById(USERNAMES_COLLECTION, "karan")).toMatchObject({
      user_id: holders[0]!.id,
    });
  });

  it("frees the old handle and keeps search keys on the new one", async () => {
    const ds = people();
    const session = derivedFieldsDataSource(ds);
    expect(await updateOwnUsername(session, "u1", "karan")).toEqual({
      ok: true,
      username: "karan",
    });
    expect(await updateOwnUsername(session, "u1", "karan_r")).toMatchObject({
      ok: true,
    });
    expect(await ds.getById(USERNAMES_COLLECTION, "karan")).toBeNull();
    expect(await updateOwnUsername(session, "u2", "karan")).toMatchObject({
      ok: true,
    });
    expect(await updateOwnUsername(session, "u1", "karan")).toEqual({
      ok: false,
      error: "This username is already taken",
    });
    expect((await ds.getById("users", "u1"))!.search_prefixes).toContain(
      "karan_r",
    );
  });
});

describe("generateUniqueUsername", () => {
  const taken = (names: string[]) =>
    new MemoryDataSource({
      users: names.map((username, i) => ({ id: `u${i}`, username })),
    });

  it("uses the name, then the first free number", async () => {
    expect(await generateUniqueUsername(taken([]), "Ravi Kumar")).toBe(
      "ravi_kumar",
    );
    expect(
      await generateUniqueUsername(
        taken(["ravi_kumar", "ravi_kumar_1"]),
        "Ravi Kumar",
      ),
    ).toBe("ravi_kumar_2");
  });

  it("asks a few times at most, however many have the name", async () => {
    const long = "Venkatanarasimharajuvaripeta";
    for (const name of ["Ravi Kumar", "\u0930\u0935\u093f", long]) {
      const base = await generateUniqueUsername(taken([]), name);
      const stem = base.replace(/_\d+$/, "");
      const ds = taken([
        stem,
        ...Array.from({ length: 400 }, (_, i) => `${stem}_${i + 1}`),
      ]);
      const query = vi.spyOn(ds, "query");
      const made = new Set<string>();
      for (let i = 0; i < 5; i++) {
        made.add(await generateUniqueUsername(ds, name));
      }
      expect(query.mock.calls.length).toBeLessThanOrEqual(5 * 8);
      expect(made.size).toBe(5);
      for (const username of made) {
        expect(username).toMatch(/^[a-z0-9][a-z0-9_]{1,28}[a-z0-9]$/);
        expect(username.startsWith(`${stem}_`)).toBe(true);
      }
    }
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("~/lib/firebase/live-sync", () => ({
  notifySquadChanged: vi.fn(),
  refreshLiveMatchesFor: vi.fn(),
  refreshLiveState: vi.fn(),
}));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { failReads, failWrites } from "~/lib/firebase/scoring/__fixtures__/failing";
import { serverClientFor } from "~/lib/firebase/server-client";
import { refreshRoster } from "~/lib/firebase/denorm";
import { getMatch } from "~/app/matches/queries";
import {
  addPlayerToTeam,
  removePlayerFromTeam,
  updatePlayerRole,
} from "./actions";

let ds: MemoryDataSource;
const T = "lions";
const signIn = (id: string) => {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () => ({ id, email: null, phone: null, user_metadata: {} }) as AppUser,
  });
};

beforeEach(() => {
  // Captain A, vice-captain B, player C; the organiser runs the team.
  ds = new MemoryDataSource({
    users: [
      { id: "org", full_name: "Organiser" },
      { id: "a", full_name: "Asha" },
      { id: "b", full_name: "Bala" },
      { id: "c", full_name: "Chirag" },
    ],
    teams: [
      {
        id: T,
        name: "Lions",
        created_by: "org",
        captain_id: "a",
        vice_captain_id: "b",
      },
    ],
    team_players: [
      { id: "tp-a", team_id: T, user_id: "a", role_in_team: "captain" },
      { id: "tp-b", team_id: T, user_id: "b", role_in_team: "vice_captain" },
      { id: "tp-c", team_id: T, user_id: "c", role_in_team: "player" },
    ],
  });
  signIn("org");
});

/** The team's two columns and each squad row's role, side by side. */
async function roles() {
  const team = (await ds.getById("teams", T))!;
  const rows = await ds.query("team_players", [
    { field: "team_id", op: "==", value: T },
  ]);
  return {
    captain: team.captain_id ?? null,
    vice: team.vice_captain_id ?? null,
    squad: Object.fromEntries(rows.map((r) => [r.user_id, r.role_in_team])),
  };
}

describe("captain and vice-captain stay in step with the squad", () => {
  it("a new captain takes over: the old one becomes a player", async () => {
    expect(await updatePlayerRole(T, "c", "captain")).toEqual({ success: true });
    expect(await roles()).toEqual({
      captain: "c",
      vice: "b",
      squad: { a: "player", b: "vice_captain", c: "captain" },
    });
  });

  it("the vice-captain made captain is no longer vice-captain", async () => {
    await updatePlayerRole(T, "b", "captain");
    expect(await roles()).toEqual({
      captain: "b",
      vice: null,
      squad: { a: "player", b: "captain", c: "player" },
    });
  });

  it("a captain set as a regular player or keeper is no longer captain", async () => {
    await updatePlayerRole(T, "a", "player");
    expect(await roles()).toMatchObject({ captain: null, vice: "b" });
    await updatePlayerRole(T, "b", "wicket_keeper");
    expect(await roles()).toEqual({
      captain: null,
      vice: null,
      squad: { a: "player", b: "wicket_keeper", c: "player" },
    });
  });

  it("a captain taken out of the squad is no longer captain", async () => {
    expect(await removePlayerFromTeam(T, "a")).toEqual({ success: true });
    expect(await removePlayerFromTeam(T, "b")).toEqual({ success: true });
    expect(await roles()).toEqual({
      captain: null,
      vice: null,
      squad: { c: "player" },
    });
  });

  it.each([
    ["the team could not be read", () => failReads(ds, "teams")],
    ["the team could not be written", () => failWrites(ds, "teams")],
    ["the squad could not be written", () => failWrites(ds, "team_players")],
  ])(
    "a captain who leaves runs the team no more: when %s, leaving again does it",
    async (_, fails) => {
      signIn("a");
      fails();
      expect(await removePlayerFromTeam(T, "a")).toEqual({ error: expect.any(String) });
      const { captain, squad } = await roles();
      expect(captain === "a" && !("a" in squad)).toBe(false);
      expect(await removePlayerFromTeam(T, "a")).toEqual({ success: true });
      expect(await roles()).toEqual({ captain: null, vice: "b", squad: { b: "vice_captain", c: "player" } });
    },
  );

  it("adds only someone who exists, with a role it knows, in step too", async () => {
    expect(await addPlayerToTeam(T, "ghost")).toEqual({
      error: "That player no longer exists",
    });
    expect(await addPlayerToTeam(T, "org", "emperor")).toEqual({
      error: "Choose captain, vice-captain, wicket-keeper or player",
    });
    expect((await roles()).squad).not.toHaveProperty("ghost");
    expect((await roles()).squad).not.toHaveProperty("org");

    expect(await addPlayerToTeam(T, "org", "captain")).toEqual({
      success: true,
    });
    expect(await roles()).toEqual({
      captain: "org",
      vice: "b",
      squad: { a: "player", b: "vice_captain", c: "player", org: "captain" },
    });
  });

  it("refuses someone not in the squad and a role it does not know", async () => {
    const before = await roles();
    expect((await updatePlayerRole(T, "org", "captain")).error).toBe(
      "That player is not in this team's squad",
    );
    expect((await updatePlayerRole(T, "c", "emperor")).error).toBe(
      "Choose captain, vice-captain, wicket-keeper or player",
    );
    expect(await roles()).toEqual(before);
  });
});

describe("a match that is over", () => {
  const M = "11111111-1111-4111-8111-111111111111";
  const partsIn = async () => {
    const { data } = await getMatch(M, { skipCache: true });
    const { team1 } = data as unknown as { team1: { team_players: { user_id: string; role_in_team: string }[] } };
    return Object.fromEntries(team1.team_players.map((p) => [p.user_id, p.role_in_team]));
  };
  const played = (more: object) =>
    ds.update("matches", M, { status: "completed", actual_end_time: new Date(Date.now() - 60_000).toISOString(), ...more });

  beforeEach(async () => {
    await ds.insert("matches", [{ id: M, status: "scheduled", team1_id: T, team2_id: T }]);
    for (const id of ["tp-a", "tp-b", "tp-c"]) await ds.update("team_players", id, { created_at: "2026-01-01T00:00:00Z" });
    await refreshRoster(ds, T);
  });

  it("does not name who was made captain since, nor who stepped down", async () => {
    await played({});
    expect(await partsIn()).toEqual({ a: "captain", b: "vice_captain", c: "player" });
    await updatePlayerRole(T, "c", "captain");
    expect(await partsIn()).toEqual({ a: "player", b: "vice_captain", c: "player" });
    // The next match has them.
    await played({ status: "live", actual_end_time: null });
    expect(await partsIn()).toEqual({ a: "player", b: "vice_captain", c: "captain" });
  });

  it("goes on naming a captain who is given the same part again", async () => {
    await played({});
    await updatePlayerRole(T, "a", "captain");
    expect((await partsIn()).a).toBe("captain");
  });
});

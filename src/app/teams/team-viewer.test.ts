// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { removePlayerFromTeam } from "./actions";
import { getTeamViewer } from "./team-viewer";

let ds: MemoryDataSource;

function look(id: string | null) {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      id
        ? ({ id, email: null, phone: null, user_metadata: {} } as AppUser)
        : null,
  });
}

beforeEach(() => {
  ds = new MemoryDataSource({
    users: [
      { id: "cap", full_name: "Captain", is_placeholder: false },
      { id: "new", full_name: "New Player", is_placeholder: true },
      { id: "asked", full_name: "Asked Player", is_placeholder: true },
    ],
    users_private: [
      { id: "cap", email: "captain@example.com" },
      { id: "new", email: "new@players.local" },
      { id: "asked", email: "asked@example.com" },
    ],
    clubs: [{ id: "unity", name: "Unity CC", owner_id: "sec" }],
    club_memberships: [],
    teams: [{ id: "first", name: "Unity Firsts", created_by: "maker", captain_id: "cap", club_id: "unity" }],
    team_players: ["cap", "new", "asked"].map((user_id) => ({ id: `p-${user_id}`, team_id: "first", user_id })),
  });
});

describe("who may manage a team, for the phone apps", () => {
  it("is its creator, its captain and its club's admins", async () => {
    for (const [who, manages] of [["maker", true], ["cap", true], ["sec", true], ["new", false], [null, false]] as const) {
      look(who);
      expect((await getTeamViewer("first")).manages).toBe(manages);
    }
  });

  it("tells a captain from who made it or runs its club: they run it out of its squad too", async () => {
    for (const [who, owns] of [["maker", true], ["sec", true], ["cap", false], ["new", undefined]] as const) {
      look(who);
      expect((await getTeamViewer("first")).owns).toBe(owns);
    }
    // A captain who leaves the squad runs the team no more.
    look("cap");
    expect(await removePlayerFromTeam("first", "cap")).toEqual({ success: true });
    expect(await getTeamViewer("first")).toEqual({ manages: false, claims: {} });
    look("maker");
    expect((await getTeamViewer("first")).manages).toBe(true);
  });

  it("tells them who has no account yet, never an email in full", async () => {
    look("cap");
    const { claims } = await getTeamViewer("first");
    expect(claims.new).toEqual({ state: "placeholder" });
    expect(claims.asked?.state).toBe("invited");
    expect(claims.cap).toBeUndefined();
    expect(JSON.stringify(claims)).not.toContain("asked@example.com");
    look("new");
    expect((await getTeamViewer("first")).claims).toEqual({});
  });

  it("says whose a guest is, and nothing of the invitation they have there", async () => {
    await ds.insert("teams", [{ id: "second", name: "Riverside", created_by: "nils" }]);
    await ds.insert("team_players", [
      { id: "s-asked", team_id: "second", user_id: "asked", guest: true },
    ]);
    await ds.update("users", "asked", { home_ids: ["first"] });
    look("nils");
    expect(await getTeamViewer("second")).toMatchObject({
      claims: { asked: { state: "placeholder" } },
      guests: { asked: { id: "first", name: "Unity Firsts" } },
    });
    // Whoever runs both teams has their say here too.
    await ds.update("teams", "second", { vice_captain_id: "cap" });
    look("cap");
    const { claims, guests } = await getTeamViewer("second");
    expect(claims.asked?.state).toBe("invited");
    expect(guests).toEqual({});
  });

  it("is a visitor for a team that is not there, or not an id", async () => {
    look("cap");
    const visitor = { manages: false, claims: {} };
    expect(await getTeamViewer("gone")).toEqual(visitor);
    expect(await getTeamViewer("../users")).toEqual(visitor);
    expect(await getTeamViewer({ $ne: 1 } as never)).toEqual(visitor);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { emptyAcc, shardId, shardOf } from "~/lib/firebase/stats.mjs";

const mocks = vi.hoisted(() => ({ ds: null as unknown, server: vi.fn() }));
vi.mock("~/lib/firebase/client", () => ({
  createClient: () => serverClientFor({ ds: mocks.ds as MemoryDataSource, db: null, getUser: async () => null }),
}));
vi.mock("../../../mobile/src/bridge/call-action", () => ({ callAction: (area: string, name: string) => (id: string) => mocks.server(area, name, id) }));
// A hook here only hands back what it would load.
vi.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => options }));

import * as leaders from "../../../mobile/src/data/leaders";

type Scope = leaders.Scope;

const load = (scope: Scope, id: string) => (leaders.useLeaders(scope, id) as unknown as { queryFn: () => Promise<{ name: string; open: boolean; board: { batting: { userId: string; runs: number }[] } } | null> }).queryFn();
const teams = (id: string) => (leaders.useTeamsOfPlayers("tournament", id) as unknown as { queryFn: () => Promise<unknown> }).queryFn();

const shard = (scope: Scope, id: string, user: string, r: number) => ({
  id: shardId(`${scope}_${id}`, shardOf(user)),
  scope,
  scope_id: id,
  players: { [user]: { ...emptyAcc(), m: 1, bi: 1, r, b: r, name: "Batter", avatar_url: null } },
});

let memory: MemoryDataSource;
beforeEach(() => {
  mocks.server.mockReset().mockResolvedValue(null);
  memory = new MemoryDataSource({
    clubs: [{ id: "open", name: "Open CC", is_public: true }, { id: "quiet", name: "Quiet CC", is_public: false }],
    tournaments: [{ id: "cup", name: "Winter Cup", end_date: null }, { id: "old", name: "Last Winter Cup", end_date: "2025-12-20" }],
    matches: [
      { id: "m1", status: "live", tournament_id: "cup", club_id: null, team1_id: "t1", team2_id: "t2", innings_summary: [{ id: "i1", is_completed: false }] },
      { id: "m2", status: "completed", tournament_id: "cup", club_id: null, team1_id: "t1", team2_id: "t2", innings_summary: [] },
    ],
    innings: [{ id: "i1", match_id: "m1", innings_number: 1, team_id: "t1", is_completed: false, batting: [{ user_id: "new", runs_scored: 31, balls_faced: 20, is_out: false }], bowling: [], fall_of_wickets: [] }],
    teams: [
      { id: "t1", name: "Riverside", logo_url: "r.png", roster: [{ user_id: "new", user: { id: "new", full_name: "New Batter", avatar_url: null } }] },
      { id: "t2", name: "Lakeside", logo_url: null, roster: [] },
      { id: "t3", name: "Riverside B", logo_url: null, roster: [{ user_id: "new" }, { user_id: "other" }] },
      { id: "t4", name: "Hill Top", logo_url: null, roster: [{ user_id: "stayed", created_at: "2025-12-20T09:00:00.000Z" }, { user_id: "came", created_at: "2026-02-01T09:00:00.000Z" }, { user_id: "always", created_at: null }] },
    ],
    tournament_registrations: [
      { id: "r1", tournament_id: "cup", team_id: "t1", status: "confirmed" },
      { id: "r2", tournament_id: "cup", team_id: "t2", status: "confirmed" },
      { id: "r3", tournament_id: "cup", team_id: "t3", status: "rejected" },
      { id: "r4", tournament_id: "old", team_id: "t4", status: "confirmed" },
    ],
    leaderboards: [shard("tournament", "cup", "bat", 12), shard("club", "open", "bat", 50), shard("club", "quiet", "bat", 70)],
    users: [],
  });
  mocks.ds = memory;
});

describe("the figures behind the app's Stats", () => {
  it("counts the innings in play with the stored ones", async () => {
    const found = await load("tournament", "cup");
    expect(found!.name).toBe("Winter Cup");
    expect(found!.board.batting).toMatchObject([{ userId: "new", name: "New Batter", runs: 31 }, { userId: "bat", runs: 12 }]);
  });

  it("asks the server who may see a private club, and nobody about an open one", async () => {
    expect(await load("club", "open")).toMatchObject({ name: "Open CC", open: true, board: { batting: [{ runs: 50 }] } });
    expect(mocks.server).not.toHaveBeenCalled();
    const query = vi.spyOn(memory, "getByIds");
    expect(await load("club", "quiet")).toBeNull();
    expect(query).not.toHaveBeenCalledWith("leaderboards", expect.anything());
    mocks.server.mockResolvedValue({ isMember: true });
    expect(await load("club", "quiet")).toMatchObject({ open: false, board: { batting: [{ runs: 70 }] } });
    // Who they are, not everybody who is in it: an admin would be given them all.
    expect(mocks.server).toHaveBeenLastCalledWith("clubs", "getClubViewer", "quiet");
  });

  it("is nothing for what is not there, or not one of the two", async () => {
    expect(await load("club", "gone")).toBeNull();
    expect(await load("tournament", "gone")).toBeNull();
    expect(await load("teams" as Scope, "cup")).toBeNull();
  });

  // The site's loader takes a read that failed for an empty board.
  it("fails when a read failed, instead of saying that nobody has played", async () => {
    const real = memory.getByIds.bind(memory);
    vi.spyOn(memory, "getByIds").mockImplementation(async (table, ids) => {
      if (table === "leaderboards") throw new Error("Could not reach the server");
      return real(table, ids);
    });
    await expect(load("tournament", "cup")).rejects.toThrow("Could not reach the server");
  });

  it("knows each player's team in a tournament, by the teams that are in it", async () => {
    expect(await teams("cup")).toEqual({ new: { name: "Riverside", logo_url: "r.png" } });
  });

  it("does not give an old tournament's runs to a team joined since", async () => {
    expect(Object.keys((await teams("old")) as object).sort()).toEqual(["always", "stayed"]);
  });
});

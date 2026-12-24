import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";

const ds = vi.hoisted(() => ({ current: null as unknown }));
const preview = vi.hoisted(() => vi.fn());
const client = () => serverClientFor({ ds: ds.current as MemoryDataSource, db: null, getUser: async () => null });
vi.mock("~/lib/firebase/client", () => ({ createClient: () => client() }));
vi.mock("../../../mobile/src/bridge/call-action", () => ({ callAction: () => async () => null }));
vi.mock("@tanstack/react-query", () => ({}));
vi.mock("~/lib/auth", () => ({}));
vi.mock("~/app/teams/actions", () => ({ previewMergePlayer: preview }));

import { TRY_AGAIN } from "~/app/matches/errors";
import { compareTwo, loadTeam } from "../../../mobile/src/data/team";

let memory: MemoryDataSource;
beforeEach(() => {
  memory = new MemoryDataSource({
    clubs: [{ id: "c1", name: "Riverside CC" }],
    teams: [{ id: "t1", name: "Riverside", short_name: "RIV", logo_url: null, description: "Sundays", club_id: "c1", primary_color: "#1e3a8a", secondary_color: null }],
    users: Array.from({ length: 16 }, (_, i) => ({ id: `u${i}`, full_name: `Player ${i}`, username: `player${i}`, avatar_url: null })),
    team_players: [],
  });
  ds.current = memory;
});

/** As the server does it, which keeps a copy of the squad with the team. */
const join = async (n: number) => {
  const { error } = await client().from("team_players").insert({ team_id: "t1", user_id: `u${n}`, role_in_team: n ? "player" : "captain", jersey_number: n || null });
  if (error) throw new Error(error.message);
};
const cost = async (work: () => Promise<unknown>) => {
  const before = memory.billedReads;
  await work();
  return memory.billedReads - before;
};

describe("a team with its squad", () => {
  it("is the team and its club to read, however many play in it", async () => {
    for (let n = 0; n < 15; n++) await join(n);
    expect(await cost(() => loadTeam("t1"))).toBe(2);
    const { team, squad } = (await loadTeam("t1"))!;
    expect(team).toEqual({ id: "t1", name: "Riverside", short_name: "RIV", logo_url: null, description: "Sundays", club_id: "c1", primary_color: "#1e3a8a", secondary_color: null, club: { id: "c1", name: "Riverside CC" } });
    expect(squad).toHaveLength(15);
    expect(squad.find((p) => p.user_id === "u0")).toEqual({ id: expect.any(String), user_id: "u0", role_in_team: "captain", jersey_number: null, batting_order: null, user: { id: "u0", full_name: "Player 0", avatar_url: null, username: "player0" } });
  });

  it("has everybody the moment they are added, changed or taken out", async () => {
    await join(1);
    await join(2);
    expect((await loadTeam("t1"))!.squad.map((p) => p.user!.full_name).sort()).toEqual(["Player 1", "Player 2"]);
    await client().from("team_players").update({ role_in_team: "wicket_keeper" }).eq("team_id", "t1").eq("user_id", "u1");
    await client().from("team_players").delete().eq("team_id", "t1").eq("user_id", "u2");
    expect((await loadTeam("t1"))!.squad).toMatchObject([{ user_id: "u1", role_in_team: "wicket_keeper" }]);
  });

  it("is read player by player when the team has no copy yet", async () => {
    await memory.insert("team_players", [{ id: "p1", team_id: "t1", user_id: "u1", role_in_team: null, jersey_number: 7, batting_order: null }]);
    expect((await loadTeam("t1"))!.squad).toEqual([{ id: "p1", user_id: "u1", role_in_team: null, jersey_number: 7, batting_order: null, user: { id: "u1", full_name: "Player 1", avatar_url: null, username: "player1" } }]);
    await memory.delete("team_players", "p1");
    expect((await loadTeam("t1"))!.squad).toEqual([]);
  });

  it("is nothing when there is no such team", async () => {
    expect(await loadTeam("gone")).toBeNull();
  });
});

describe("two profiles compared", () => {
  it("have the server's no as their answer, and it is not asked again", async () => {
    preview.mockResolvedValueOnce({ data: null, error: "Only an admin of every team this player is in can merge them" });
    expect(await compareTwo("t1", "a", "b")).toEqual({ refused: "Only an admin of every team this player is in can merge them" });
    preview.mockResolvedValueOnce({ data: { matches: 3, together: 0 }, error: null });
    expect(await compareTwo("t1", "a", "b")).toEqual({ matches: 3, together: 0 });
    expect(preview).toHaveBeenLastCalledWith("t1", "a", "b");
  });

  it("have none when the database did not answer: that is no no", async () => {
    preview.mockResolvedValueOnce({ data: null, error: TRY_AGAIN });
    await expect(compareTwo("t1", "a", "b")).rejects.toThrow(TRY_AGAIN);
  });
});

// @vitest-environment node
/** Deleting a team, as the site and the app ask for it. What goes with it: `rpc/delete-team.test.ts`. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));

import { revalidatePath } from "next/cache";
import { TRY_AGAIN } from "~/app/matches/errors";
import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { failReads, failWrites } from "~/lib/firebase/scoring/__fixtures__/failing";
import { serverClientFor } from "~/lib/firebase/server-client";
import { deleteTeam, previewDeleteTeam } from "./actions";

const NOT_THEIRS = "Only the team's creator or a club admin can delete it";
let ds: MemoryDataSource;
const removeAll = vi.fn<(folder: string, path: string) => Promise<void>>(async () => {});

const signIn = (id: string | null) => {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () => (id ? ({ id, email: null, phone: null, user_metadata: {} } as AppUser) : null),
    storage: { from: (folder: string) => ({ removeAll: (path: string) => removeAll(folder, path) }) } as never,
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  ds = new MemoryDataSource({
    clubs: [{ id: "c1", name: "Harbour CC", owner_id: "sec" }],
    teams: [{ id: "t1", name: "Lions", created_by: "maker", captain_id: "cap", club_id: "c1" }],
    users: [{ id: "cap", is_placeholder: false }, { id: "solo", is_placeholder: true }],
    team_players: ["cap", "solo"].map((id) => ({ id: `p-${id}`, team_id: "t1", user_id: id })),
  });
  signIn("maker");
});

describe("deleting a team", () => {
  it("takes its photos along, and the lists it was in are read again", async () => {
    expect(await previewDeleteTeam("t1")).toEqual({ stays: null, error: null });
    expect(removeAll).not.toHaveBeenCalled();
    expect(await deleteTeam("t1")).toEqual({ error: null, gone: ["solo"] });
    expect(removeAll.mock.calls).toEqual([["team-logos", "t1"]]);
    expect(ds.all("teams")).toEqual([]);
    expect(ds.all("team_players")).toEqual([]);
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([["/teams"], ["/clubs", "layout"]]);
    // The answer was lost, and they tap again.
    expect(await previewDeleteTeam("t1")).toEqual({ stays: null, error: null });
    expect(await deleteTeam("t1")).toEqual({ error: null, gone: [] });
  });

  it("says why it stays, also to who tells it to go all the same", async () => {
    await ds.insert("matches", [{ id: "m1", status: "completed", team1_id: "t1", team2_id: "t2" }]);
    const why = "It is in 1 match. A team that has played stays.";
    expect(await previewDeleteTeam("t1")).toEqual({ stays: why, error: null });
    expect(await deleteTeam("t1")).toEqual({ error: why, gone: [] });
    expect(ds.all("teams")).toHaveLength(1);
  });

  it("is refused in words", async () => {
    signIn("cap");
    expect(await previewDeleteTeam("t1")).toEqual({ stays: NOT_THEIRS, error: null });
    expect(await deleteTeam("t1")).toEqual({ error: NOT_THEIRS });
    signIn(null);
    expect(await deleteTeam("t1")).toEqual({ error: "You must be logged in" });
    expect(ds.all("teams")).toHaveLength(1);
  });

  it("says that it may be half done, and that doing it again finishes it", async () => {
    failReads(ds, "matches");
    expect(await previewDeleteTeam("t1")).toEqual({ stays: null, error: TRY_AGAIN });
    const half = { error: "The server did not get to the end, so this team may be only partly deleted. Delete it again to finish." };
    // The first write of a transaction: none of it is done.
    failWrites(ds, "users_private");
    expect(await deleteTeam("t1")).toEqual(half);
    removeAll.mockRejectedValueOnce(new Error("503 Service Unavailable"));
    expect(await deleteTeam("t1")).toEqual(half);
    expect(await deleteTeam("t1")).toEqual({ error: null, gone: ["solo"] });
    expect(ds.all("teams")).toEqual([]);
  });
});

import { describe, expect, it, vi, beforeEach } from "vitest";
import { CANNOT_BE_ADDED } from "~/lib/blocks/store";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { createTeamQuick } from "./actions";

// Mock the server data client
const mockGetUser = vi.fn();
const mockInsert = vi.fn();
const mockSelect = vi.fn();
const mockSingle = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("~/lib/firebase/server", () => ({
  createServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

// Daily limits have tests of their own (rpc/allowance.test.ts).
const allowance = vi.fn<(...of: unknown[]) => Promise<string | null>>(async () => null);
vi.mock("~/lib/allowance", () => ({
  allowanceRefusal: (_db: unknown, ...of: unknown[]) => allowance(...of),
}));
/** For what works on the documents themselves. */
let documents = new MemoryDataSource();
vi.mock("~/lib/firebase/server-ds", () => ({
  serverDataSource: () => documents,
}));
const searchPlayers = vi.fn();
vi.mock("~/lib/firebase/search-players", () => ({
  searchPlayers: (_db: unknown, ...of: unknown[]) => searchPlayers(...of),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("~/lib/firebase/live-sync", () => ({
  notifySquadChanged: vi.fn(),
  refreshLiveMatchesFor: vi.fn(),
}));

describe("createTeamQuick", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns an error if user is not authenticated", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const result = await createTeamQuick("Test Team");
    expect(result).toEqual({
      data: null,
      error: "You must be logged in to create a team",
    });
  });

  it("returns an error if team name is empty or only whitespace", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-abc", email: "user@test.com" } },
      error: null,
    });
    mockRpc.mockResolvedValue({ error: null });

    const result = await createTeamQuick("   ");
    expect(result).toEqual({
      data: null,
      error: "Team name is required",
    });
  });

  it("ensures user profile and inserts team successfully", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-abc", email: "user@test.com" } },
      error: null,
    });
    mockRpc.mockResolvedValue({ error: null });

    const teamRecord = {
      id: "team-123",
      name: "Super Strikers",
      short_name: "SS",
      club_id: null,
    };

    mockSingle.mockResolvedValue({ data: teamRecord, error: null });
    mockSelect.mockReturnValue({ single: mockSingle });
    mockInsert.mockReturnValue({ select: mockSelect });
    mockFrom.mockReturnValue({ insert: mockInsert });

    const result = await createTeamQuick("Super Strikers", "SS");

    // Profile ensure RPC should have been called
    expect(mockRpc).toHaveBeenCalledWith("ensure_own_profile");

    // Team insert should have been called with user.id as created_by
    expect(mockFrom).toHaveBeenCalledWith("teams");
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Super Strikers",
        short_name: "SS",
        created_by: "user-abc",
        team_type: "club",
      }),
    );
    expect(result).toEqual({
      data: teamRecord,
      error: null,
    });
  });
});

describe("createPlayerQuick", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns error if user is not authenticated", async () => {
    const { createPlayerQuick } = await import("./actions");
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const result = await createPlayerQuick("team-1", "Virat Kohli");
    expect(result).toEqual({
      data: null,
      error: "You must be logged in to add players",
    });
  });

  it("calls create_team_player rpc and returns new player data", async () => {
    const { createPlayerQuick } = await import("./actions");
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-scorer", email: "scorer@test.com" } },
      error: null,
    });
    mockRpc
      .mockResolvedValueOnce({ error: null }) // ensure_own_profile
      .mockResolvedValueOnce({
        data: { user_id: "user-new", full_name: "Virat Kohli", jersey_number: null },
        error: null,
      });

    const result = await createPlayerQuick("team-1", "Virat Kohli");
    expect(result.error).toBeNull();
    expect(result.data).toEqual({
      user_id: "user-new",
      full_name: "Virat Kohli",
      jersey_number: null,
    });
    expect(mockRpc).toHaveBeenCalledWith("create_team_player", {
      p_team_id: "team-1",
      p_full_name: "Virat Kohli",
    });
  });
});

describe("addSquadPlayerQueued (a player added on the scoring screen, sent with its queue)", () => {
  const ACTION = "1766000000000_ab12cd3";
  const signedIn = () =>
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-scorer", email: "scorer@test.com" } },
      error: null,
    });

  beforeEach(() => vi.clearAllMocks());

  it("makes a new player under the id worked out from the team and the action", async () => {
    const { addSquadPlayerQueued } = await import("./actions");
    const { squadPlayerIdOf } = await import("~/lib/squad-player-id");
    const userId = await squadPlayerIdOf("team-1", ACTION);
    signedIn();
    mockRpc
      .mockResolvedValueOnce({ error: null }) // ensure_own_profile
      .mockResolvedValueOnce({ data: { user_id: userId, full_name: "Sam Lee" }, error: null });

    const res = await addSquadPlayerQueued(
      "match-1",
      { teamId: "team-1", userId, name: "Sam Lee", isNew: true },
      ACTION,
    );
    expect(res).toEqual({ error: null });
    expect(mockRpc).toHaveBeenCalledWith("create_team_player", {
      p_team_id: "team-1",
      p_full_name: "Sam Lee",
      p_match_id: "match-1",
      p_request_id: ACTION,
    });
  });

  it("still makes the player when a phone sends nothing but a number for a name", async () => {
    const { addSquadPlayerQueued } = await import("./actions");
    const { squadPlayerIdOf } = await import("~/lib/squad-player-id");
    const userId = squadPlayerIdOf("team-1", ACTION);
    signedIn();
    mockRpc
      .mockResolvedValueOnce({ error: null }) // ensure_own_profile
      .mockResolvedValueOnce({ data: { user_id: userId, full_name: "New player" }, error: null });

    // An older app: it has bowled with them since, and those balls come next.
    const res = await addSquadPlayerQueued(
      "match-1",
      { teamId: "team-1", userId, name: "98765 43210", isNew: true },
      ACTION,
    );
    expect(res).toEqual({ error: null });
    expect(mockRpc).toHaveBeenCalledWith("create_team_player", expect.objectContaining({ p_full_name: "New player" }));
  });

  it("refuses, before anyone is made, a new player the phone shows under another id", async () => {
    const { addSquadPlayerQueued } = await import("./actions");
    signedIn();
    const res = await addSquadPlayerQueued(
      "match-1",
      { teamId: "team-1", userId: "someone-elses-profile", name: "Sam Lee", isNew: true },
      ACTION,
    );
    expect(res).toMatchObject({ refused: true });
    expect(res.error).toMatch(/Add them again/);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("adds someone who has a profile by the usual rule, and says when that rule refuses", async () => {
    const { addSquadPlayerQueued } = await import("./actions");
    signedIn();
    mockRpc.mockResolvedValueOnce({
      data: { user_id: "u-ravi", full_name: "Ravi Kumar" },
      error: null,
    });
    const existing = { teamId: "team-1", userId: "u-ravi", name: "Ravi Kumar", isNew: false };
    expect(await addSquadPlayerQueued("match-1", existing, ACTION)).toEqual({ error: null });
    expect(mockRpc).toHaveBeenCalledWith("add_team_player", {
      p_team_id: "team-1",
      p_user_id: "u-ravi",
      p_match_id: "match-1",
      // Whom they blocked is not asked: the balls behind this one name them.
      p_queued: true,
    });

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "not_authorized" },
    });
    const refused = await addSquadPlayerQueued("match-1", existing, ACTION);
    expect(refused.refused).toBe(true);
    expect(refused.error).toMatch(/^Only team captains, club admins/);

    // Anything else (the database could not be reached) may pass next time.
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: "fetch failed" } });
    const failed = await addSquadPlayerQueued("match-1", existing, ACTION);
    expect(failed).toEqual({ error: "fetch failed", refused: false });
  });

  it("says a blocked account's new player is refused, so the queue does not wait on it", async () => {
    const { addSquadPlayerQueued } = await import("./actions");
    const { squadPlayerIdOf } = await import("~/lib/squad-player-id");
    const { BLOCKED_MESSAGE } = await import("~/lib/firebase/rpc/allowance");
    signedIn();
    allowance.mockResolvedValueOnce(BLOCKED_MESSAGE);
    const userId = await squadPlayerIdOf("team-1", ACTION);
    expect(
      await addSquadPlayerQueued(
        "match-1",
        { teamId: "team-1", userId, name: "Sam Lee", isNew: true },
        ACTION,
      ),
    ).toEqual({ error: BLOCKED_MESSAGE, refused: true });
  });
});

describe("addExistingPlayersQuick (a squad ticked off a list in one go)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks once for all of them, and words why some could not be added", async () => {
    const { addExistingPlayersQuick } = await import("./actions");
    const { notifySquadChanged } = await import("~/lib/firebase/live-sync");
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-scorer", email: "scorer@test.com" } },
      error: null,
    });
    mockRpc.mockResolvedValueOnce({
      data: {
        added: [
          { user_id: "u1", full_name: "Sam Lee" },
          { user_id: "u2", full_name: "Ravi Kumar" },
        ],
        refused: [
          { user_id: "p2", reason: CANNOT_BE_ADDED },
          { user_id: "gone", reason: "player_not_found" },
        ],
      },
      error: null,
    });
    const res = await addExistingPlayersQuick("team-1", ["u1", "u2", "p2", "gone"]);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("add_team_players", {
      p_team_id: "team-1",
      p_user_ids: ["u1", "u2", "p2", "gone"],
    });
    expect(res.error).toBeNull();
    expect(res.data?.added.map((p) => p.user_id)).toEqual(["u1", "u2"]);
    expect(res.data?.refused[0]?.reason).toBe(CANNOT_BE_ADDED);
    expect(res.data?.refused[1]?.reason).toBe("That player no longer exists");
    // The team's live matches are told once, not once a player.
    expect(notifySquadChanged).toHaveBeenCalledTimes(1);
  });

  it("is for someone signed in, and says in plain words when it is not allowed", async () => {
    const { addExistingPlayersQuick } = await import("./actions");
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await addExistingPlayersQuick("team-1", ["u1"])).toEqual({
      data: null,
      error: "You must be logged in to add players",
    });

    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-scorer", email: "scorer@test.com" } },
      error: null,
    });
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "not_authorized: Not authorized to add players to this team" },
    });
    const res = await addExistingPlayersQuick("team-1", ["u1"]);
    expect(res.error).toBe(
      "Only team captains, club admins or this match's scorers can add players",
    );
  });
});

describe("createPlayersQuick (a squad from a pasted list of names)", () => {
  const REQUEST = "1766000000000_ab12cd3";
  const nobody = { data: { players: [], more: false }, error: null };

  beforeEach(() => {
    vi.clearAllMocks();
    searchPlayers.mockResolvedValue(nobody);
    // It is its turn at once (made-once.test.ts has two at the same time).
    mockRpc.mockImplementation(async (name: string) => ({ data: name === "take_turn" || null, error: null }));
    mockGetUser.mockResolvedValue({
      data: { user: { id: "captain", email: "c@test.com" } },
      error: null,
    });
    documents = new MemoryDataSource({
      teams: [{ id: "t1", created_by: "captain", club_id: "c1", roster: [] }],
      users: [],
      team_players: [],
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("adds them in one request, and holds back who may be somebody on OpenScorer", async () => {
    const { createPlayersQuick } = await import("./actions");
    const { notifySquadChanged } = await import("~/lib/firebase/live-sync");
    const { revalidatePath } = await import("next/cache");
    searchPlayers.mockImplementation(async (name: string) =>
      name === "Ravi Kumar"
        ? { data: { players: [{ id: "u2", name: "Ravi Kumar" }], more: false }, error: null }
        : nobody,
    );
    const { data, error } = await createPlayersQuick(
      "t1",
      ["Imran Qureshi", "Ravi Kumar", "Sandeep Patil"],
      REQUEST,
    );
    expect(error).toBeNull();
    expect(data?.added.map((p) => p.full_name)).toEqual(["Imran Qureshi", "Sandeep Patil"]);
    expect(data?.held.map((h) => h.name)).toEqual(["Ravi Kumar"]);
    // The club's members are found first.
    expect(searchPlayers).toHaveBeenCalledWith("Imran Qureshi", { clubId: "c1", withTeams: false });
    // By the number of names, once.
    expect(allowance.mock.calls).toEqual([["player", 3]]);
    // The team's document holds its squad: the page shows them.
    expect((await documents.getById("teams", "t1"))?.roster).toHaveLength(2);
    expect(revalidatePath).toHaveBeenCalledWith("/teams/t1");
    expect(vi.mocked(notifySquadChanged).mock.calls.map((c) => c[1])).toEqual([{ teamId: "t1" }]);
  });

  it("says in plain words why nobody was added", async () => {
    const { createPlayersQuick } = await import("./actions");
    const { notifySquadChanged } = await import("~/lib/firebase/live-sync");
    const why = async () => (await createPlayersQuick("t1", ["Imran Qureshi"], REQUEST)).error;

    searchPlayers.mockResolvedValue({ data: null, error: "index missing" });
    expect(await why()).toBe("Could not check the names. Try again");
    allowance.mockResolvedValueOnce("You have reached today's limit for new players. Try again tomorrow");
    expect(await why()).toMatch(/today's limit/);
    mockGetUser.mockResolvedValue({ data: { user: { id: "stranger" } }, error: null });
    expect(await why()).toBe(
      "Only team captains, club admins or this match's scorers can add players",
    );
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await why()).toBe("You must be logged in to add players");
    expect(documents.all("users")).toEqual([]);
    expect(notifySquadChanged).not.toHaveBeenCalled();
  });
});

describe("squad changes tell live matches of the team", () => {
  /** A query builder whose every call chains; reads resolve `row`. */
  function chain(row: unknown, error: unknown = null) {
    const builder: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "limit", "insert", "update", "delete"]) {
      builder[m] = () => builder;
    }
    builder.single = async () => ({ data: row, error: null });
    builder.maybeSingle = async () => ({ data: row, error: null });
    builder.then = (resolve: (r: unknown) => void) =>
      resolve({ data: null, error });
    return builder;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: "captain", email: "c@test.com" } },
      error: null,
    });
    mockRpc.mockResolvedValue({ data: null, error: null });
    // The caller created the team (may manage it); writes succeed.
    mockFrom.mockImplementation(() => chain({ created_by: "captain" }));
  });

  it("after adding, removing or re-roling a player and quick-adding one", async () => {
    const { notifySquadChanged, refreshLiveMatchesFor } = await import(
      "~/lib/firebase/live-sync"
    );
    const { revalidatePath } = await import("next/cache");
    const actions = await import("./actions");

    mockRpc.mockImplementation(async (name: string) => ({
      data: name === "add_team_player" ? { user_id: "p1", full_name: "Sam" } : null,
      error: null,
    }));
    expect(await actions.addPlayerToTeam("t1", "p1")).toEqual({
      success: true,
    });
    expect(await actions.updatePlayerRole("t1", "p1", "captain")).toEqual({
      success: true,
    });
    expect(await actions.removePlayerFromTeam("t1", "p1")).toEqual({
      success: true,
    });
    mockRpc.mockImplementation(async (name: string) =>
      name === "create_team_player"
        ? { data: { user_id: "p2", full_name: "New" }, error: null }
        : { data: null, error: null },
    );
    expect((await actions.createPlayerQuick("t1", "New")).error).toBeNull();

    const calls = vi.mocked(notifySquadChanged).mock.calls;
    expect(calls.map((c) => c[1])).toEqual([
      { teamId: "t1" },
      { teamId: "t1" },
      { teamId: "t1" },
      { teamId: "t1", matchId: undefined },
    ]);
    // The scoreboard shows no squad: nothing rebuilds it.
    expect(refreshLiveMatchesFor).not.toHaveBeenCalled();

    // From the scoring screen: that match, and the screen is not re-rendered.
    vi.mocked(revalidatePath).mockClear();
    expect(
      (await actions.createPlayerQuick("t1", "New", "m1")).error,
    ).toBeNull();
    expect(vi.mocked(notifySquadChanged).mock.lastCall?.[1]).toEqual({
      teamId: "t1",
      matchId: "m1",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("not when the change fails", async () => {
    const { notifySquadChanged } = await import("~/lib/firebase/live-sync");
    const actions = await import("./actions");
    mockFrom.mockImplementation(() =>
      chain({ created_by: "captain" }, { message: "boom" }),
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    mockRpc.mockImplementation(async (name: string) => ({
      data: null,
      error: name === "add_team_player" ? { message: "boom" } : null,
    }));
    expect(await actions.addPlayerToTeam("t1", "p1")).toEqual({
      error: "boom",
    });
    expect(await actions.removePlayerFromTeam("t1", "p1")).toEqual({
      error: "boom",
    });
    expect(notifySquadChanged).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});


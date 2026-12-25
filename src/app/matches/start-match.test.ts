/**
 * `startMatch` (the toss) over the in-memory store: a second toss, a
 * finished match and a toss winner outside the match change nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
vi.mock("~/lib/push/notify", () => ({
  notifyFollowersAfter: vi.fn(),
  matchEventOf: vi.fn(),
  inningsEndEventOf: vi.fn(),
}));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { setPlayBreak, setPlayerOfTheMatch, startMatch } from "./mutations";

let ds: MemoryDataSource;

beforeEach(() => {
  ds = new MemoryDataSource({
    users: [{ id: "u1", full_name: "Asha" }],
    teams: [
      { id: "A", name: "Alpha" },
      { id: "B", name: "Bravo" },
    ],
    matches: [
      {
        id: "m1",
        title: "Alpha vs Bravo",
        team1_id: "A",
        team2_id: "B",
        status: "scheduled",
        created_by: "u1",
        match_admins: ["u1"],
        overs_per_innings: 20,
      },
    ],
  });
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      ({ id: "u1", email: null, phone: null, user_metadata: {} }) as AppUser,
  });
});

const match = () => ds.getById("matches", "m1");
const innings = () =>
  ds.query("innings", [{ field: "match_id", op: "==", value: "m1" }]);

describe("startMatch", () => {
  it("starts a scheduled match with the side the toss sends in", async () => {
    const res = await startMatch("m1", "A", "bowl");
    expect(res.error).toBeNull();
    expect(await match()).toMatchObject({
      status: "live",
      toss_winner_team_id: "A",
      toss_decision: "bowl",
      current_innings: 1,
    });
    expect(await innings()).toEqual([
      expect.objectContaining({ innings_number: 1, team_id: "B" }),
    ]);
  });

  it("refuses a second toss on a live match and keeps the first", async () => {
    await startMatch("m1", "A", "bat");
    const res = await startMatch("m1", "B", "bat");
    expect(res).toEqual({
      data: null,
      error: "This match has already started",
    });
    expect(await match()).toMatchObject({
      toss_winner_team_id: "A",
      toss_decision: "bat",
    });
    expect(await innings()).toEqual([
      expect.objectContaining({ innings_number: 1, team_id: "A" }),
    ]);
  });

  it("refuses a finished match", async () => {
    await ds.update("matches", "m1", {
      status: "completed",
      current_innings: 2,
    });
    const res = await startMatch("m1", "A", "bat");
    expect(res.error).toBe("This match has already started");
    expect(await match()).toMatchObject({
      status: "completed",
      current_innings: 2,
    });
    expect(await innings()).toEqual([]);
  });

  it("refuses a toss winner who is not playing", async () => {
    const res = await startMatch("m1", "C", "bat");
    expect(res.error).toBe("Choose the team that won the toss");
    expect((await match())?.status).toBe("scheduled");
    expect(await innings()).toEqual([]);
  });

  it("finishes a start that stopped after opening the innings", async () => {
    await ds.insert("innings", [
      { id: "i1", match_id: "m1", innings_number: 1, team_id: "A" },
    ]);
    const res = await startMatch("m1", "A", "bowl");
    expect(res.error).toBeNull();
    expect((await match())?.status).toBe("live");
    expect(await innings()).toEqual([
      expect.objectContaining({ id: "i1", innings_number: 1, team_id: "B" }),
    ]);
  });

  it("refuses a toss decision that is neither bat nor bowl", async () => {
    for (const decision of [{ a: 1 }, "field", null, ["bat"]]) {
      const res = await startMatch("m1", "A", decision as never);
      expect(res.error).toBe("Choose to bat or bowl");
    }
    expect((await match())?.status).toBe("scheduled");
    expect(await innings()).toEqual([]);
  });
});

describe("a match's other actions: what they are sent", () => {
  it("refuses a break in play that is not one", async () => {
    await ds.update("matches", "m1", { status: "live", innings_per_side: 2 });
    for (const action of [{ a: 1 }, "drinks", null]) {
      expect(await setPlayBreak("m1", action as never)).toEqual({
        success: false,
        error: "Choose lunch, tea or stumps",
      });
    }
    expect((await match())?.play_break ?? null).toBeNull();
    expect((await setPlayBreak("m1", "tea")).error).toBeNull();
    expect((await match())?.play_break).toBe("tea");
  });

  it("refuses a player of the match that is no player's id", async () => {
    for (const player of [{ a: 1 }, ["u1"], "", null]) {
      expect(await setPlayerOfTheMatch("m1", player as never)).toEqual({
        success: false,
        error: "Choose a player",
      });
    }
    expect((await match())?.player_of_the_match_id ?? null).toBeNull();
  });

  it("takes a player of the match from its two sides only, their guests too", async () => {
    await ds.insert("team_players", [
      { id: "tp1", team_id: "B", user_id: "b1" },
      { id: "tp2", team_id: "C", user_id: "c1" },
    ]);
    await ds.insert("innings", [
      {
        id: "i1",
        match_id: "m1",
        team_id: "A",
        batting: [{ user_id: "guest" }],
        bowling: [{ user_id: "bowled" }],
        fall_of_wickets: [{ fielder_id: "caught" }],
      },
      { id: "i9", match_id: "m9", team_id: "C", batting: [{ user_id: "c1" }] },
    ]);
    for (const player of ["c1", "nobody"]) {
      expect(await setPlayerOfTheMatch("m1", player)).toEqual({
        success: false,
        error: "Choose a player from one of the two sides",
      });
    }
    expect((await match())?.player_of_the_match_id ?? null).toBeNull();
    for (const player of ["b1", "guest", "bowled", "caught"]) {
      expect((await setPlayerOfTheMatch("m1", player)).error).toBeNull();
      expect((await match())?.player_of_the_match_id).toBe(player);
    }
  });
});

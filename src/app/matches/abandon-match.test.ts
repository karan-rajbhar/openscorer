/**
 * `abandonMatch` (End the match early) over the in-memory store: which
 * matches it takes, and the result it leaves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
import {
  failReads,
  failWrites,
} from "~/lib/firebase/scoring/__fixtures__/failing";
import { serverClientFor } from "~/lib/firebase/server-client";
import type { Match } from "~/lib/match-types";
import { noShowOf } from "~/lib/no-show";
import { abandonMatch } from "./mutations";

let ds: MemoryDataSource;

const lions = { id: "t1", name: "Lions", short_name: "LIO", logo_url: null };
const tigers = { id: "t2", name: "Tigers", short_name: "TIG", logo_url: null };

function matchDoc(fields: Record<string, unknown>) {
  return {
    id: "m1",
    title: "Lions vs Tigers",
    team1_id: "t1",
    team2_id: "t2",
    team1_snapshot: lions,
    team2_snapshot: tigers,
    created_by: "u1",
    match_admins: ["u1"],
    ...fields,
  };
}

beforeEach(() => {
  ds = new MemoryDataSource({ users: [{ id: "u1", full_name: "Asha" }] });
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      ({ id: "u1", email: null, phone: null, user_metadata: {} }) as AppUser,
  });
});

const stored = () => ds.getById("matches", "m1");

describe("abandonMatch", () => {
  it("refuses a match that has already finished, and keeps its result", async () => {
    const won = matchDoc({
      status: "completed",
      result_type: "win",
      winning_team_id: "t1",
      win_margin: 12,
      win_margin_type: "runs",
      result_description: "Lions won by 12 runs",
    });
    await ds.insert("matches", [won]);
    const res = await abandonMatch("m1", {
      reason: "Rain / Inclement Weather",
      resultType: "no_result",
    });
    expect(res).toEqual({
      success: false,
      error: "This match has already ended",
    });
    expect(await stored()).toMatchObject({
      status: "completed",
      result_type: "win",
      winning_team_id: "t1",
      win_margin: 12,
    });

    await ds.update("matches", "m1", { status: "abandoned" });
    expect(
      (await abandonMatch("m1", { reason: "Rain", resultType: "abandoned" }))
        .error,
    ).toBe("This match has already ended");
  });
});

describe("abandonMatch's result", () => {
  it("names the side a match is awarded to", async () => {
    await ds.insert("matches", [matchDoc({ status: "live" })]);
    expect(
      await abandonMatch("m1", {
        reason: "Match Forfeited / Walkover",
        resultType: "win",
        winningTeamId: "t2",
        notes: "Lions could not field a side",
      }),
    ).toEqual({ success: true, error: null });
    expect(await stored()).toMatchObject({
      status: "abandoned",
      result_type: "win",
      winning_team_id: "t2",
      win_margin: null,
      win_margin_type: null,
      result_description:
        "Match awarded to Tigers: Match Forfeited / Walkover. Lions could not field a side",
    });
  });

  it("refuses a win without one of the two sides", async () => {
    await ds.insert("matches", [matchDoc({ status: "live" })]);
    for (const winningTeamId of [null, "someone-else"]) {
      expect(
        (
          await abandonMatch("m1", {
            reason: "Match Forfeited / Walkover",
            resultType: "win",
            winningTeamId,
          })
        ).error,
      ).toBe("Choose the side the match is awarded to");
    }
    expect((await stored())?.status).toBe("live");
  });

  it("leaves no winner on a match with no result", async () => {
    await ds.insert("matches", [
      matchDoc({ status: "scheduled", winning_team_id: "t1" }),
    ]);
    await abandonMatch("m1", {
      reason: "Rain / Inclement Weather",
      resultType: "no_result",
    });
    expect(await stored()).toMatchObject({
      status: "abandoned",
      result_type: "no_result",
      winning_team_id: null,
      result_description: "Match abandoned: Rain / Inclement Weather",
    });
  });

  it("refuses a reason or a result that is not one", async () => {
    await ds.insert("matches", [matchDoc({ status: "live" })]);
    for (const params of [
      { reason: { a: 1 } },
      { reason: "" },
      { reason: "x".repeat(501) },
      { reason: "Rain", resultType: { a: 1 } },
      { reason: "Rain", resultType: "tie" },
      { reason: "Rain", notes: { a: 1 } },
      { reason: "Rain", notes: "x".repeat(2001) },
      null,
    ]) {
      expect(await abandonMatch("m1", params as never)).toEqual({
        success: false,
        error: expect.any(String),
      });
    }
    expect((await stored())?.status).toBe("live");
  });
});

describe("a side that did not turn up", () => {
  const league = matchDoc({
    status: "scheduled",
    tournament_id: "T",
    result_type: null,
  });
  const tigersWin = noShowOf(
    { ...league, team1: lions, team2: tigers } as unknown as Match,
    "team1",
  ).params;
  const table = () =>
    Object.fromEntries(
      ds
        .all("tournament_standings")
        .map(
          ({ team_id, matches_played, wins, losses, points, net_run_rate }) => [
            team_id,
            { matches_played, wins, losses, points, net_run_rate },
          ],
        ),
    );
  beforeEach(async () => {
    await ds.insert(
      "tournament_registrations",
      ["t1", "t2"].map((team_id) => ({
        id: `r-${team_id}`,
        tournament_id: "T",
        team_id,
        status: "confirmed",
      })),
    );
    await ds.insert("matches", [league]);
  });

  it("leaves the win to the other, in the table too, and is done when sent again", async () => {
    expect(await abandonMatch("m1", tigersWin)).toEqual({
      success: true,
      error: null,
    });
    const ended = await stored();
    expect(ended).toMatchObject({
      status: "abandoned",
      result_type: "win",
      winning_team_id: "t2",
      result_description: "Match awarded to Tigers: A side did not turn up",
    });
    const counted = {
      t1: { matches_played: 1, wins: 0, losses: 1, points: 0, net_run_rate: 0 },
      t2: { matches_played: 1, wins: 1, losses: 0, points: 2, net_run_rate: 0 },
    };
    expect(table()).toEqual(counted);
    // What an open match page follows.
    expect((await ds.getById("live_state", "m1"))?.status).toBe("abandoned");

    // The answer was lost on a weak signal.
    expect((await abandonMatch("m1", tigersWin)).error).toBeNull();
    expect(await stored()).toEqual(ended);
    expect(table()).toEqual(counted);
  });

  it("shares the points when neither came", async () => {
    const { params } = noShowOf(
      { ...league, team1: lions, team2: tigers } as unknown as Match,
      "both",
    );
    expect((await abandonMatch("m1", params)).error).toBeNull();
    expect(await stored()).toMatchObject({
      status: "abandoned",
      result_type: "no_result",
      winning_team_id: null,
      result_description: "Match abandoned: Neither side turned up",
    });
    expect(table()).toMatchObject({ t1: { points: 1 }, t2: { points: 1 } });
  });

  it("is refused once the match has begun, whatever the phone still shows", async () => {
    await ds.update("matches", "m1", { status: "live" });
    expect(await abandonMatch("m1", tigersWin)).toEqual({
      success: false,
      error: "This match has begun",
    });
    expect((await stored())?.status).toBe("live");
    // Ended early from Match tools, a match in play still is.
    const { beforeStart: _, ...early } = tigersWin;
    expect((await abandonMatch("m1", early)).error).toBeNull();
  });
});

describe("abandonMatch and the innings in play", () => {
  const innings = {
    id: "i1",
    match_id: "m1",
    team_id: "t1",
    innings_number: 1,
    total_runs: 20,
    total_wickets: 1,
    total_balls: 12,
    is_completed: false,
    batting: [],
    bowling: [],
    fall_of_wickets: [],
    partnerships: [],
  };
  const rain = { reason: "Rain", resultType: "no_result" as const };
  const open = async () => (await ds.getById("innings", "i1"))?.is_completed;

  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await ds.insert("matches", [
      matchDoc({ status: "live", current_innings: 1 }),
    ]);
    await ds.insert("innings", [innings]);
  });
  afterEach(() => vi.restoreAllMocks());

  it("closes it with the match", async () => {
    expect((await abandonMatch("m1", rain)).error).toBeNull();
    expect(await stored()).toMatchObject({ status: "abandoned" });
    expect(await open()).toBe(true);
    expect(
      (await stored())?.innings_summary as { is_completed: boolean }[],
    ).toMatchObject([{ is_completed: true, total_runs: 20 }]);
  });

  it("changes nothing when the innings cannot be read, says so, and works when tried again", async () => {
    failReads(ds, "innings", 1);
    expect(await abandonMatch("m1", rain)).toEqual({
      success: false,
      error: expect.stringMatching(/did not answer.*try again/i),
    });
    expect(await stored()).toMatchObject({ status: "live" });
    expect(await open()).toBe(false);

    expect((await abandonMatch("m1", rain)).error).toBeNull();
    expect(await stored()).toMatchObject({ status: "abandoned" });
    expect(await open()).toBe(true);
  });

  it("stays saved when only the scoreboard could not be written", async () => {
    failWrites(ds, "live_state", 1000);
    expect(await abandonMatch("m1", rain)).toEqual({
      success: true,
      error: null,
    });
    expect(await open()).toBe(true);
  });

  it("is done, not refused, when asked again, and finishes what was left", async () => {
    const outage = failWrites(ds, "live_state", 1000);
    await abandonMatch("m1", rain);
    outage.left = 0;
    const ended = await stored();
    expect(await abandonMatch("m1", rain)).toEqual({
      success: true,
      error: null,
    });
    expect(await stored()).toEqual(ended);
    expect(await ds.getById("live_state", "m1")).toMatchObject({
      status: "abandoned",
    });
    // Another result is still a no.
    expect(
      (await abandonMatch("m1", { ...rain, reason: "Bad light" })).error,
    ).toBe("This match has already ended");
  });

  it("is refused to someone who is not one of its scorers", async () => {
    await ds.update("matches", "m1", { created_by: "u9", match_admins: [] });
    expect((await abandonMatch("m1", rain)).error).toMatch(
      /Only match administrators/,
    );
    expect(await stored()).toMatchObject({ status: "live" });
  });
});

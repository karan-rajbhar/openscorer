/** `updateDlsTarget` (the DLS calculator's "Apply") over the in-memory store. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { updateDlsTarget } from "./mutations";

let ds: MemoryDataSource;
let caller = "u1";

beforeEach(() => {
  caller = "u1";
  const innings = {
    match_id: "m1",
    total_runs: 40,
    is_completed: false,
    batting: [],
    bowling: [],
    fall_of_wickets: [],
    partnerships: [],
  };
  ds = new MemoryDataSource({
    matches: [
      {
        id: "m1",
        status: "live",
        created_by: "u1",
        match_admins: [],
        current_innings: 2,
        overs_per_innings: 20,
        balls_per_over: 6,
        // Set by hand before: a DLS revision takes its place whole.
        dls_revision: {
          innings_number: 2,
          target_runs: 110,
          overs: 15,
          by_hand: true,
        },
      },
    ],
    innings: [
      { ...innings, id: "inn-2", innings_number: 2, total_balls: 36, target_runs: 110 },
      { ...innings, id: "other", match_id: "m2", innings_number: 2, total_balls: 0 },
    ],
  });
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      ({ id: caller, email: null, phone: null, user_metadata: {} }) as AppUser,
  });
});

const stored = async () => ({
  target: (await ds.getById("innings", "inn-2"))?.target_runs,
  revision: (await ds.getById("matches", "m1"))?.dls_revision,
});

describe("updateDlsTarget", () => {
  it("stores the revised target on the innings and the revision on the match", async () => {
    expect(await updateDlsTarget("m1", "inn-2", 98, 12)).toEqual({
      success: true,
      error: null,
    });
    expect(await stored()).toEqual({
      target: 98,
      revision: {
        innings_number: 2,
        target_runs: 98,
        overs: 12,
        by_hand: false,
      },
    });
    // The scoreboard shows it.
    expect(await ds.getById("live_state", "m1")).toMatchObject({
      target_runs: 98,
    });
  });

  it("refuses overs, a target or an innings that cannot be", async () => {
    const before = await stored();
    for (const [innings, target, overs, error] of [
      // 36 balls bowled: 6 overs are gone.
      ["inn-2", 60, 6, /more than the overs already bowled/],
      ["inn-2", 60, 25, /from 1 to 20/],
      ["inn-2", 60, 11.5, /from 1 to 20/],
      ["inn-2", 0, 12, /at least 1 run/],
      ["other", 60, 12, /not part of this match/],
    ] as const) {
      expect((await updateDlsTarget("m1", innings, target, overs)).error).toMatch(
        error,
      );
    }
    expect(await stored()).toEqual(before);
  });

  it("refuses someone who is not one of its scorers", async () => {
    const before = await stored();
    caller = "u2";
    expect((await updateDlsTarget("m1", "inn-2", 98, 12)).error).toBe(
      "Only match administrators can update the DLS target",
    );
    expect(await stored()).toEqual(before);
  });
});

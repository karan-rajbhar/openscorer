/**
 * A database that does not answer is not a "no": a scorer whose rights
 * could not be read is asked to try again, not told they may not score, and
 * what their phone queued waits instead of going to the "not saved" list.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
vi.mock("~/lib/push/notify", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  notifyFollowersAfter: vi.fn(),
}));
const server: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => server.client,
}));

import { POST } from "~/app/api/scoring/replay/route";
import type { AppUser } from "~/lib/firebase/auth-types";
import { failReads } from "~/lib/firebase/scoring/__fixtures__/failing";
import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
  type Step,
} from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver } from "~/lib/firebase/scoring/__fixtures__/stage2";
import { serverClientFor } from "~/lib/firebase/server-client";
import type { MatchesRow } from "~/lib/firebase/types";
import {
  enqueueAction,
  flushPendingActions,
  getDeadLetterActions,
  getPendingActions,
  type ReplayTransport,
} from "~/lib/offline-queue";
import type { ReplayResponse } from "~/lib/scoring-replay/protocol";
import {
  endInnings,
  setPlayerOfTheMatch,
  undoLastBall,
  updateDlsTarget,
} from "./mutations";

const single: Step = { kind: "ball", ball: { runs: 1 } };
const TRY_AGAIN = /did not answer.*try again/i;

/**
 * A club's tournament match whose scorer is not on its list: an admin of the
 * club, or the tournament's organiser.
 */
async function clubMatch(by: "club" | "tournament" = "club") {
  const base = syntheticTables({ club_id: "C1" } as Partial<MatchesRow>);
  const tables = {
    ...base,
    tournaments: base.tournaments!.map((t) => ({
      ...t,
      created_by: by === "tournament" ? "scorer" : "somebody",
    })),
    clubs: [{ id: "C1", name: "Club", owner_id: "somebody" }],
    club_memberships: [
      {
        id: "cm1",
        club_id: "C1",
        user_id: "scorer",
        role: by === "club" ? "admin" : "member",
        status: "active",
      },
    ],
  };
  const side = stage2Driver(tables);
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  await replay.step(single);
  server.client = serverClientFor({
    ds: side.ds,
    db: null,
    getUser: async (): Promise<AppUser> => ({
      id: "scorer",
      email: null,
      phone: null,
      user_metadata: {},
    }),
  });
  const runs = () => side.ds.all("innings")[0]!.total_runs;
  const live = () =>
    side.ds.all("live_state")[0] as unknown as {
      striker_id: string;
      non_striker_id: string;
      bowler_id: string;
    };
  return { side, runs, live };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("a scorer whose rights could not be read", () => {
  it.each(["matches", "clubs", "club_memberships", "tournaments"])(
    "is asked to try again when %s did not answer",
    async (table) => {
      const { side, runs } = await clubMatch(
        table === "tournaments" ? "tournament" : "club",
      );
      const outage = failReads(side.ds, table, 1000);
      expect((await undoLastBall("M")).error).toMatch(TRY_AGAIN);
      expect((await endInnings("M")).error).toMatch(TRY_AGAIN);
      expect((await setPlayerOfTheMatch("M", "a1")).error).toMatch(TRY_AGAIN);
      expect((await updateDlsTarget("M", "INN1", 5, 1)).error).toMatch(
        TRY_AGAIN,
      );
      outage.left = 0;
      expect(runs()).toBe(1);
      expect((await undoLastBall("M")).error).toBeNull();
      expect(runs()).toBe(0);
    },
  );

  it.each(["team_players", "innings"])(
    "is asked to try again, not told that a player is of neither side, when %s did not answer",
    async (table) => {
      const { side } = await clubMatch();
      const outage = failReads(side.ds, table, 1000);
      expect((await setPlayerOfTheMatch("M", "a1")).error).toMatch(TRY_AGAIN);
      outage.left = 0;
      expect((await setPlayerOfTheMatch("M", "a1")).error).toBeNull();
    },
  );

  it("may score when one check says yes and the other did not answer", async () => {
    const { side, runs } = await clubMatch();
    failReads(side.ds, "tournaments", 1000);
    expect((await undoLastBall("M")).error).toBeNull();
    expect(runs()).toBe(0);
  });

  it("is still refused when the answer is no", async () => {
    const { side } = await clubMatch();
    await side.ds.update("club_memberships", "cm1", { role: "member" });
    expect((await undoLastBall("M")).error).toMatch(/Only match admin/);
    expect((await undoLastBall("nowhere")).error).toMatch(/Only match admin/);
  });
});

describe("what a phone queued while the database did not answer", () => {
  const HOST = "openscorer.example.com";
  /** The phone's way to the server: the real route. */
  const send: ReplayTransport = async (batch) => {
    const res = await POST(
      new Request(`https://${HOST}/api/scoring/replay`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: HOST,
          Origin: `https://${HOST}`,
        },
        body: JSON.stringify(batch),
      }) as never,
    );
    const body = (await res.json()) as ReplayResponse & {
      error?: { code: string; message: string };
    };
    return res.ok
      ? { ok: true, response: body }
      : ({
          ok: false,
          status: res.status,
          code: body.error!.code,
          message: body.error!.message,
        } as never);
  };

  beforeEach(() => localStorage.clear());

  it("waits in order, and is saved once it answers", async () => {
    const { side, runs, live } = await clubMatch();
    const { striker_id, non_striker_id, bowler_id } = live();
    const ball = (runsScored: number) => ({
      matchId: "M",
      bowlerId: bowler_id,
      // The two as they were before the single the undo takes off.
      batsmanId: non_striker_id,
      nonStrikerId: striker_id,
      event: { runsScored },
    });
    enqueueAction("M", "undoLastBall", { matchId: "M" } as never, "a1", {
      instant: true,
    });
    enqueueAction("M", "recordBall", ball(4), "a2", { instant: true });
    enqueueAction("M", "recordBall", ball(2), "a3", { instant: true });

    // Ended by hand: the undo's rights cannot be read.
    const outage = failReads(side.ds, "matches", 1000);
    for (let i = 0; i < 5; i += 1) {
      const res = await flushPendingActions("M", send);
      expect(res).toMatchObject({ synced: 0, failed: 1 });
      expect(res.rejected).toBeUndefined();
    }
    expect(getPendingActions("M").map((a) => a.queueId)).toEqual([
      "a1",
      "a2",
      "a3",
    ]);
    expect(getDeadLetterActions("M")).toEqual([]);
    expect(runs()).toBe(1);

    outage.left = 0;
    const res = await flushPendingActions("M", send);
    expect(getDeadLetterActions("M")).toEqual([]);
    expect(getPendingActions("M")).toEqual([]);
    expect(res.synced).toBe(3);
    expect(runs()).toBe(6);
  });
});

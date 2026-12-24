/**
 * The score a scoring screen reads says which actions it holds, by the id
 * they were sent with: a screen whose reply was lost has the ball queued
 * still, and would show it a second time (`dropSaved`). Run on the real
 * server code: a plain read leaves these ids out.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
const server: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => server.client }));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { recordBall } from "./mutations";
import { getScoringState } from "./queries";

it("names the ball it holds, and keeps the ids out of the match itself", async () => {
  const seed = JSON.parse(readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8")) as Record<string, Doc[]>;
  const match = seed.matches!.find((m) => m.status === "live")!;
  const user = { id: match.created_by, email: null, phone: null, user_metadata: {} } as unknown as AppUser;
  server.client = serverClientFor({ ds: new MemoryDataSource(seed), db: null, getUser: async () => user });

  const read = async () => {
    const state = await getScoringState(match.id);
    if (!state.data) throw new Error(state.error);
    return state;
  };
  const before = await read();
  expect(before.applied ?? []).not.toContain("ball-1");
  const { bowlerId, strikerId, nonStrikerId } = before.data;
  const saved = await recordBall({
    matchId: match.id,
    bowlerId: bowlerId!,
    batsmanId: strikerId!,
    nonStrikerId: nonStrikerId!,
    event: { runsScored: 1 } as never,
    clientActionId: "ball-1",
  });
  expect(saved.error).toBeNull();

  const after = await read();
  expect(after.applied).toContain("ball-1");
  expect(JSON.stringify([saved.delta, after.data, after.base])).not.toContain("recent_client_actions");
});

it("names the newest only: every read brings them, also on a weak line", async () => {
  const seed = JSON.parse(readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8")) as Record<string, Doc[]>;
  const match = seed.matches!.find((m) => m.status === "live")!;
  const ids = (of: string) => Array.from({ length: 60 }, (_, n) => `${of}-${n}`);
  const innings = seed.innings!.find((i) => i.match_id === match.id && i.innings_number === match.current_innings)!;
  Object.assign(match, { recent_client_actions: ids("match") });
  Object.assign(innings, { recent_client_actions: ids("innings") });
  server.client = serverClientFor({ ds: new MemoryDataSource(seed), db: null, getUser: async () => null });
  const state = await getScoringState(match.id);
  if (!state.data) throw new Error(state.error);
  expect(state.applied).toHaveLength(40);
  expect(state.applied).toEqual(expect.arrayContaining(["match-59", "innings-59"]));
});

it("holds the over before the one being bowled too, so that a bowler can be changed in the middle", async () => {
  const seed = JSON.parse(readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8")) as Record<string, Doc[]>;
  const match = seed.matches!.find((m) => m.status === "live")!;
  const user = { id: match.created_by, email: null, phone: null, user_metadata: {} } as unknown as AppUser;
  server.client = serverClientFor({ ds: new MemoryDataSource(seed), db: null, getUser: async () => user });
  const state = await getScoringState(match.id);
  if (!state.data || !state.base) throw new Error(state.error ?? "no base");
  const { innings, overs } = state.base;
  const now = Math.floor((innings.total_balls ?? 0) / (Number(match.balls_per_over) || 6));
  expect(now).toBeGreaterThan(0);
  const before = overs.find((o) => o.over_number === now - 1);
  expect(before?.balls.at(-1)?.bowler_id).toBe(state.data.lastOverBowlerId);
  expect(state.data.lastOverBowlerId).toBeTruthy();
});

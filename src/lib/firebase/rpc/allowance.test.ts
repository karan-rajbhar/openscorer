import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { allowanceRefusal } from "~/lib/allowance";
import type { AppUser } from "../auth-types";
import { MemoryDataSource } from "../datasource";
import { serverClientFor } from "../server-client";
import {
  ACCOUNT_USAGE,
  BLOCKED_MESSAGE,
  DAILY_LIMITS,
  spendAllowance,
} from "./allowance";

const TODAY = new Date("2026-12-22T10:00:00Z");
const TOMORROW = new Date("2026-12-23T00:00:01Z");

afterEach(() => vi.restoreAllMocks());

describe("spendAllowance", () => {
  it("allows up to the day's limit, then says why not until tomorrow", async () => {
    const ctx = { ds: new MemoryDataSource(), db: null };
    for (let i = 0; i < DAILY_LIMITS.club; i++) {
      expect(await spendAllowance(ctx, "u1", "club", 1, TODAY)).toBeNull();
    }
    expect(await spendAllowance(ctx, "u1", "club", 1, TODAY)).toBe(
      "You have reached today's limit for new clubs. Try again tomorrow",
    );
    // Other things, other people and the next day are not affected.
    expect(await spendAllowance(ctx, "u1", "team", 1, TODAY)).toBeNull();
    expect(await spendAllowance(ctx, "u2", "club", 1, TODAY)).toBeNull();
    expect(await spendAllowance(ctx, "u1", "club", 1, TOMORROW)).toBeNull();
  });

  it("counts a list at once and takes nothing when it does not fit", async () => {
    const ds = new MemoryDataSource();
    const ctx = { ds, db: null };
    const max = DAILY_LIMITS.player;
    expect(await spendAllowance(ctx, "u1", "player", max - 1, TODAY)).toBeNull();
    expect(await spendAllowance(ctx, "u1", "player", 2, TODAY)).not.toBeNull();
    expect(await spendAllowance(ctx, "u1", "player", 1, TODAY)).toBeNull();
    expect(await ds.getById(ACCOUNT_USAGE, "u1")).toMatchObject({
      counts: { player: max },
    });
  });

  it("refuses a count that is no whole number, and takes nothing", async () => {
    const ds = new MemoryDataSource();
    const ctx = { ds, db: null };
    expect(await spendAllowance(ctx, "u1", "player", 10, TODAY)).toBeNull();
    for (const count of [-1000, 0.5, NaN, Infinity, "5", null]) {
      expect(
        await spendAllowance(ctx, "u1", "player", count as number, TODAY),
      ).toMatch(/went wrong/);
    }
    expect(await ds.getById(ACCOUNT_USAGE, "u1")).toMatchObject({
      counts: { player: 10 },
    });
  });

  it("counts from nothing where a broken count is stored", async () => {
    for (const player of [-5000, NaN, "many"]) {
      const ds = new MemoryDataSource({
        [ACCOUNT_USAGE]: [{ id: "u1", day: "2026-12-22", counts: { player } }],
      });
      await spendAllowance({ ds, db: null }, "u1", "player", 1, TODAY);
      expect(await ds.getById(ACCOUNT_USAGE, "u1")).toMatchObject({
        counts: { player: 1 },
      });
    }
  });

  it("refuses a blocked account whatever it has left", async () => {
    const ctx = {
      ds: new MemoryDataSource(),
      db: null,
      isBlocked: async (uid: string) => uid === "spammer",
    };
    expect(await spendAllowance(ctx, "spammer", "team", 1, TODAY)).toBe(
      BLOCKED_MESSAGE,
    );
    expect(await spendAllowance(ctx, "u1", "team", 1, TODAY)).toBeNull();
  });
});

describe("allowanceRefusal", () => {
  const clientFor = (user: AppUser | null, ds = new MemoryDataSource()) =>
    serverClientFor({ ds, db: null, getUser: async () => user });
  const me: AppUser = {
    id: "u1",
    email: null,
    phone: null,
    user_metadata: {},
  };

  it("counts against the signed-in account", async () => {
    const ds = new MemoryDataSource();
    expect(await allowanceRefusal(clientFor(me, ds), "match")).toBeNull();
    expect(await ds.getById(ACCOUNT_USAGE, "u1")).toMatchObject({
      counts: { match: 1 },
    });
  });

  it("never lets a player's count that is no number through", async () => {
    const ds = new MemoryDataSource();
    for (const count of [-1000, NaN]) {
      expect(
        await allowanceRefusal(clientFor(me, ds), "player", count),
      ).toMatch(/went wrong/);
    }
    expect(await ds.getById(ACCOUNT_USAGE, "u1")).toBeNull();
  });

  it("refuses a blocked account even when counting fails", async () => {
    const ds = new MemoryDataSource();
    vi.spyOn(ds, "getById").mockRejectedValue(new Error("contention"));
    const db = serverClientFor({
      ds,
      db: null,
      getUser: async () => me,
      isBlocked: async () => true,
    });
    expect(await allowanceRefusal(db, "player")).toBe(BLOCKED_MESSAGE);
  });

  it("creates nothing uncounted, but never stops a scorer's new player", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ds = new MemoryDataSource();
    vi.spyOn(ds, "getById").mockRejectedValue(new Error("unavailable"));
    expect(await allowanceRefusal(clientFor(me, ds), "player")).toBeNull();
    expect(await allowanceRefusal(clientFor(me, ds), "club")).toBe(
      "Something went wrong. Try again",
    );
    expect(log).toHaveBeenCalled();
  });
});

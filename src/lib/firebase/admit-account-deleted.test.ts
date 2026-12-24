// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => ({ getUser: vi.fn(), deleteUser: vi.fn(async (_uid: string) => undefined) }));
const kept = vi.hoisted(() => ({ ds: null as unknown, prefixes: [] as string[], later: [] as (() => Promise<unknown>)[] }));
vi.mock("server-only", () => ({}));
vi.mock("./admin", () => ({
  getAdminAuth: () => admin,
  getAdminFirestore: () => null,
  getAdminStorage: () => ({ bucket: () => ({ deleteFiles: async ({ prefix }: { prefix: string }) => void kept.prefixes.push(prefix) }) }),
}));
vi.mock("./datasource-admin", () => ({
  AdminDataSource: class {
    constructor() {
      return kept.ds as object;
    }
  },
}));
vi.mock("~/lib/after-response", () => ({ afterResponse: (_what: string, work: () => Promise<unknown>) => void kept.later.push(work) }));

import type { DecodedIdToken } from "firebase-admin/auth";
import { deleteAccountOf } from "~/lib/account-deletion";
import { admitAccount } from "./admit-account";
import { MemoryDataSource, type Doc } from "./datasource";

const HOUR = 60 * 60_000;
let now = Date.parse("2026-12-24T10:00:00.000Z");
let ds: MemoryDataSource;
const sign = (uid: string) =>
  ({ uid, email: `${uid}@mail.example`, email_verified: true, name: "Edvin Norling", auth_time: now / 1000, firebase: { sign_in_provider: "google.com" } }) as unknown as DecodedIdToken;
const answered = async () => {
  for (const work of kept.later.splice(0)) await work();
};
const users = () => ds.all("users").map((u) => [u.id, u.full_name]);
const record = (id: string): Doc | undefined => ds.all("account_deletions").find((d) => d.id === id);

beforeEach(() => {
  // A server forgets nothing between two tests: each is a day later.
  now += 24 * HOUR;
  vi.useFakeTimers({ toFake: ["Date"], now });
  admin.getUser.mockReset().mockResolvedValue({ disabled: false });
  admin.deleteUser.mockClear();
  kept.ds = ds = new MemoryDataSource({ users: [{ id: "u1", full_name: "Edvin Norling", username: "edvin" }, { id: "u2", full_name: "Mina Holt", username: "mina" }], users_private: [{ id: "u1", email: "u1@mail.example" }, { id: "u2", email: "u2@mail.example" }] });
  kept.later = [];
  kept.prefixes = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a sign-in from before the account was deleted", () => {
  it("is over, as if they had signed out, and brings nothing back", async () => {
    await deleteAccountOf("u1");
    expect(admin.deleteUser).toHaveBeenCalledWith("u1");
    expect(kept.prefixes).toEqual(["user-avatars/u1/"]);
    await answered();
    const before = [users(), ds.all("users_private")];
    // Not "blocked", though Firebase does not know the account any more.
    admin.getUser.mockRejectedValue(Object.assign(new Error("gone"), { code: "auth/user-not-found" }));
    expect(await admitAccount(sign("u1"))).toEqual({ refused: "signed_out_everywhere" });
    await answered();
    expect([users(), ds.all("users_private")]).toEqual(before);
    expect(users()).toEqual([["u1", "Former player"], ["u2", "Mina Holt"]]);
  });

  it("finishes what a server that stopped has left of it", async () => {
    admin.deleteUser.mockRejectedValueOnce(new Error("no answer"));
    await expect(deleteAccountOf("u1")).rejects.toThrow("no answer");
    kept.later = [];
    expect(await admitAccount(sign("u1"))).toEqual({ refused: "signed_out_everywhere" });
    expect(admin.deleteUser).toHaveBeenCalledTimes(1);
    await answered();
    expect(admin.deleteUser).toHaveBeenCalledTimes(2);
    expect(record("u1")).not.toHaveProperty("name");
  });
});

describe("signing in", () => {
  it("lets the server finish what is left of anybody's deletion, at most once an hour", async () => {
    await deleteAccountOf("u1");
    // It stopped as soon as it had answered.
    kept.later = [];
    const signsIn = async () => {
      expect(await admitAccount(sign("u2"))).toMatchObject({ user: { id: "u2" } });
      const asked = kept.later.length;
      await answered();
      return asked;
    };
    // Not due yet: another server may be at it.
    expect(await signsIn()).toBe(1);
    expect(record("u1")).toMatchObject({ name: "Edvin Norling" });
    vi.setSystemTime(now + 30 * 60_000);
    expect(await signsIn()).toBe(0);
    vi.setSystemTime(now + 61 * 60_000);
    expect(await signsIn()).toBe(1);
    expect(record("u1")).not.toHaveProperty("name");
    vi.setSystemTime(now + 122 * 60_000);
    expect(await signsIn()).toBe(1);
    expect(record("u1")).toEqual({ id: "u1", day: expect.any(String) as string });
  });
});

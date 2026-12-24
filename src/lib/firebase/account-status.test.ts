// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getUser = vi.fn();
const verifySessionCookie = vi.fn();
const revokeRefreshTokens = vi.fn(async (_uid: string) => undefined);
const deleteUser = vi.fn(async (_uid: string) => undefined);
vi.mock("./admin", () => ({
  getAdminAuth: () => ({ getUser, verifySessionCookie, revokeRefreshTokens, deleteUser }),
}));

import {
  deleteSignIn,
  GIVE_UP_MS,
  isAccountBlocked,
  isSessionOver,
  RECHECK_MS,
  signOutEverywhere,
} from "./account-status";
import { getUserFromSessionCookie } from "./session";

let n = 0;
let uid: string;
const failure = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  vi.useFakeTimers();
  uid = `u${++n}`;
  getUser.mockReset().mockResolvedValue({ disabled: false });
  verifySessionCookie.mockReset().mockImplementation(async () => ({ uid }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a session whose account is blocked", () => {
  it("ends within a minute of the block, and comes back when it is lifted", async () => {
    expect(await getUserFromSessionCookie("cookie")).toMatchObject({ id: uid });
    getUser.mockResolvedValue({ disabled: true });
    await vi.advanceTimersByTimeAsync(RECHECK_MS);
    expect(await getUserFromSessionCookie("cookie")).toBeNull();

    getUser.mockResolvedValue({ disabled: false });
    await vi.advanceTimersByTimeAsync(RECHECK_MS);
    expect(await getUserFromSessionCookie("cookie")).toMatchObject({ id: uid });
  });

  it("ends when the account was deleted", async () => {
    getUser.mockRejectedValue(failure("auth/user-not-found"));
    expect(await getUserFromSessionCookie("cookie")).toBeNull();
  });
});

describe("a sign-in that is deleted", () => {
  it("is over at once on this server, and gone already is as good", async () => {
    expect(await getUserFromSessionCookie("cookie")).toMatchObject({ id: uid });
    getUser.mockRejectedValue(failure("auth/user-not-found"));
    await deleteSignIn(uid);
    expect(deleteUser).toHaveBeenCalledWith(uid);
    expect(await getUserFromSessionCookie("cookie")).toBeNull();
    deleteUser.mockRejectedValueOnce(failure("auth/user-not-found"));
    await deleteSignIn(uid);
  });

  it("is still there when Firebase could not delete it", async () => {
    deleteUser.mockRejectedValueOnce(failure("auth/internal-error"));
    await expect(deleteSignIn(uid)).rejects.toThrow("auth/internal-error");
  });
});

describe("a session from before everything was signed out", () => {
  const T0 = Date.parse("2026-12-22T10:00:00Z") / 1000;
  const signedInAt = (auth_time: number) =>
    verifySessionCookie.mockImplementation(async () => ({ uid, auth_time }));
  const signedOutAt = (seconds: number) =>
    getUser.mockResolvedValue({
      disabled: false,
      tokensValidAfterTime: new Date(seconds * 1000).toUTCString(),
    });

  it("ends within a minute; one from after it goes on", async () => {
    signedInAt(T0);
    signedOutAt(T0 - 86_400);
    expect(await getUserFromSessionCookie("cookie")).toMatchObject({ id: uid });

    signedOutAt(T0 + 60);
    await vi.advanceTimersByTimeAsync(RECHECK_MS);
    expect(await getUserFromSessionCookie("cookie")).toBeNull();
    expect(await isSessionOver({ uid, auth_time: T0 })).toBe(true);

    signedInAt(T0 + 60);
    expect(await getUserFromSessionCookie("cookie")).toMatchObject({ id: uid });
    // The account itself is not blocked.
    expect(await isAccountBlocked(uid)).toBe(false);
  });

  it("ends at once on the server that was asked", async () => {
    signedInAt(T0);
    signedOutAt(T0);
    expect(await getUserFromSessionCookie("cookie")).toMatchObject({ id: uid });
    await signOutEverywhere(uid);
    expect(revokeRefreshTokens).toHaveBeenCalledWith(uid);
    signedOutAt(T0 + 1);
    expect(await getUserFromSessionCookie("cookie")).toBeNull();
  });
});

describe("isAccountBlocked", () => {
  it("asks once a minute, however many balls are scored", async () => {
    await Promise.all([isAccountBlocked(uid), isAccountBlocked(uid)]);
    await vi.advanceTimersByTimeAsync(RECHECK_MS - 1);
    await isAccountBlocked(uid);
    expect(getUser).toHaveBeenCalledTimes(1);
    // Creating something asks again, and everyone after it knows.
    getUser.mockResolvedValue({ disabled: true });
    expect(await isAccountBlocked(uid, 0)).toBe(true);
    expect(await isAccountBlocked(uid)).toBe(true);
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("lets a scorer through when Firebase fails or takes too long", async () => {
    getUser.mockRejectedValueOnce(failure("auth/internal-error"));
    expect(await isAccountBlocked(uid)).toBe(false);

    getUser.mockReturnValueOnce(new Promise(() => undefined));
    const slow = isAccountBlocked(uid, 0);
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
    expect(await slow).toBe(false);
  });

  it("keeps a block it knows of while Firebase fails", async () => {
    getUser.mockResolvedValueOnce({ disabled: true });
    expect(await isAccountBlocked(uid)).toBe(true);
    getUser.mockRejectedValue(failure("auth/internal-error"));
    await vi.advanceTimersByTimeAsync(RECHECK_MS);
    expect(await isAccountBlocked(uid)).toBe(true);
  });
});

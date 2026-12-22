// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getUser = vi.fn();
const verifySessionCookie = vi.fn();
vi.mock("./admin", () => ({
  getAdminAuth: () => ({ getUser, verifySessionCookie }),
}));

import { GIVE_UP_MS, isAccountBlocked, RECHECK_MS } from "./account-status";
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

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const as = vi.hoisted(() => ({ token: null as string | null, cookie: undefined as string | undefined }));
const admin = vi.hoisted(() => ({ getUser: vi.fn(), deleteUser: vi.fn(), verifyIdToken: vi.fn(), verifySessionCookie: vi.fn() }));
const kept = vi.hoisted(() => ({ ds: null as unknown, later: [] as (() => Promise<unknown>)[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(as.token ? { authorization: `Bearer ${as.token}` } : {}),
  cookies: async () => ({ get: () => (as.cookie ? { value: as.cookie } : undefined) }),
}));
vi.mock("~/lib/firebase/admin", () => ({
  getAdminAuth: () => admin,
  getAdminFirestore: () => null,
  getAdminStorage: () => ({ bucket: () => ({ deleteFiles: async () => undefined }) }),
}));
vi.mock("~/lib/firebase/datasource-admin", () => ({
  AdminDataSource: class {
    constructor() {
      return kept.ds as object;
    }
  },
}));
vi.mock("~/lib/after-response", () => ({ afterResponse: (_what: string, work: () => Promise<unknown>) => void kept.later.push(work) }));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { deleteOwnAccount, getRunAlone } from "./actions";

let ds: MemoryDataSource;
let person = 0;
let uid: string;
const signedIn = (id: string) => ({ uid: id, auth_time: 1, email: `${id}@mail.example`, email_verified: true, firebase: { sign_in_provider: "google.com" } });
const name = () => ds.all("users").find((u) => u.id === uid)?.full_name;
const noAccount = Object.assign(new Error("no such account"), { code: "auth/user-not-found" });

beforeEach(() => {
  uid = `u${++person}`;
  as.token = "aaa.bbb.ccc";
  as.cookie = undefined;
  kept.later = [];
  kept.ds = ds = new MemoryDataSource({
    users: [{ id: uid, full_name: "Edvin Norling", username: "edvin" }, { id: "co", full_name: "Mina Holt" }],
    users_private: [{ id: uid, email: `${uid}@mail.example` }],
    teams: [{ id: "t1", name: "Harbour XI", created_by: uid }],
  });
  admin.verifyIdToken.mockReset().mockResolvedValue(signedIn(uid));
  admin.verifySessionCookie.mockReset().mockResolvedValue(signedIn(uid));
  admin.getUser.mockReset().mockResolvedValue({ disabled: false });
  admin.deleteUser.mockReset().mockImplementation(async () => {
    admin.getUser.mockRejectedValue(noAccount);
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("deleting one's own account", () => {
  it.each(["from the app", "from the site"])("is done when it says so, %s", async (from) => {
    if (from === "from the site") [as.token, as.cookie] = [null, "the-cookie"];
    expect(await deleteOwnAccount(" Delete ")).toEqual({ success: true, error: null });
    expect([name(), admin.deleteUser.mock.calls]).toEqual(["Former player", [[uid]]]);
    expect(ds.all("users_private")).toEqual([]);
    expect(kept.later).toHaveLength(1);
  });

  it("asks for the word here too, whatever a screen let through", async () => {
    for (const typed of ["", "dele", "yes", undefined, null, 1, ["delete"]]) {
      expect(await deleteOwnAccount(typed as string)).toEqual({ success: false, error: 'Type "delete" to confirm' });
    }
    expect([name(), admin.deleteUser.mock.calls, kept.later]).toEqual(["Edvin Norling", [], []]);
  });

  it("is for nobody who is not signed in, or blocked", async () => {
    const no = { success: false, error: "Sign in again to delete your account" };
    admin.getUser.mockResolvedValue({ disabled: true });
    expect(await deleteOwnAccount("delete")).toEqual(no);
    as.token = null;
    expect(await deleteOwnAccount("delete")).toEqual(no);
    expect([name(), admin.deleteUser.mock.calls]).toEqual(["Edvin Norling", []]);
  });

  it("has been done, for whoever taps again because the answer was lost", async () => {
    await deleteOwnAccount("delete");
    expect(await deleteOwnAccount("delete")).toEqual({ success: true, error: null });
    expect(admin.deleteUser).toHaveBeenCalledTimes(1);
    // A sign-in we cannot read is nobody's.
    admin.verifyIdToken.mockRejectedValue(new Error("not one of ours"));
    expect((await deleteOwnAccount("delete")).success).toBe(false);
  });

  it("says when it did not finish, and goes on with it after the answer", async () => {
    admin.deleteUser.mockRejectedValueOnce(new Error("secret detail"));
    const said = await deleteOwnAccount("delete");
    expect(said).toEqual({ success: false, error: "We could not finish that. Tap again, or leave it to us: it goes on by itself." });
    for (const work of kept.later) await work();
    expect(admin.deleteUser).toHaveBeenCalledTimes(2);
  });

  it("promises nothing when it did not even begin", async () => {
    vi.spyOn(ds, "getById").mockRejectedValueOnce(new Error("secret detail"));
    expect(await deleteOwnAccount("delete")).toEqual({ success: false, error: "Could not delete your account. Try again." });
    for (const work of kept.later) await work();
    expect([name(), admin.deleteUser.mock.calls]).toEqual(["Edvin Norling", []]);
  });
});

it("tells only who is signed in what they run alone", async () => {
  expect(await getRunAlone()).toEqual([{ kind: "teams", id: "t1", name: "Harbour XI" }]);
  as.token = null;
  expect(await getRunAlone()).toBeNull();
});

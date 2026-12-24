// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecodedIdToken } from "firebase-admin/auth";

vi.mock("server-only", () => ({}));
const getUser = vi.fn();
const updateUser = vi.fn();
vi.mock("./admin", () => ({
  getAdminAuth: () => ({ getUser, updateUser }),
  getAdminFirestore: () => ({}),
}));
let ds: MemoryDataSource;
vi.mock("./datasource-admin", () => ({
  AdminDataSource: function AdminDataSource() {
    return ds;
  },
}));
vi.mock("~/lib/push/subscriptions", async (original) => ({ ...(await original<object>()), removeAllSubscriptions: vi.fn() }));

import { admitAccount } from "./admit-account";
import { MemoryDataSource } from "./datasource";
import { publicDownloadUrl } from "./storage";
import type { UsersRow } from "./types";

const GOOGLES = "https://lh3.googleusercontent.com/a/ACg8ocK=s96-c";
const OWN = publicDownloadUrl("user-avatars/u1/2.webp", "t");

let n = 0;
let uid: string;
/** What Google said when they signed in: in the account, and in its token. */
const token = (fields: Partial<DecodedIdToken> = {}) =>
  ({
    uid,
    email: `${uid}@example.com`,
    email_verified: true,
    name: "Asha R",
    picture: GOOGLES,
    firebase: { sign_in_provider: "google.com", identities: {} },
    ...fields,
  }) as unknown as DecodedIdToken;
const profile = (fields: Partial<UsersRow>) => {
  ds = new MemoryDataSource({
    users: [
      { id: uid, full_name: "Asha Rao", avatar_url: OWN, avatar_source: "upload", username: "asha", ...fields },
    ],
  });
};
const shown = async (fields?: Partial<DecodedIdToken>) => {
  const answer = await admitAccount(token(fields));
  return "user" in answer ? answer.user.user_metadata : answer;
};

beforeEach(() => {
  uid = `u${++n}`;
  ds = new MemoryDataSource({});
  getUser.mockReset().mockResolvedValue({ disabled: false, displayName: "Asha R", photoURL: GOOGLES });
  updateUser.mockReset().mockImplementation(async (_uid: string, to: { displayName: string; photoURL: string | null }) => {
    getUser.mockResolvedValue({ disabled: false, displayName: to.displayName, photoURL: to.photoURL ?? undefined });
  });
});

describe("who somebody is, once they are let in", () => {
  it("is their profile, and the account is brought in step with it, once", async () => {
    profile({});
    const theirs = { full_name: "Asha Rao", name: "Asha Rao", avatar_url: OWN, username: "asha" };
    expect(await shown()).toEqual(theirs);
    expect(updateUser).toHaveBeenCalledExactlyOnceWith(uid, { displayName: "Asha Rao", photoURL: OWN });
    // The token in their browser is still the old one.
    expect(await shown()).toEqual(theirs);
    expect(updateUser).toHaveBeenCalledTimes(1);
  });

  it("has no photo when they took it down, not Google's", async () => {
    profile({ avatar_url: null, avatar_source: "none" });
    expect(await shown()).toEqual({ full_name: "Asha Rao", name: "Asha Rao", username: "asha" });
    expect(updateUser).toHaveBeenCalledExactlyOnceWith(uid, { displayName: "Asha Rao", photoURL: null });
  });

  it("is what Google says for somebody new, and nothing needs mending", async () => {
    expect(await shown()).toMatchObject({ full_name: "Asha R", avatar_url: GOOGLES, username: expect.any(String) as string });
    expect(await shown()).toMatchObject({ full_name: "Asha R", avatar_url: GOOGLES });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("lets them in when the account cannot be told", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    profile({});
    updateUser.mockRejectedValue(new Error("down"));
    expect(await shown()).toMatchObject({ avatar_url: OWN });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

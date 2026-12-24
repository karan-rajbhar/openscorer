// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
const verifyIdToken = vi.fn();
vi.mock("~/lib/firebase/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/firebase/session")>()),
  verifyIdToken: (token: string) => verifyIdToken(token),
  createSessionCookie: async () => "session-cookie",
  verifySessionCookie: async (value?: string) =>
    value === "good" ? { uid: "u1", auth_time: 1 } : null,
}));
vi.mock("~/lib/firebase/admin", () => ({
  getAdminAuth: () => ({ deleteUser: vi.fn(async () => undefined) }),
  getAdminFirestore: () => ({}),
}));
const isAccountBlocked = vi.fn(async (_uid: string) => false);
const isSessionOver = vi.fn(async (_session: unknown) => false);
const signOutEverywhere = vi.fn(async (_uid: string) => undefined);
vi.mock("~/lib/firebase/account-status", () => ({
  isAccountBlocked: (uid: string) => isAccountBlocked(uid),
  isSessionOver: (session: unknown) => isSessionOver(session),
  signOutEverywhere: (uid: string) => signOutEverywhere(uid),
}));
const removeAllSubscriptions = vi.fn(async (_uid: string) => undefined);
vi.mock("~/lib/push/subscriptions", () => ({
  removeAllSubscriptions: (_ds: unknown, uid: string) =>
    removeAllSubscriptions(uid),
}));
vi.mock("~/lib/account-deletion", () => ({ finishOldDeletions: vi.fn() }));
vi.mock("~/lib/firebase/datasource-admin", () => ({
  AdminDataSource: class {
    getById = async () => ({ id: "u1" });
  },
}));
vi.mock("~/lib/firebase/derived-fields", () => ({
  derivedFieldsDataSource: (ds: unknown) => ds,
}));
vi.mock("~/lib/firebase/rpc/access", () => ({
  canSignIn: async () => true,
  acceptInvitations: async () => undefined,
}));
const ensureOwnProfile = vi.fn(async (): Promise<unknown> => undefined);
vi.mock("~/lib/firebase/rpc/profiles", () => ({
  ensureOwnProfile: () => ensureOwnProfile(),
}));

import { streamedRequest } from "~/test/streamed-request";
import { DELETE, POST } from "./route";

const URL = "http://localhost:3005/api/auth/session";
const SAME_SITE = {
  "Content-Type": "application/json",
  Origin: "http://localhost:3005",
  Host: "localhost:3005",
};

function post(body: string, headers: Record<string, string> = SAME_SITE) {
  return POST(
    new Request(URL, { method: "POST", headers, body }) as unknown as NextRequest,
  );
}

describe("POST /api/auth/session", () => {
  beforeEach(() => {
    verifyIdToken.mockReset();
    verifyIdToken.mockResolvedValue({
      uid: "u1",
      email: "a@example.com",
      email_verified: true,
    });
  });

  it("exchanges an ID token for the session cookie", async () => {
    const res = await post(JSON.stringify({ idToken: "token" }));
    expect(res.status).toBe(200);
    expect(verifyIdToken).toHaveBeenCalledWith("token");
    expect(res.cookies.get("cric_session")?.value).toBe("session-cookie");
  });

  it("says that the account is new, only when it was made just now", async () => {
    const user = expect.objectContaining({ id: "u1" }) as unknown;
    for (const [action, more] of [
      ["created", { fresh: true }],
      // Back again, or an invited player who has their matches with that.
      ["updated", {}],
      ["remapped", {}],
    ] as const) {
      ensureOwnProfile.mockResolvedValueOnce({ ok: true, action });
      const res = await post(JSON.stringify({ idToken: "token" }));
      expect(await res.json()).toEqual({ ok: true, user, ...more });
    }
    // The profile could not be made: signed in all the same.
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    ensureOwnProfile.mockRejectedValueOnce(new Error("down"));
    const res = await post(JSON.stringify({ idToken: "token" }));
    expect(await res.json()).toEqual({ ok: true, user });
  });

  it("gives a blocked account no session, though its token still verifies", async () => {
    isAccountBlocked.mockResolvedValueOnce(true);
    const res = await post(JSON.stringify({ idToken: "token" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "account_blocked" });
    expect(res.cookies.get("cric_session")).toBeUndefined();
    expect(isAccountBlocked).toHaveBeenCalledWith("u1");
  });

  it("makes no new session from a sign-in that was ended everywhere", async () => {
    isSessionOver.mockResolvedValueOnce(true);
    const res = await post(JSON.stringify({ idToken: "token" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "signed_out_everywhere" });
    expect(res.cookies.get("cric_session")).toBeUndefined();
  });

  it("stops reading a streamed body once it passes the cap", async () => {
    const { request, pulled } = streamedRequest(URL, { headers: SAME_SITE });
    expect((await POST(request)).status).toBe(413);
    expect(pulled()).toBeLessThan(40);
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it("refuses a cross-site post, which could sign the browser in as someone else", async () => {
    const body = JSON.stringify({ idToken: "token" });
    const cases: [Record<string, string>, number][] = [
      [{ ...SAME_SITE, Origin: "https://evil.example" }, 403],
      [{ "Content-Type": "application/json", Host: "localhost:3005" }, 403],
      [{ ...SAME_SITE, Origin: "null" }, 403],
      // What a cross-site form can send.
      [{ ...SAME_SITE, "Content-Type": "application/x-www-form-urlencoded" }, 415],
      [{ ...SAME_SITE, "Content-Type": "text/plain" }, 415],
    ];
    for (const [headers, status] of cases) {
      const res = await post(body, headers);
      expect(res.status).toBe(status);
      expect(res.cookies.get("cric_session")).toBeUndefined();
    }
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it("takes the forwarded host behind the hosting proxy", async () => {
    const res = await post(JSON.stringify({ idToken: "token" }), {
      "Content-Type": "application/json",
      Origin: "https://openscorer.example",
      Host: "internal:8080",
      "X-Forwarded-Host": "openscorer.example",
    });
    expect(res.status).toBe(200);
  });

  it("refuses a missing token or a body that is not JSON", async () => {
    expect((await post("{}")).status).toBe(400);
    expect((await post("{not json")).status).toBe(400);
    expect(verifyIdToken).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/auth/session", () => {
  const remove = (query = "", session = "good", headers = SAME_SITE) =>
    DELETE(
      new NextRequest(`${URL}${query}`, {
        method: "DELETE",
        headers: { ...headers, cookie: `cric_session=${session}` },
      }),
    );

  beforeEach(() => signOutEverywhere.mockReset());

  it("signs this browser out, and no other device", async () => {
    const res = await remove();
    expect(res.status).toBe(200);
    expect(res.cookies.get("cric_session")?.value).toBe("");
    expect(signOutEverywhere).not.toHaveBeenCalled();
  });

  it("signs the account out on every device when asked", async () => {
    const res = await remove("?everywhere=1");
    expect(res.status).toBe(200);
    expect(res.cookies.get("cric_session")?.value).toBe("");
    expect(signOutEverywhere).toHaveBeenCalledWith("u1");
    // A lost phone gets no more notifications either.
    expect(removeAllSubscriptions).toHaveBeenCalledWith("u1");
  });

  it("has signed them out even if their notifications could not be stopped", async () => {
    removeAllSubscriptions.mockRejectedValueOnce(new Error("down"));
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    expect((await remove("?everywhere=1")).status).toBe(200);
  });

  it("does so only for a session that is good, from this site", async () => {
    expect((await remove("?everywhere=1", "stolen")).status).toBe(401);
    isSessionOver.mockResolvedValueOnce(true);
    expect((await remove("?everywhere=1")).status).toBe(401);
    const elsewhere = { ...SAME_SITE, Origin: "https://evil.example" };
    expect((await remove("?everywhere=1", "good", elsewhere)).status).toBe(403);
    expect(signOutEverywhere).not.toHaveBeenCalled();
  });

  it("says so, and keeps this session, when the others could not be ended", async () => {
    signOutEverywhere.mockRejectedValueOnce(new Error("down"));
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    const res = await remove("?everywhere=1");
    expect(res.status).toBe(502);
    expect(res.cookies.get("cric_session")).toBeUndefined();
  });
});

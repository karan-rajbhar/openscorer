// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  getUserFromIdToken: vi.fn(),
}));
const account = vi.hoisted(() => ({
  admitAccount: vi.fn(),
  endAllSessions: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("~/lib/firebase/session", () => session);
vi.mock("~/lib/firebase/admit-account", () => account);

import { DELETE, POST } from "./route";

const request = (method: string, headers: Record<string, string> = {}) =>
  new NextRequest("http://localhost/api/app/session", { method, headers });
const signed = { authorization: "Bearer aaa.bbb.ccc" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  session.verifyIdToken.mockResolvedValue({ uid: "u1" });
  session.getUserFromIdToken.mockResolvedValue({ id: "u1" });
  account.admitAccount.mockResolvedValue({ user: { id: "u1" } });
  account.endAllSessions.mockResolvedValue(true);
});

describe("signing in from a phone app", () => {
  it("answers with who it is, and sets no cookie", async () => {
    const res = await POST(request("POST", signed));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: "u1" } });
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("says that the account is new", async () => {
    account.admitAccount.mockResolvedValue({ user: { id: "u1" }, fresh: true });
    const res = await POST(request("POST", signed));
    expect(await res.json()).toEqual({ user: { id: "u1" }, fresh: true });
  });

  it("takes a token only from the header, never a cookie", async () => {
    const res = await POST(request("POST", { cookie: "__session=aaa.bbb.ccc" }));
    expect(res.status).toBe(401);
    expect(session.verifyIdToken).not.toHaveBeenCalled();
  });

  it("refuses a token that is not valid", async () => {
    session.verifyIdToken.mockRejectedValue(new Error("expired"));
    expect((await POST(request("POST", signed))).status).toBe(401);
    expect(account.admitAccount).not.toHaveBeenCalled();
  });

  it("says why an account is refused", async () => {
    account.admitAccount.mockResolvedValue({ refused: "account_blocked" });
    const res = await POST(request("POST", signed));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "account_blocked" });
  });

  it("asks to try again when the server is at fault, not the person", async () => {
    account.admitAccount.mockRejectedValue(new Error("database down: secret"));
    const res = await POST(request("POST", signed));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("secret");
  });
});

describe("signing out on every device from a phone app", () => {
  it("ends the token's own account's sessions", async () => {
    expect((await DELETE(request("DELETE", signed))).status).toBe(200);
    expect(account.endAllSessions).toHaveBeenCalledWith("u1");
  });

  it("does nothing for nobody", async () => {
    session.getUserFromIdToken.mockResolvedValue(null);
    expect((await DELETE(request("DELETE", signed))).status).toBe(401);
    expect((await DELETE(request("DELETE"))).status).toBe(401);
    expect(account.endAllSessions).not.toHaveBeenCalled();
  });

  it("does not say it worked when it did not", async () => {
    account.endAllSessions.mockResolvedValue(false);
    expect((await DELETE(request("DELETE", signed))).status).toBe(502);
  });
});

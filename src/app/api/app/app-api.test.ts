// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const as = vi.hoisted(() => ({ token: null as string | null }));
const admin = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  getUser: vi.fn(),
  verifySessionCookie: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers(as.token ? { authorization: `Bearer ${as.token}` } : {}),
  cookies: async () => ({ get: () => ({ value: "the-cookie-of-somebody" }) }),
}));
vi.mock("~/lib/firebase/admin", () => ({
  getAdminAuth: () => admin,
  getAdminFirestore: () => ({}),
}));
vi.mock("~/app/teams/actions", () => ({
  createTeam: vi.fn(async (form: FormData) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), {
      digest: `NEXT_REDIRECT;replace;/teams/${String(form.get("name"))};307;`,
    });
  }),
  getTeams: vi.fn(async (...args: unknown[]) => ({ args })),
  createTeamQuick: vi.fn(async () => {
    throw new Error("the database fell over: secret detail");
  }),
}));

import { createServerClient } from "~/lib/firebase/server";
import { toWire } from "~/lib/app-api/wire";
import { APP_ACTIONS } from "./actions";
import { POST } from "./[area]/[name]/route";

const TOKEN = "aaa.bbb.ccc";

function call(
  area: string,
  name: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return POST(
    new NextRequest(`http://localhost/api/app/${area}/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ area, name }) },
  );
}

beforeEach(() => {
  as.token = null;
  admin.getUser.mockResolvedValue({ disabled: false });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/app/{area}/{name}", () => {
  it("passes the arguments on and answers with the result", async () => {
    const res = await call("teams", "getTeams", {
      args: toWire([{ clubId: "c1" }, undefined, 3]),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      result: { args: [{ clubId: "c1" }, null, 3] },
    });
    const { getTeams } = APP_ACTIONS.teams;
    expect(getTeams).toHaveBeenCalledWith({ clubId: "c1" }, undefined, 3);
  });

  it("carries a form, and says where the site would have gone next", async () => {
    const form = new FormData();
    form.set("name", "tigers");
    const res = await call("teams", "createTeam", { args: toWire([form]) });
    expect(await res.json()).toEqual({ redirect: "/teams/tigers" });
  });

  it("has nothing but the actions", async () => {
    for (const [area, name] of [
      ["teams", "nothing"],
      ["nowhere", "getTeams"],
      ["teams", "constructor"],
      ["__proto__", "toString"],
      ["constructor", "name"],
    ] as const) {
      expect((await call(area, name, { args: [] })).status).toBe(404);
    }
  });

  it("does not tell what went wrong inside", async () => {
    const res = await call("teams", "createTeamQuick", { args: ["x"] });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret");
  });

  it("refuses what is not a list of arguments in JSON", async () => {
    const plain = { "Content-Type": "text/plain" };
    expect((await call("teams", "getTeams", "{}", plain)).status).toBe(415);
    expect((await call("teams", "getTeams", "{nope")).status).toBe(400);
    expect((await call("teams", "getTeams", { args: "x" })).status).toBe(400);
    const badForm = { args: [{ $form: [["a", 1]] }] };
    expect((await call("teams", "getTeams", badForm)).status).toBe(400);
    const long = { args: ["x".repeat(300 * 1024)] };
    expect((await call("teams", "getTeams", long)).status).toBe(413);
  });

  it("is of no use to another site with somebody's cookie", async () => {
    const res = await call("teams", "getTeams", { args: [] }, { cookie: "a=b" });
    expect(res.status).toBe(403);
  });

  it("does not take a token it cannot read for nobody", async () => {
    const odd = { authorization: "Basic abc" };
    expect((await call("teams", "getTeams", { args: [] }, odd)).status).toBe(401);
  });
});

describe("who is asking", () => {
  const who = async () =>
    (await (await createServerClient()).auth.getUser()).data.user?.id ?? null;
  const signedInAt = Math.floor(Date.parse("2026-12-23T00:00:00Z") / 1000);

  it("is the token's user, never the cookie's", async () => {
    as.token = TOKEN;
    admin.verifyIdToken.mockResolvedValue({ uid: "u1", auth_time: signedInAt });
    expect(await who()).toBe("u1");
    expect(admin.verifySessionCookie).not.toHaveBeenCalled();
  });

  it("is nobody with a token that is not valid, even with a cookie", async () => {
    as.token = TOKEN;
    admin.verifyIdToken.mockRejectedValue(new Error("expired"));
    expect(await who()).toBeNull();
    expect(admin.verifySessionCookie).not.toHaveBeenCalled();
  });

  it("is nobody once blocked, or signed out on all devices", async () => {
    as.token = TOKEN;
    admin.verifyIdToken.mockResolvedValue({ uid: "u2", auth_time: signedInAt });
    admin.getUser.mockResolvedValue({ disabled: true });
    expect(await who()).toBeNull();
    admin.verifyIdToken.mockResolvedValue({ uid: "u3", auth_time: signedInAt });
    admin.getUser.mockResolvedValue({
      disabled: false,
      tokensValidAfterTime: "Wed, 23 Dec 2026 01:00:00 GMT",
    });
    expect(await who()).toBeNull();
  });
});

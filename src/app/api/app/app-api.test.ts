// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const as = vi.hoisted(() => ({
  token: null as string | null,
  /** Accounts with a profile already. */
  profiles: [] as string[],
}));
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
  getAdminFirestore: () => ({
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => ({ exists: name === "users" && as.profiles.includes(id) }),
      }),
    }),
  }),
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
import { NETWORK_ERROR_MESSAGE, whyNotDone } from "~/lib/network-error";
import { callAction } from "../../../../mobile/src/bridge/call-action";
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
  as.profiles = [];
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

  it("has all it takes to set an auction up and to finish it off", () => {
    // By name, as installed apps call them: these stay for good.
    for (const name of [
      "setUpAuction",
      "removeAuction",
      "resetAuctionBidding",
      "saveAuctionRules",
      "getAuctionTeamChoices",
      "setAuctionTeams",
      "inviteAuctionOwner",
      "removeAuctionOwner",
      "getPendingAuctionOwners",
      "cancelAuctionOwnerInvite",
      "addAuctionPlayers",
      "addNewAuctionPlayer",
      "addNewAuctionPlayers",
      "removeAuctionPlayer",
      "updateAuctionPlayer",
      "setAuctionPlayersCategory",
      "refreshAuctionFigures",
      "mergeAuctionPlayer",
      "getAuctionPoolCandidates",
      "placeAuctionPlayer",
      "unplaceAuctionPlayer",
      "recordAuctionTrade",
      "copyAuctionSquads",
      "setAuctionRegistrationOpen",
      "getAuctionRegistrations",
      "approveAuctionRegistration",
      "rejectAuctionRegistration",
    ]) {
      expect(APP_ACTIONS.tournaments).toHaveProperty(name);
    }
  });

  it("has all it takes to say who scores a tournament", () => {
    // By name, as installed apps call them: these stay for good.
    for (const name of [
      "getTournamentScorers",
      "addTournamentScorer",
      "removeTournamentScorer",
      "inviteTournamentScorer",
      "getInvitedTournamentScorers",
      "takeTournamentScorerInviteBack",
    ]) {
      expect(APP_ACTIONS).toHaveProperty(["tournaments", name]);
    }
  });

  it("has all it takes for sponsors and for the links of a ground's streams", () => {
    // By name, as installed apps call them: these stay for good. (A logo's
    // bytes go by `/api/app/photo/sponsor`.)
    for (const name of [
      "getSponsorLogos",
      "saveSponsorLogos",
      "deleteSponsorLogo",
      "getMatchSponsors",
      "getClubStreamChannels",
      "createStreamChannel",
      "renameStreamChannel",
      "deleteStreamChannel",
      "getStreamChannelsForMatch",
      "putMatchOnChannel",
      "getLinkCode",
    ]) {
      expect(APP_ACTIONS).toHaveProperty(["overlay", name]);
    }
    // Who runs a stream's graphics, and does not score.
    for (const name of [
      "getMatchStreamers",
      "addMatchStreamer",
      "removeMatchStreamer",
      "inviteMatchStreamer",
    ]) {
      expect(APP_ACTIONS).toHaveProperty(["matches", name]);
    }
  });

  it("has what an app asks about the terms, by names that stay", () => {
    for (const name of ["getAcceptedTerms", "acceptTerms"]) {
      expect(APP_ACTIONS).toHaveProperty(["terms", name]);
    }
  });

  it("has all it takes to delete one's account", () => {
    // By name, as installed apps call them: these stay for good.
    for (const name of ["getRunAlone", "deleteOwnAccount"]) {
      expect(APP_ACTIONS).toHaveProperty(["account", name]);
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

  it("has all it takes to report something and to block somebody", () => {
    // By name, as installed apps call them: these stay for good.
    for (const name of ["sendReport", "addToReport", "reportsWaiting", "readReports", "actOnReport"]) {
      expect(APP_ACTIONS).toHaveProperty(["reports", name]);
    }
    for (const name of ["getMyBlocks", "getBlockedPeople", "setBlocked"]) {
      expect(APP_ACTIONS).toHaveProperty(["blocked", name]);
    }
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

describe("an app that asks for what was not done", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** What it says of it, once the server has answered like this. */
  const said = (answer: () => Promise<Response>) => {
    vi.stubGlobal("fetch", answer);
    return callAction("teams", "newToday")().then(() => "done", whyNotDone);
  };

  // On the day of a release the app is there some minutes before the site.
  it("says that the server does not know it yet, when the app is the newer of the two", async () => {
    const notYet = "The server does not know this yet. Try again in a few minutes.";
    expect(await said(() => call("teams", "newToday", { args: [] }))).toBe(notYet);
    // A site from before it had this route.
    expect(await said(async () => new Response("<html>", { status: 404 }))).toBe(notYet);
  });

  it("speaks of the connection for all else", async () => {
    expect(await said(() => Promise.reject(new TypeError("Network request failed")))).toBe(NETWORK_ERROR_MESSAGE);
    expect(await said(() => call("teams", "createTeamQuick", { args: [] }))).toBe(NETWORK_ERROR_MESSAGE);
    expect(whyNotDone("a team called: unknown_action")).toBe(NETWORK_ERROR_MESSAGE);
  });
});

describe("who is asking", () => {
  const who = async () =>
    (await (await createServerClient()).auth.getUser()).data.user?.id ?? null;
  const signedInAt = Math.floor(Date.parse("2026-12-23T00:00:00Z") / 1000);
  const google = {
    auth_time: signedInAt,
    email: "someone@example.com",
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
  };

  it("is the token's user, never the cookie's", async () => {
    as.token = TOKEN;
    admin.verifyIdToken.mockResolvedValue({ uid: "u1", ...google });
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
    admin.verifyIdToken.mockResolvedValue({ uid: "u2", ...google });
    admin.getUser.mockResolvedValue({ disabled: true });
    expect(await who()).toBeNull();
    admin.verifyIdToken.mockResolvedValue({ uid: "u3", ...google });
    admin.getUser.mockResolvedValue({
      disabled: false,
      tokensValidAfterTime: "Wed, 23 Dec 2026 01:00:00 GMT",
    });
    expect(await who()).toBeNull();
  });

  it("is nobody with an account the sign-in would have refused", async () => {
    as.token = TOKEN;
    // The web key is public: such accounts are made without the app.
    for (const [uid, token] of [
      ["p1", { ...google, firebase: { sign_in_provider: "password" } }],
      ["p2", { ...google, firebase: { sign_in_provider: "anonymous" }, email: undefined }],
      ["p3", { ...google, email_verified: false }],
    ] as const) {
      admin.verifyIdToken.mockResolvedValue({ uid, ...token });
      expect(await who()).toBeNull();
    }
    // One with a profile is let in however it signed in, as by the sign-in.
    as.profiles = ["p1"];
    admin.verifyIdToken.mockResolvedValue({
      uid: "p1",
      ...google,
      firebase: { sign_in_provider: "password" },
    });
    expect(await who()).toBe("p1");
  });
});

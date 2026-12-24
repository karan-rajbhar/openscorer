// @vitest-environment node
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SITE_URL } from "../../../mobile/src/bridge/env";
import { isOurFault } from "../../../mobile/src/ui/load-state";
import {
  COMMAND_TIMEOUT_MS,
  sendAuctionCommand,
} from "~/components/auction/send-command";
import { isSameOrigin } from "~/lib/api-request";

// In a variable, or the phone's types would come along and change the site's.
const GLOBALS = "../../../mobile/src/bridge/globals";

/** Who is signed in, and how they come by their token. */
const who = vi.hoisted(() => ({
  user: null as { getIdToken: () => Promise<string> } | null,
}));
vi.mock("~/lib/firebase/client", () => ({
  getFirebaseAuth: () => ({ currentUser: who.user }),
}));
vi.mock("../../../mobile/src/bridge/firebase-app", () => ({}));
vi.mock("../../../mobile/node_modules/react-native", () => ({
  AppState: { addEventListener: () => undefined },
}));
vi.mock("../../../mobile/node_modules/expo-network", () => ({
  addNetworkStateListener: () => undefined,
  getNetworkStateAsync: async () => ({ isConnected: true }),
}));
vi.mock(
  "../../../mobile/node_modules/expo-sqlite/localStorage/install",
  () => ({}),
);

/** What the phone's own fetch was given. */
let out: { url: string; init: RequestInit }[] = [];
/** How the server answers. */
let answer: (init: RequestInit) => Promise<Response>;

const after = (ms: number) => new Promise((done) => setTimeout(done, ms));
const signedIn = (getIdToken: () => Promise<string>) => {
  who.user = { getIdToken };
};
/** With a limit of `ms`, set as everybody here sets it. */
const within = (ms: number) => {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ms);
  return fetch("/api/players/mine", { signal: stop.signal });
};
/** How a request ended, and after how long; empty while it has not. */
const endOf = (request: Promise<unknown>) => {
  const end: { error?: Error; at?: number } = {};
  const from = Date.now();
  request.then(
    () => (end.at = Date.now() - from),
    (error: Error) => Object.assign(end, { error, at: Date.now() - from }),
  );
  return end;
};

beforeEach(async () => {
  vi.useFakeTimers();
  who.user = null;
  out = [];
  answer = async () => new Response(JSON.stringify({ ok: true }));
  vi.resetModules();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    out.push({ url, init });
    return answer(init);
  });
  await import(GLOBALS);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a request of the phone app to the site", () => {
  it("goes there with its own headers and the person's token", async () => {
    signedIn(async () => "of today");
    const { signal } = new AbortController();
    await fetch("/api/players/mine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      signal,
    });
    expect(out).toEqual([
      {
        url: `${SITE_URL}/api/players/mine`,
        init: {
          method: "POST",
          credentials: "omit",
          headers: {
            "content-type": "application/json",
            Origin: SITE_URL,
            Authorization: "Bearer of today",
          },
          signal,
        },
      },
    ]);
  });

  it("waits for a token that is being renewed, with a limit and without", async () => {
    signedIn(() => after(50_000).then(() => "renewed"));
    const requests = [fetch("/api/players/mine"), within(60_000)];
    await vi.advanceTimersByTimeAsync(49_000);
    expect(out).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    await Promise.all(requests);
    expect(out.map(({ init }) => init.headers)).toEqual([
      { Authorization: "Bearer renewed" },
      { Authorization: "Bearer renewed" },
    ]);
  });

  it("goes at once and without one for who is signed out", async () => {
    await Promise.all([fetch("/api/players/mine"), within(8_000)]);
    expect(out.map(({ init }) => init.headers)).toEqual([{}, {}]);
  });

  it("ends at its limit when the token does not come, and nothing goes out", async () => {
    signedIn(() => new Promise(() => undefined));
    const end = endOf(within(8_000));
    await vi.advanceTimersByTimeAsync(7_999);
    expect(end).toEqual({});
    await vi.advanceTimersByTimeAsync(1);
    expect(end.at).toBe(8_000);
    expect(out).toEqual([]);
    // The pages say that it is the connection, and report nothing.
    expect(isOurFault(end.error)).toBe(false);
  });

  it("ends as the phone says it once it is out", async () => {
    signedIn(async () => "of today");
    const cut = new Error("fetch failed: Canceled");
    answer = ({ signal }) =>
      new Promise((_, reject) =>
        signal?.addEventListener("abort", () => reject(cut)),
      );
    const end = endOf(within(8_000));
    await vi.advanceTimersByTimeAsync(8_000);
    expect(end).toEqual({ error: cut, at: 8_000 });
    expect(out).toHaveLength(1);
  });
});

describe("who a request of the phone app says it is", () => {
  it("says where it comes from when it sends something, as a page of the site does", async () => {
    const init = { method: "POST", body: "{}" };
    await fetch("/api/auction/register", init);
    expect(out).toEqual([
      {
        url: `${SITE_URL}/api/auction/register`,
        init: { ...init, credentials: "omit", headers: { Origin: SITE_URL } },
      },
    ]);
    // What a route asks that takes a word from somebody signed out.
    const [{ url, init: sent }] = out as [(typeof out)[0]];
    const arrives = new Request(url, {
      ...sent,
      headers: { ...sent.headers, Host: new URL(SITE_URL).host },
    });
    expect(isSameOrigin(arrives as NextRequest)).toBe(true);
  });

  it("gives a token, and the site's own address, to nobody but the site", async () => {
    signedIn(async () => "of today");
    await fetch("https://example.com/api/players/mine", { method: "POST" });
    expect(out).toEqual([
      {
        url: "https://example.com/api/players/mine",
        init: { method: "POST" },
      },
    ]);
  });
});

describe("a bid while the token is being renewed on a weak signal", () => {
  const bid = () =>
    sendAuctionCommand("t1", { type: "bid", team_id: "ta", amount: 500 }, 3);

  it("goes out once, with the try that gets a token", async () => {
    let renewals = 0;
    signedIn(() =>
      (renewals += 1) === 1
        ? new Promise(() => undefined)
        : Promise.resolve("renewed"),
    );
    const end = endOf(bid());
    await vi.advanceTimersByTimeAsync(COMMAND_TIMEOUT_MS + 400);
    expect(end).toEqual({ at: COMMAND_TIMEOUT_MS + 400 });
    expect(out).toHaveLength(1);
  });

  it("is given up as soon as any other that nobody answers", async () => {
    signedIn(() => new Promise(() => undefined));
    let end: unknown = null;
    void bid().then((result) => (end = result));
    await vi.advanceTimersByTimeAsync(3 * COMMAND_TIMEOUT_MS + 1_200);
    expect(end).toMatchObject({ ok: false, code: "no_connection" });
    expect(out).toEqual([]);
  });
});

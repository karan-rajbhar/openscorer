import { afterEach, describe, expect, it, vi } from "vitest";
import { callAction } from "../../../mobile/src/bridge/call-action";
import { isOurFault, loadState, retryEvery, whyFailed } from "../../../mobile/src/ui/load-state";

const failed = (error: unknown) => ({ data: undefined, status: "error" as const, errorUpdateCount: 1, error });

afterEach(() => vi.unstubAllGlobals());

describe("what a page of the phone app says when it has nothing to show", () => {
  it("blames the connection only when it was the connection", () => {
    for (const error of [
      new TypeError("Network request failed"),
      new Error("Aborted"),
      Object.assign(new Error("Failed to get document because the client is offline."), { code: "unavailable" }),
      // A ground's Wi-Fi that carries nothing: the site's client throws this, and its code is lost on the way.
      new Error("Could not reach the server"),
      // The line went dead in the middle of it, in the words of Android and of an iPhone.
      new Error("fetch failed: java.io.IOException: unexpected end of stream on https://openscorer.test/..."),
      new Error("fetch failed: java.net.UnknownHostException: Unable to resolve host \"openscorer.test\": No address associated with hostname"),
      new Error("fetch failed: Could not connect to the server."),
      // Who is signed in, asked as the app starts (`bridge/admit`).
      Object.assign(new Error("app/unreachable"), { code: "app/unreachable" }),
    ]) {
      expect(whyFailed(error), error.message).toMatch(/connection/i);
      expect(isOurFault(error), error.message).toBe(false);
    }
  });

  it("blames the connection too when it went in the middle of an answer", async () => {
    const cut = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('{"result":[{"id":"a"'));
        c.error(new Error("unexpected end of stream"));
      },
    });
    vi.stubGlobal("fetch", async () => new Response(cut, { status: 200 }));
    const error: unknown = await callAction("clubs", "getClubMembers")("c1").catch((e: unknown) => e);
    expect(whyFailed(error)).toMatch(/connection and/i);
    vi.stubGlobal("fetch", async () => new Response("<h1>Bad gateway</h1>", { status: 502 }));
    expect(isOurFault(await callAction("clubs", "getClubMembers")("c1").catch((e: unknown) => e))).toBe(true);
  });

  it("owns up to what is wrong on our side", () => {
    // What a tournament said to everyone while its index was missing.
    const error = new Error("The query requires an index. You can create it here: https://example.test");
    expect(whyFailed(error)).toBe("This is a mistake on our side, not your connection. Try again in a while.");
    expect(isOurFault(error)).toBe(true);
    expect(isOurFault(new Error("clubs/getClubMembers: HTTP 500"))).toBe(true);
  });

  it("takes no blame while it does not know: an error is gone each time the page tries again by itself", () => {
    expect(isOurFault(null)).toBe(false);
    expect(whyFailed(undefined)).toBe("Check your connection and try again.");
  });

  it("without signal it is the connection, whatever the error says", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(whyFailed(new Error("internal"))).toMatch(/connection/i);
    expect(isOurFault(new Error("internal"))).toBe(false);
  });

  it("says so when it waits for a connection, instead of pulsing in silence", () => {
    const waiting = { data: undefined, status: "pending" as const, errorUpdateCount: 0, error: null };
    expect(loadState({ ...waiting, fetchStatus: "fetching" })).toBe("loading");
    expect(loadState({ ...waiting, fetchStatus: "paused" })).toBe("failed");
    // It goes on by itself once there is one.
    expect(retryEvery({ ...waiting, fetchStatus: "paused" })).toBe(false);
    expect(loadState({ ...waiting, data: [], status: "success", fetchStatus: "paused" })).toBe("ready");
  });

  it("says that a deleted match does not exist, and stops asking for it", () => {
    for (const words of ["Match not found", "Invalid match ID", "JSON object requested, multiple (or no) rows returned"]) {
      expect(loadState(failed(new Error(words))), words).toBe("missing");
      expect(retryEvery(failed(new Error(words))), words).toBe(false);
      expect(isOurFault(new Error(words)), words).toBe(false);
    }
    expect(loadState(failed(new Error("HTTP 500")))).toBe("failed");
    expect(retryEvery(failed(new Error("HTTP 500")))).toBe(5_000);
  });
});

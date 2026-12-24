import { afterEach, describe, expect, it, vi } from "vitest";
import { admit } from "../../../mobile/src/bridge/admit";
import { toAuthError } from "~/lib/firebase/auth-types";

/** What the app's sign-in screen would say. */
async function said(): Promise<string | null> {
  try {
    await admit();
    return null;
  } catch (err) {
    return toAuthError(err).message;
  }
}

const answers = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );

describe("the phone app's sign-in, once Google has said yes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("says nothing when the server lets the person in", async () => {
    answers(200, { ok: true });
    expect(await said()).toBeNull();
  });

  it("tells who was never here before", async () => {
    answers(200, { user: { id: "u1" }, fresh: true });
    expect(await admit()).toEqual({ user: { id: "u1" }, fresh: true });
    // Also a server that is older than the app, which does not say.
    answers(200, { user: { id: "u1" } });
    expect(await admit()).toEqual({ user: { id: "u1" }, fresh: false });
  });

  it("says in plain words that the site cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError(
          "fetch failed: javax.net.ssl.SSLHandshakeException: connection closed",
        );
      }),
    );
    expect(await said()).toBe(
      "OpenScorer cannot be reached right now. Check your connection and try again in a moment.",
    );
  });

  it("says so too when nothing comes at all: the phone itself would wait for ever", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      (_path: string, { signal }: RequestInit) =>
        new Promise((_, gone) => signal?.addEventListener("abort", () => gone(new Error("fetch failed: The operation was aborted.")))),
    );
    let words: string | null | undefined;
    void said().then((w) => (words = w));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(words).toMatch(/cannot be reached/);
  });

  it("asks to try again when the server fails, without a code on screen", async () => {
    answers(500, { error: "unavailable" });
    expect(await said()).toBe("Sign-in didn't finish. Please try again.");
    answers(502, "<html>");
    expect(await said()).toBe("Sign-in didn't finish. Please try again.");
  });

  it("keeps the server's reasons to refuse somebody", async () => {
    answers(403, { error: "account_blocked" });
    expect(await said()).toBe("This account has been blocked.");
  });
});

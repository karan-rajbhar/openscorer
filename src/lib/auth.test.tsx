import { act, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const firebaseAuth = vi.hoisted(() => ({
  getRedirectResult: vi.fn(),
  onIdTokenChanged: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("firebase/auth", () => {
  class GoogleAuthProvider {
    params: Record<string, string> = {};
    setCustomParameters(params: Record<string, string>) {
      this.params = params;
    }
  }
  return { ...firebaseAuth, GoogleAuthProvider };
});

const removeDevicePush = vi.fn(async () => undefined);
vi.mock("~/lib/push/client", () => ({
  removeDevicePush: () => removeDevicePush(),
}));

const auth = { name: "auth" };
vi.mock("~/lib/firebase/client", () => ({
  getFirebaseAuth: () => auth,
  toAppUser: (u: { uid: string; photoURL?: string }) => ({
    id: u.uid,
    email: null,
    phone: null,
    user_metadata: u.photoURL ? { avatar_url: u.photoURL } : {},
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { isNewAccount } from "~/lib/claims/on-device";
import { useAccepted } from "~/lib/legal/accepted";
import { TERMS_VERSION } from "~/lib/legal/text";
import {
  AuthProvider,
  shouldFallbackToRedirect,
  useAuth,
} from "./auth";

const googleUser = {
  uid: "u1",
  getIdToken: () => Promise.resolve("id-token"),
};

let ctx: ReturnType<typeof useAuth>;
function Probe() {
  const value = useAuth();
  useEffect(() => {
    ctx = value;
  });
  return (
    <div>
      <span data-testid="user">{value.user?.id ?? "none"}</span>
      <span data-testid="redirect-error">
        {value.redirectError?.code ?? ""}
      </span>
    </div>
  );
}

function renderSeeded(initialUser: { id: string }) {
  return render(
    <AuthProvider
      initialUser={{
        id: initialUser.id,
        email: null,
        phone: null,
        user_metadata: {},
      }}
    >
      <Probe />
    </AuthProvider>,
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  firebaseAuth.onIdTokenChanged.mockReturnValue(() => undefined);
  firebaseAuth.signOut.mockResolvedValue(undefined);
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});

function sessionPosts() {
  return fetchMock.mock.calls.filter(
    ([url, init]) =>
      url === "/api/auth/session" && (init as RequestInit)?.method === "POST",
  );
}

function tokenListener() {
  return firebaseAuth.onIdTokenChanged.mock.calls[0]![1] as (
    u: unknown,
  ) => Promise<void>;
}

function emitUser(user: unknown) {
  return act(async () => {
    await tokenListener()(user);
  });
}

describe("shouldFallbackToRedirect", () => {
  it("falls back only when the browser cannot show the popup", () => {
    expect(shouldFallbackToRedirect({ code: "auth/popup-blocked" })).toBe(true);
    expect(
      shouldFallbackToRedirect({
        code: "auth/operation-not-supported-in-this-environment",
      }),
    ).toBe(true);
    expect(
      shouldFallbackToRedirect({ code: "auth/popup-closed-by-user" }),
    ).toBe(false);
    expect(shouldFallbackToRedirect({ code: "app/email-not-verified" })).toBe(false);
    expect(shouldFallbackToRedirect(new Error("boom"))).toBe(false);
  });
});

describe("an account's first time here", () => {
  const signInAnswered = async (body: BodyInit | null) => {
    fetchMock.mockResolvedValue(new Response(body, { status: 200 }));
    firebaseAuth.signInWithPopup.mockResolvedValue({ user: googleUser });
    renderProvider();
    let result: Awaited<ReturnType<typeof ctx.signInWithGoogle>> | undefined;
    await act(async () => {
      result = await ctx.signInWithGoogle();
    });
    return result;
  };
  beforeEach(() => localStorage.clear());

  it("is remembered, for 'Is one of these you?'", async () => {
    await signInAnswered(JSON.stringify({ ok: true, fresh: true }));
    expect(isNewAccount("u1")).toBe(true);
  });

  it.each([
    ["one that was here before", JSON.stringify({ ok: true })],
    ["an answer that cannot be read", "<html>"],
  ])("is not noted for %s, and signing in works", async (_, body) => {
    expect(await signInAnswered(body)).toEqual({ error: null });
    expect(isNewAccount("u1")).toBe(false);
  });
});

describe("accepting the terms by signing in, as the line under the button says", () => {
  const theirs = () => {
    const { uid, version } = useAccepted.getState();
    return { uid, version };
  };
  const yes = { uid: "u1", version: TERMS_VERSION };
  const nothing = { uid: null, version: 0 };
  beforeEach(() => useAccepted.setState(useAccepted.getInitialState(), true));

  it("counts before the page knows who signed in, so nobody is asked as well", async () => {
    let known: object | null = null;
    fetchMock.mockImplementation(async () => {
      known = theirs();
      return new Response(null, { status: 200 });
    });
    firebaseAuth.signInWithPopup.mockResolvedValue({ user: googleUser });
    renderProvider();
    await act(async () => {
      await ctx.signInWithGoogle();
    });
    expect(known).toEqual(yes);
  });

  it("counts for who comes back from Google's page", async () => {
    sessionStorage.setItem("cric_google_redirect", "1");
    firebaseAuth.getRedirectResult.mockResolvedValue({ user: googleUser });
    await act(async () => {
      renderProvider();
    });
    expect(theirs()).toEqual(yes);
  });

  it("is not taken from who was signed in already, nor from who closed Google's window", async () => {
    renderProvider();
    await emitUser(googleUser);
    expect(theirs()).toEqual(nothing);
    firebaseAuth.signInWithPopup.mockRejectedValue({
      code: "auth/popup-closed-by-user",
    });
    await act(async () => {
      await ctx.signInWithGoogle();
    });
    expect(theirs()).toEqual(nothing);
  });
});

describe("signInWithGoogle", () => {
  it("signs in with a popup, passing the login hint", async () => {
    firebaseAuth.signInWithPopup.mockResolvedValue({ user: googleUser });
    renderProvider();

    let result: Awaited<ReturnType<typeof ctx.signInWithGoogle>> | undefined;
    await act(async () => {
      result = await ctx.signInWithGoogle("a@b.com");
    });

    expect(result).toEqual({ error: null });
    const [, provider] = firebaseAuth.signInWithPopup.mock.calls[0]!;
    expect(provider.params).toEqual({
      prompt: "select_account",
      login_hint: "a@b.com",
    });
    expect(sessionPosts()).toHaveLength(1);
    expect(firebaseAuth.signInWithRedirect).not.toHaveBeenCalled();
    expect(screen.getByTestId("user").textContent).toBe("u1");
  });

  it("sends one session request when the token listener sees the same sign-in", async () => {
    let answer: (r: Response) => void = () => undefined;
    fetchMock.mockImplementation(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    firebaseAuth.signInWithPopup.mockResolvedValue({ user: googleUser });
    renderProvider();
    const listener = firebaseAuth.onIdTokenChanged.mock.calls[0]![1] as (
      u: unknown,
    ) => Promise<void>;

    let signIn: Promise<unknown> = Promise.resolve();
    let emitted: Promise<void> = Promise.resolve();
    await act(async () => {
      // Firebase announces the new user while the popup's result is handled.
      signIn = ctx.signInWithGoogle();
      emitted = listener(googleUser);
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(sessionPosts()).toHaveLength(1);
    await act(async () => {
      answer(new Response(null, { status: 200 }));
      await Promise.all([signIn, emitted]);
    });
    expect(sessionPosts()).toHaveLength(1);
    expect(screen.getByTestId("user").textContent).toBe("u1");
  });

  it("falls back to a redirect when the popup is blocked", async () => {
    firebaseAuth.signInWithPopup.mockRejectedValue({
      code: "auth/popup-blocked",
    });
    firebaseAuth.signInWithRedirect.mockResolvedValue(undefined);
    renderProvider();

    let result: Awaited<ReturnType<typeof ctx.signInWithGoogle>> | undefined;
    await act(async () => {
      result = await ctx.signInWithGoogle("a@b.com");
    });

    expect(result).toEqual({ error: null });
    expect(firebaseAuth.signInWithRedirect).toHaveBeenCalledTimes(1);
    const [redirectAuth, provider] =
      firebaseAuth.signInWithRedirect.mock.calls[0]!;
    expect(redirectAuth).toBe(auth);
    expect(provider.params.login_hint).toBe("a@b.com");
    expect(sessionStorage.getItem("cric_google_redirect")).toBe("1");
  });

  it("does not redirect when the user closes the popup", async () => {
    firebaseAuth.signInWithPopup.mockRejectedValue({
      code: "auth/popup-closed-by-user",
    });
    renderProvider();

    let result: Awaited<ReturnType<typeof ctx.signInWithGoogle>> | undefined;
    await act(async () => {
      result = await ctx.signInWithGoogle();
    });

    expect(result?.error?.code).toBe("auth/popup-closed-by-user");
    expect(firebaseAuth.signInWithRedirect).not.toHaveBeenCalled();
  });

  it("stays in this tab on a touch device, keeping the login hint", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(pointer: coarse)",
    }));
    renderProvider();

    await act(async () => {
      await ctx.signInWithGoogle("a@b.com");
    });

    expect(firebaseAuth.signInWithPopup).not.toHaveBeenCalled();
    const [, provider] = firebaseAuth.signInWithRedirect.mock.calls[0]!;
    expect(provider.params.login_hint).toBe("a@b.com");
    expect(sessionStorage.getItem("cric_google_redirect")).toBe("1");
  });

  it("stays in this tab on the try after a popup came back without a result", async () => {
    firebaseAuth.signInWithPopup.mockRejectedValue({
      code: "auth/popup-closed-by-user",
    });
    renderProvider();

    await act(async () => {
      await ctx.signInWithGoogle();
    });
    await act(async () => {
      await ctx.signInWithGoogle();
    });

    expect(firebaseAuth.signInWithPopup).toHaveBeenCalledTimes(1);
    expect(firebaseAuth.signInWithRedirect).toHaveBeenCalledTimes(1);
  });

  it("does not leave the popup for any other failure", async () => {
    firebaseAuth.signInWithPopup.mockRejectedValue({
      code: "auth/network-request-failed",
    });
    renderProvider();

    await act(async () => {
      await ctx.signInWithGoogle();
    });
    await act(async () => {
      await ctx.signInWithGoogle();
    });

    expect(firebaseAuth.signInWithPopup).toHaveBeenCalledTimes(2);
    expect(firebaseAuth.signInWithRedirect).not.toHaveBeenCalled();
  });

  it("reports a failed redirect start and clears the pending marker", async () => {
    firebaseAuth.signInWithPopup.mockRejectedValue({
      code: "auth/popup-blocked",
    });
    firebaseAuth.signInWithRedirect.mockRejectedValue({
      code: "auth/network-request-failed",
    });
    renderProvider();

    let result: Awaited<ReturnType<typeof ctx.signInWithGoogle>> | undefined;
    await act(async () => {
      result = await ctx.signInWithGoogle();
    });

    expect(result?.error?.code).toBe("auth/network-request-failed");
    expect(sessionStorage.getItem("cric_google_redirect")).toBeNull();
  });
});

describe("redirect result on load", () => {
  it("creates the server session for the returning user", async () => {
    sessionStorage.setItem("cric_google_redirect", "1");
    firebaseAuth.getRedirectResult.mockResolvedValue({ user: googleUser });
    renderProvider();

    await waitFor(() =>
      expect(screen.getByTestId("user").textContent).toBe("u1"),
    );
    expect(firebaseAuth.getRedirectResult).toHaveBeenCalledWith(auth);
    expect(sessionPosts()).toHaveLength(1);
    expect(JSON.parse(sessionPosts()[0]![1].body as string)).toEqual({
      idToken: "id-token",
    });
    expect(sessionStorage.getItem("cric_google_redirect")).toBeNull();
  });

  it("signs out refused accounts and exposes the error", async () => {
    sessionStorage.setItem("cric_google_redirect", "1");
    firebaseAuth.getRedirectResult.mockResolvedValue({ user: googleUser });
    fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderProvider();

    await waitFor(() =>
      expect(screen.getByTestId("redirect-error").textContent).toBe(
        "app/email-not-verified",
      ),
    );
    expect(firebaseAuth.signOut).toHaveBeenCalledWith(auth);
    expect(screen.getByTestId("user").textContent).toBe("none");
  });

  it("signs a blocked account out and says why", async () => {
    sessionStorage.setItem("cric_google_redirect", "1");
    firebaseAuth.getRedirectResult.mockResolvedValue({ user: googleUser });
    fetchMock.mockResolvedValue(
      Response.json({ error: "account_blocked" }, { status: 403 }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderProvider();

    await waitFor(() =>
      expect(screen.getByTestId("redirect-error").textContent).toBe(
        "auth/user-disabled",
      ),
    );
    expect(firebaseAuth.signOut).toHaveBeenCalledWith(auth);
    expect(screen.getByTestId("user").textContent).toBe("none");
  });

  it("skips the redirect check when no redirect is pending", () => {
    renderProvider();
    expect(firebaseAuth.getRedirectResult).not.toHaveBeenCalled();
  });
});

describe("the name and photo shown", () => {
  const account = { ...googleUser, photoURL: "googles.jpg" };
  const says = (avatar_url: string) =>
    Response.json({
      ok: true,
      user: { id: "u1", email: null, phone: null, user_metadata: { avatar_url } },
    });
  const photo = () => ctx.user?.user_metadata.avatar_url;
  afterEach(() => {
    document.cookie = "cric_session_hint=; max-age=0";
    delete (auth as { currentUser?: unknown }).currentUser;
  });

  it("are the profile's, also when the account in this browser speaks again", async () => {
    fetchMock.mockImplementation(async () => says("own.webp"));
    renderProvider();
    await emitUser(account);
    expect(photo()).toBe("own.webp");
    // Every hour, with a new token: nothing is asked, nothing changes.
    await emitUser(account);
    expect(photo()).toBe("own.webp");
    expect(sessionPosts()).toHaveLength(1);
  });

  it("are the account's until the server has said", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderProvider();
    await emitUser(account);
    expect(photo()).toBe("googles.jpg");
  });

  it("change when a slow answer comes at last, unless they left meanwhile", async () => {
    vi.useFakeTimers();
    try {
      for (const leaves of [false, true]) {
        document.cookie = "cric_session_hint=1";
        let answer: (r: Response) => void = () => undefined;
        fetchMock.mockImplementation(() => new Promise<Response>((r) => (answer = r)));
        firebaseAuth.onIdTokenChanged.mockClear();
        const { unmount } = renderProvider();
        void tokenListener()(account);
        await act(() => vi.advanceTimersByTimeAsync(4100));
        expect(photo()).toBe("googles.jpg");
        const late = answer;
        fetchMock.mockImplementation(async () => Response.json({ ok: true }));
        if (leaves) {
          await act(async () => {
            void ctx.signOut();
            await vi.advanceTimersByTimeAsync(5000);
          });
        }
        await act(async () => late(says("own.webp")));
        expect(photo()).toBe(leaves ? undefined : "own.webp");
        unmount();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("are new at once after a change", async () => {
    fetchMock.mockImplementation(async () => says("own.webp"));
    renderProvider();
    await emitUser(account);
    (auth as { currentUser?: unknown }).currentUser = {
      ...account,
      reload: async () => undefined,
    };
    fetchMock.mockImplementation(async () => says("newer.webp"));
    await act(() => ctx.refreshUser());
    expect(photo()).toBe("newer.webp");
  });

  // Saved on a weak signal: the old name stood at the top until the page was loaded anew.
  it("are what was just saved, also when asking who they are gets no answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    fetchMock.mockImplementation(async () => says("own.webp"));
    renderProvider();
    await emitUser(account);
    (auth as { currentUser?: unknown }).currentUser = {
      ...account,
      reload: async () => undefined,
    };
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await act(() => ctx.refreshUser({ full_name: "Asha K" }));
    expect(ctx.user?.user_metadata).toEqual({ full_name: "Asha K", avatar_url: "own.webp" });
    await act(() => ctx.refreshUser({ avatar_url: undefined }));
    // With a new token too, an hour later.
    await emitUser(account);
    expect(ctx.user?.user_metadata.full_name).toBe("Asha K");
    expect(photo()).toBeUndefined();
  });

  it("are not taken back by what was asked before the change and answered after", async () => {
    const answers: ((r: Response) => void)[] = [];
    fetchMock.mockImplementation(
      () => new Promise<Response>((r) => answers.push(r)),
    );
    (auth as { currentUser?: unknown }).currentUser = {
      ...account,
      reload: async () => undefined,
    };
    renderSeeded({ id: "u1" });
    let changed: Promise<void> | undefined;
    await act(async () => {
      void tokenListener()(account);
      await Promise.resolve();
      changed = ctx.refreshUser();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(answers).toHaveLength(2);
    await act(async () => {
      answers[1]!(says("newer.webp"));
      await changed;
    });
    expect(photo()).toBe("newer.webp");
    await act(async () => {
      answers[0]!(says("own.webp"));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(photo()).toBe("newer.webp");
  });

  it("do not come back with somebody who left while they were asked for", async () => {
    fetchMock.mockImplementation(async () => says("own.webp"));
    renderProvider();
    await emitUser(account);
    (auth as { currentUser?: unknown }).currentUser = {
      ...account,
      reload: async () => undefined,
    };
    let answer: (r: Response) => void = () => undefined;
    fetchMock.mockImplementation((_url, init) =>
      (init as RequestInit).method === "DELETE"
        ? Promise.resolve(Response.json({ ok: true }))
        : new Promise<Response>((r) => (answer = r)),
    );
    await act(async () => {
      void ctx.refreshUser();
      await new Promise((r) => setTimeout(r, 0));
    });
    await act(() => ctx.signOut());
    expect(ctx.user).toBeNull();
    await act(async () => {
      answer(says("newer.webp"));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(ctx.user).toBeNull();
  });
});

describe("auth bootstrap while offline", () => {
  function setOnline(value: boolean) {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      get: () => value,
    });
  }


  afterEach(() => {
    setOnline(true);
    document.cookie = "cric_session_hint=; max-age=0";
    delete (auth as { currentUser?: unknown }).currentUser;
  });

  it("keeps the persisted user signed in without calling the server", async () => {
    setOnline(false);
    renderProvider();
    await emitUser(googleUser);

    expect(screen.getByTestId("user").textContent).toBe("u1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never clears the server session from an offline device", async () => {
    setOnline(false);
    document.cookie = "cric_session_hint=1";
    renderProvider();
    await emitUser(null);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("syncs the server session once back online", async () => {
    setOnline(false);
    (auth as { currentUser?: unknown }).currentUser = googleUser;
    renderProvider();
    await emitUser(googleUser);
    expect(sessionPosts()).toHaveLength(0);

    setOnline(true);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(sessionPosts()).toHaveLength(1));
    expect(screen.getByTestId("user").textContent).toBe("u1");
  });

  it("stays signed in when the sync fails on the network", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderProvider();
    await emitUser(googleUser);

    expect(screen.getByTestId("user").textContent).toBe("u1");
    expect(firebaseAuth.signOut).not.toHaveBeenCalled();
  });

  it("renders after a grace period on a slow network when a session exists", async () => {
    vi.useFakeTimers();
    try {
      document.cookie = "cric_session_hint=1";
      fetchMock.mockReturnValue(new Promise(() => undefined));
      renderProvider();
      let done = false;
      void tokenListener()(googleUser).then(() => {
        done = true;
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4100);
      });
      expect(done).toBe(true);
      expect(screen.getByTestId("user").textContent).toBe("u1");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("initialUser", () => {
  it("is signed in and not loading on the first render", () => {
    renderSeeded({ id: "server-user" });
    expect(screen.getByTestId("user")).toHaveTextContent("server-user");
    expect(ctx.loading).toBe(false);
  });

  it("starts signed out and loading without one", () => {
    renderProvider();
    expect(screen.getByTestId("user")).toHaveTextContent("none");
    expect(ctx.loading).toBe(true);
  });

  it("signs the user out when the browser has no Firebase user", async () => {
    firebaseAuth.onIdTokenChanged.mockImplementation(
      (_auth: unknown, cb: (u: null) => Promise<void>) => {
        void cb(null);
        return () => undefined;
      },
    );
    renderSeeded({ id: "server-user" });
    await waitFor(() =>
      expect(screen.getByTestId("user")).toHaveTextContent("none"),
    );
  });

  it("signs out here what was signed out on all devices", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "signed_out_everywhere" }, { status: 403 }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderProvider();
    removeDevicePush.mockClear();
    await emitUser(googleUser);
    // The server forgot this device: the browser must too, or Settings says On.
    expect(removeDevicePush).toHaveBeenCalledTimes(1);
    expect(firebaseAuth.signOut).toHaveBeenCalledWith(auth);
    expect(screen.getByTestId("user").textContent).toBe("none");
  });

  describe("signing out on all devices", () => {
    const calls = () =>
      fetchMock.mock.calls.map(([url, init]) => [
        url,
        (init as RequestInit | undefined)?.method,
      ]);

    it("ends the other sessions first, then this one", async () => {
      fetchMock.mockImplementation(async () => Response.json({ ok: true }));
      renderProvider();
      await emitUser(googleUser);
      fetchMock.mockClear();
      await act(() => ctx.signOut({ everywhere: true }));
      expect(calls()[0]).toEqual(["/api/auth/session?everywhere=1", "DELETE"]);
      expect(firebaseAuth.signOut).toHaveBeenCalledWith(auth);
      expect(screen.getByTestId("user").textContent).toBe("none");
    });

    it("stays signed in when the server could not", async () => {
      fetchMock.mockImplementation(async () => Response.json({ ok: true }));
      renderProvider();
      await emitUser(googleUser);
      fetchMock.mockImplementation(async () =>
        Response.json({ error: "try_again" }, { status: 502 }),
      );
      await expect(ctx.signOut({ everywhere: true })).rejects.toThrow();
      expect(firebaseAuth.signOut).not.toHaveBeenCalled();
      expect(screen.getByTestId("user").textContent).toBe("u1");
    });

    it("asks nothing of the other devices on a plain sign-out", async () => {
      fetchMock.mockImplementation(async () => Response.json({ ok: true }));
      renderProvider();
      await emitUser(googleUser);
      fetchMock.mockClear();
      await act(() => ctx.signOut());
      expect(calls()).toEqual([["/api/auth/session", "DELETE"]]);
    });
  });
});

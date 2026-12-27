// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { AppUser } from "~/lib/firebase/auth-types";

// As in `app-home/newest-app.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, renderHook, waitFor } = await import("@testing-library/react");
const { onlineManager, QueryClient, QueryClientProvider } = await import("@tanstack/react-query");

const GOOGLES = "https://lh3.googleusercontent.com/a/x=s96-c";
/** Whom Firebase keeps signed in on the phone, and who hears of a change. */
interface Account { uid: string; displayName: string; photoURL: string | null; reload: () => Promise<void> }
const phone = { currentUser: null as Account | null };
let tell: () => void = () => undefined;
/** What the account's record says, which `reload` reads. */
let record = { displayName: "Asha R", photoURL: GOOGLES as string | null };
const asha = (): Account => {
  const account: Account = {
    uid: "u1", displayName: "Asha R", photoURL: GOOGLES,
    reload: vi.fn(async () => { Object.assign(account, record); tell(); }),
  };
  return account;
};

const APP = "../../../mobile";
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/@react-native-google-signin/google-signin`, () => ({ GoogleSignin: {}, isErrorWithCode: () => false, statusCodes: {} }));
vi.doMock(`${APP}/node_modules/firebase/auth/dist/index.mjs`, () => ({
  GoogleAuthProvider: { credential: (token: string) => token },
  onIdTokenChanged: (_auth: unknown, heard: (account: Account | null) => void) => {
    tell = () => heard(phone.currentUser);
    tell();
    return () => undefined;
  },
  signInWithCredential: async () => { phone.currentUser = asha(); tell(); return { user: phone.currentUser }; },
  signOut: async () => { phone.currentUser = null; tell(); },
}));
vi.doMock("~/lib/firebase/client", () => ({
  getFirebaseAuth: () => phone,
  toAppUser: (a: Account): AppUser => ({ id: a.uid, email: null, phone: null, user_metadata: { full_name: a.displayName, ...(a.photoURL ? { avatar_url: a.photoURL } : {}) } }),
}));
for (const file of ["@/data/account", "@/files/send-file"]) vi.doMock(file, () => ({ signOutEverywhere: vi.fn(), clearFiles: vi.fn() }));
vi.doMock(`${APP}/src/bridge/env`, () => ({ GOOGLE: {} }));
vi.doMock(`${APP}/src/bridge/report-error`, () => ({ describeError: () => ({}), reportClientError: vi.fn() }));

const { AuthProvider, useAuth } = (await import("../../../mobile/src/bridge/auth" as string)) as {
  AuthProvider: ComponentType<{ children: ReactNode }>;
  useAuth: () => { user: AppUser | null; signInAsSample: (email: string, name: string) => Promise<{ error: unknown; fresh?: string }>; signOut: () => Promise<void>; refreshUser: () => Promise<void> };
};

const says = (avatar_url: string | undefined, more: object = {}) =>
  Response.json({ user: { id: "u1", email: null, phone: null, user_metadata: { full_name: "Asha Rao", name: "Asha Rao", username: "asha", ...(avatar_url ? { avatar_url } : {}) } }, ...more });
const server = vi.fn(async () => says("own.webp"));

async function app() {
  const queries = new QueryClient();
  const drawn = renderHook(useAuth, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}><AuthProvider>{children}</AuthProvider></QueryClientProvider> });
  await act(async () => {
    // Until it has asked, however slow the machine is.
    if (phone.currentUser) await vi.waitFor(() => expect(server).toHaveBeenCalled());
    await new Promise((done) => setTimeout(done, 20));
  });
  return { now: () => drawn.result.current, me: () => drawn.result.current.user?.user_metadata };
}

beforeEach(() => {
  cleanup();
  phone.currentUser = asha();
  record = { displayName: "Asha Rao", photoURL: "own.webp" };
  server.mockReset().mockImplementation(async () => says("own.webp"));
  vi.stubGlobal("fetch", server);
});

describe("whose name and photo the app shows", () => {
  it("is the profile's, as everybody else sees it, not what the account on the phone began with", async () => {
    const { me } = await app();
    expect(me()).toMatchObject({ full_name: "Asha Rao", avatar_url: "own.webp", username: "asha" });
    expect(server).toHaveBeenCalledExactlyOnceWith("/api/app/session", expect.objectContaining({ method: "POST" }));
    // Kept on the phone with the account: there at the next start before anybody has answered.
    expect(phone.currentUser).toMatchObject({ displayName: "Asha Rao", photoURL: "own.webp" });
    act(() => tell());
    expect(me()).toMatchObject({ avatar_url: "own.webp" });
    expect(server).toHaveBeenCalledTimes(1);
  });

  it("is no photo when they took it down, though Google has one", async () => {
    record.photoURL = null;
    server.mockImplementation(async () => says(undefined));
    const { me } = await app();
    expect(me()?.avatar_url).toBeUndefined();
  });

  it("is the account's while the server does not answer, and they stay signed in", async () => {
    for (const no of [async () => { throw new TypeError("fetch failed"); }, async () => Response.json({ error: "try_again" }, { status: 503 })]) {
      cleanup();
      server.mockImplementation(no);
      const { me } = await app();
      expect(me()).toEqual({ full_name: "Asha R", avatar_url: GOOGLES });
    }
  });

  it("is asked for again once there is a signal", async () => {
    server.mockImplementation(async () => { throw new TypeError("fetch failed"); });
    const { me } = await app();
    server.mockImplementation(async () => says("own.webp"));
    act(() => { onlineManager.setOnline(false); onlineManager.setOnline(true); });
    await waitFor(() => expect(me()).toMatchObject({ avatar_url: "own.webp" }));
  });

  it("is new after they changed it", async () => {
    const { now, me } = await app();
    record.photoURL = "newer.webp";
    server.mockImplementation(async () => says("newer.webp"));
    await act(() => now().refreshUser());
    await waitFor(() => expect(me()).toMatchObject({ avatar_url: "newer.webp" }));
  });

  it("is new too when the question from the start of the app was still out: its answer is from before", async () => {
    let first: (answer: Response) => void = () => undefined;
    server.mockImplementationOnce(() => new Promise<Response>((answer) => (first = answer)));
    const { now, me } = await app();
    record.photoURL = "newer.webp";
    server.mockImplementation(async () => says("newer.webp"));
    await act(async () => void now().refreshUser());
    await act(async () => first(says("own.webp")));
    await waitFor(() => expect(me()).toMatchObject({ avatar_url: "newer.webp" }));
  });
});

describe("signing in to the app", () => {
  it("asks the server once, and again the next time: an invitation may have come", async () => {
    phone.currentUser = null;
    const { now, me } = await app();
    expect(server).not.toHaveBeenCalled();
    server.mockImplementation(async () => says("own.webp", { fresh: true }));
    let result: object | undefined;
    await act(async () => { result = await now().signInAsSample("asha@example.com", "Asha R"); });
    expect(result).toEqual({ error: null, fresh: "u1" });
    expect(me()).toMatchObject({ avatar_url: "own.webp" });
    expect(server).toHaveBeenCalledTimes(1);

    await act(() => now().signOut());
    expect(now().user).toBeNull();
    server.mockImplementation(async () => says("own.webp"));
    await act(async () => { result = await now().signInAsSample("asha@example.com", "Asha R"); });
    expect(result).toEqual({ error: null, fresh: undefined });
    expect(server).toHaveBeenCalledTimes(2);
  });

  it("says so when the line drops in the middle, and does not wait for it", async () => {
    phone.currentUser = null;
    const { now } = await app();
    server.mockImplementation(async () => { throw new TypeError("fetch failed"); });
    onlineManager.setOnline(false);
    let result: object | undefined;
    await act(async () => { result = await now().signInAsSample("asha@example.com", "Asha R"); });
    onlineManager.setOnline(true);
    expect(result).toMatchObject({ error: { code: "app/unreachable" } });
    expect(now().user).toBeNull();
  });

  it("signs out again whom the server refuses, and says why at once", async () => {
    phone.currentUser = null;
    const { now } = await app();
    server.mockImplementation(async () => Response.json({ error: "account_blocked" }, { status: 403 }));
    let result: object | undefined;
    await act(async () => { result = await now().signInAsSample("asha@example.com", "Asha R"); });
    expect(result).toMatchObject({ error: { message: "This account has been blocked." } });
    expect(server).toHaveBeenCalledTimes(1);
    expect(now().user).toBeNull();
  });
});

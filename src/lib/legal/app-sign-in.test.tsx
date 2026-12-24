// @vitest-environment node
import { act, type ComponentType, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { TERMS_VERSION } from "./text";

// As in `app-ui/settings.test.tsx`: the app's own provider, drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, renderHook } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { useAccepted } = await import("./accepted");

const APP = "../../../mobile";
const phone = { currentUser: null as object | null };
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/@react-native-google-signin/google-signin`, () => ({ GoogleSignin: {}, isErrorWithCode: () => false, statusCodes: {} }));
vi.doMock(`${APP}/node_modules/firebase/auth/dist/index.mjs`, () => ({
  GoogleAuthProvider: { credential: (token: string) => token },
  onIdTokenChanged: () => () => undefined,
  signInWithCredential: async () => ({ user: { uid: "u1" } }),
  signOut: async () => undefined,
}));
vi.doMock("~/lib/firebase/client", () => ({ getFirebaseAuth: () => phone, toAppUser: ({ uid }: { uid: string }) => ({ id: uid }) }));
for (const file of ["@/data/account", "@/files/send-file"]) vi.doMock(file, () => ({ signOutEverywhere: vi.fn(), clearFiles: vi.fn() }));
vi.doMock(`${APP}/src/bridge/env`, () => ({ GOOGLE: {} }));
vi.doMock(`${APP}/src/bridge/report-error`, () => ({ describeError: () => ({}), reportClientError: vi.fn() }));

const { AuthProvider, useAuth } = (await import(`${APP}/src/bridge/auth`)) as {
  AuthProvider: ComponentType<{ children: ReactNode }>;
  useAuth: () => { signInAsSample: (email: string, name: string) => Promise<{ error: unknown }> };
};

/** Signs in on the app's page, and the server says this to it. */
async function signIn(says: Response) {
  vi.stubGlobal("fetch", async () => says);
  const queries = new QueryClient();
  const { result } = renderHook(useAuth, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}><AuthProvider>{children}</AuthProvider></QueryClientProvider> });
  let answer: { error: unknown } | undefined;
  await act(async () => { answer = await result.current.signInAsSample("asha@example.com", "Asha R"); });
  return answer;
}

beforeEach(() => { cleanup(); useAccepted.setState(useAccepted.getInitialState(), true); });

it("signing in to the app accepts the terms, as the line under the button says", async () => {
  expect(await signIn(Response.json({ fresh: true }))).toMatchObject({ error: null });
  expect(useAccepted.getState()).toMatchObject({ uid: "u1", version: TERMS_VERSION, told: false });
});

it("who is not let in has accepted nothing", async () => {
  expect(await signIn(Response.json({ error: "account_blocked" }, { status: 403 }))).toMatchObject({ error: { message: "This account has been blocked." } });
  expect(useAccepted.getState().uid).toBeNull();
});

// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `run-page.test.tsx`: the app's page needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");

const RAVI = "ravi@example.com";
/** The invitation in the address, how signing in ends, and what the page did, in order. */
const here = { invite: undefined as string | undefined, ends: {} as object, did: [] as string[] };
const did = (what: string) => ({ queryKey: [key] }: { queryKey: string[] }) => { here.did.push(`${what} ${key}`); return Promise.resolve([]); };

Object.assign(parts, {
  GOOGLE: { webClientId: "x" }, SAMPLE_DATA: true,
  useLocalSearchParams: () => ({ invite: here.invite }),
  useQueryClient: () => ({ resetQueries: did("new"), invalidateQueries: did("again"), fetchQuery: did("ask") }),
  useAuth: () => ({
    user: null,
    signInWithGoogle: (hint?: string) => { here.did.push(`google ${hint}`); return Promise.resolve(here.ends); },
    signInAsSample: () => Promise.resolve(here.ends),
  }),
  calledLikeMe: () => ({ queryKey: ["calledLikeMe"] }), inTime: (work: Promise<unknown>) => work,
  router: { canGoBack: () => true, back: () => here.did.push("back") },
  go: (path: string) => here.did.push(path),
});

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "react-native-svg", "expo-router"].map((name) => `${APP}/node_modules/${name}`),
  "@/bridge/env", "@/bridge/auth", "@/claims/claims", "@/claims/first-time", "@/data/claims", "@/ui/button", "@/ui/card", "@/ui/press", "@/ui/theme", "@tanstack/react-query", "@/ui/go", "@/bridge/toast",
]) vi.doMock(file, () => parts);
vi.doMock("@/ui/screen", () => ({ Screen: parts.View }));
vi.doMock("@/ui/text", () => ({ T: ({ children, onPress }: { children: ReactNode; onPress?: () => void }) => <span onClick={onPress}>{children}</span> }));
vi.doMock("@/legal/with-links", () => vi.importActual(`${APP}/src/legal/with-links`));
vi.doMock("@/data/list-query", () => vi.importActual(`${APP}/src/data/list-query`));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

const { default: SignIn } = (await import("../../../mobile/src/app/sign-in" as string)) as { default: ComponentType };

async function signIn(who = "as-nils@example.com") {
  const page = render(<SignIn />);
  await act(async () => { fireEvent.click(page.getByTestId(who)); });
  return page.container.textContent;
}

beforeEach(() => { cleanup(); Object.assign(here, { invite: undefined, ends: { error: null, fresh: "u1" }, did: [] }); });

describe("signing in to the app by an invitation", () => {
  // The page behind asked as soon as there was a user: before the server had made them a scorer, or a streamer.
  it("asks anew whether they may score or run the graphics, before it goes back, and holds nobody up with a question", async () => {
    here.invite = RAVI;
    await signIn();
    expect(here.did).toEqual(expect.arrayContaining(["new isMatchAdmin", "new canProduceOverlay", "again app", "again matchDetail"]));
    expect(here.did.at(-1)).toBe("back");
    expect(here.did).not.toContain("ask calledLikeMe");
  });

  it("asks whoever comes without one whether they have played before", async () => {
    await signIn();
    expect(here.did).toContain("ask calledLikeMe");
  });

  it("says what it accepts, with both texts to read first", () => {
    const { container, getByText } = render(<SignIn />);
    expect(container.textContent).toContain("By continuing you accept the Terms and the Privacy policy.");
    fireEvent.click(getByText("Terms"));
    fireEvent.click(getByText("Privacy policy"));
    expect(here.did).toEqual(["/terms", "/privacy"]);
  });

  it("stays, and reads nothing, when it did not work", async () => {
    Object.assign(here, { invite: RAVI, ends: { error: { message: "No connection" } } });
    expect(await signIn()).toContain("No connection");
    expect(here.did).toEqual([]);
  });

  it("names the account to the person and to Google, and nothing that is no email", async () => {
    here.invite = RAVI;
    const { container, getByText } = render(<SignIn />);
    expect(container.textContent).toContain(`Your invitation is for this account. Choose it when Google asks:${RAVI}`);
    await act(async () => { fireEvent.click(getByText("Continue with Google")); });
    expect(here.did[0]).toBe(`google ${RAVI}`);
    cleanup();
    here.invite = "call me";
    expect(render(<SignIn />).container.textContent).not.toMatch(/call me|invitation/);
  });
});

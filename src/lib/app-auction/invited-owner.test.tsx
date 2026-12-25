// @vitest-environment node
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { next, server, start } from "./__fixtures__/hall";
import { parts } from "./__fixtures__/parts";

// As in `run-page.test.tsx`: the app's page needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");

const RAVI = "ravi@example.com";
/** Who looks and whether they run the tournament, the invitation in the address, their balls that are not sent yet, where they were led, and what was said to them. */
const here = { me: null as { id: string; email: string } | null, organiser: false, invite: undefined as string | undefined, unsent: 0, went: [] as string[], said: [] as string[] };
const ears = new Map<string, { next: (doc: unknown) => void; status?: (said: string) => void }>();

Object.assign(parts, {
  useLocalSearchParams: () => ({ id: "t1", invite: here.invite }),
  useAuth: () => ({ user: here.me, loading: false, signOut: () => { here.me = null; return Promise.resolve(); } }),
  useViewerQuery: () => ({ data: { organiser: here.organiser } }),
  go: (page: string) => here.went.push(page),
  toast: { error: (words: string) => here.said.push(words), info: (words: string) => here.said.push(words) },
  getTotalPendingCount: () => here.unsent,
  lineDown: () => false, watchLine: () => () => undefined,
  Empty: ({ title, action }: { title: string; action?: string }) => `${title} ${action ?? ""}`,
});

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "chip", "field", "figures", "go", "keyboard-room", "list", "press", "screen", "sheet", "states", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["bridge/haptics", "bridge/toast", "data/list-query", "data/tournament", "files/file-list", "matches/score-picture", "scoring/board-motion", "share/picture-view", "tournaments/send"].map((name) => `@/${name}`),
  ...["src/data/tournament", "src/auction/server-clock", "src/matches/line"].map((name) => `${APP}/${name}`),
  "@tanstack/react-query", "~/app/tournaments/auction-actions", "~/app/tournaments/viewer", "~/lib/auth", "~/lib/firebase/client", "~/lib/hooks/useKeepConnectionWarm", "~/lib/hooks/useMatchQueries", "~/lib/hooks/useWakeLock", "~/lib/offline-queue",
]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/ui/load-state", () => vi.importActual(`${APP}/src/ui/load-state`));
for (const own of ["auction/board", "auction/when-there", "data/use-other-account", "files/app-files", "invite/invited"]) vi.doMock(`@/${own}`, () => vi.importActual(`${APP}/src/${own}`));
vi.doMock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, table: string, _id: string, ear: { next: (doc: unknown) => void }) => { ears.set(table, ear); return () => ears.delete(table); },
}));

const { default: AuctionPage } = (await import("../../../mobile/src/app/tournaments/[id]/auction/index" as string)) as { default: ComponentType };

/** The auction's page on the phone of `me`, before the start or with a player up. */
async function phone(me: string | null, invite?: string, done = [] as Parameters<typeof server>[1]) {
  here.me = me === null ? null : { id: me, email: me };
  here.invite = invite;
  const hall = server({}, done);
  const page = render(<AuctionPage />);
  await act(async () => { for (const [table, doc] of Object.entries(hall.docs())) ears.get(table)?.next(doc); });
  return { ...page, text: () => page.container.textContent! };
}

beforeEach(() => { cleanup(); Object.assign(here, { organiser: false, unsent: 0, went: [], said: [] }); });

describe("the auction's page, opened by an owner's invitation", () => {
  it.each([["before the start", []], ["with a player up", [start, next("p1")]]])("says signed out what it is for and which account to sign in with, %s", async (_when, done) => {
    const page = await phone(null, RAVI, done);
    expect(page.text()).toContain("You are invited to bid in this auction");
    expect(page.text()).toContain(`Sign in with ${RAVI}.`);
    // One card, not two that ask the same.
    expect(page.queryByTestId("owner-sign-in")).toBeNull();
    fireEvent.click(page.getByTestId("invited"));
    expect(here.went).toEqual(["/sign-in?invite=ravi%40example.com"]);
  });

  it("says to somebody else whom it is for, and leads them to that account", async () => {
    const page = await phone("noor@example.com", RAVI);
    expect(page.text()).toContain(`This invitation is for ${RAVI}`);
    expect(page.text()).toContain("You are signed in as noor@example.com.");
    expect(page.queryByTestId("owner-sign-in")).toBeNull();
    await act(async () => { fireEvent.click(page.getByTestId("invited")); });
    expect(here.went).toEqual(["/sign-in?invite=ravi%40example.com"]);
  });

  // Out of this one they could not get into any: a scorer at a ground least of all.
  it("lets nobody out of their account while there is no connection to sign in with", async () => {
    const page = await phone("noor@example.com", RAVI);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await act(async () => { fireEvent.click(page.getByTestId("invited")); });
    expect(here.me).not.toBeNull();
    expect(here.went).toEqual([]);
    expect(here.said).toEqual(["Signing in needs a connection. Try again once it is back."]);
  });

  it("leads who has balls that are not sent yet to Settings, which says what becomes of them", async () => {
    const page = await phone("noor@example.com", RAVI);
    here.unsent = 2;
    await act(async () => { fireEvent.click(page.getByTestId("invited")); });
    expect(here.me).not.toBeNull();
    expect(here.went).toEqual(["/settings"]);
    expect(here.said).toEqual(["Some balls are not sent yet"]);
  });

  // Taken back in the meantime, for one.
  it("says to the one it is for when the organiser has not named them", async () => {
    const page = await phone(RAVI, RAVI);
    expect(page.queryByTestId("invited")).toBeNull();
    expect(page.text()).toContain(`The organiser has not named ${RAVI}.`);
  });

  it("asks nothing of who bids for a team, and without an invitation asks as ever", async () => {
    const owner = await phone("owner of lions", RAVI);
    expect(owner.queryByTestId("invited")).toBeNull();
    expect(owner.queryByTestId("owner-sign-in")).toBeNull();
    cleanup();
    const anybody = await phone(null);
    expect(anybody.queryByTestId("invited")).toBeNull();
    expect(anybody.text()).toContain("Team owners: sign in to bid for your team.");
  });
});

it("where there is no auction, only who runs the tournament is asked to hold one", async () => {
  here.me = { id: "noor@example.com", email: "noor@example.com" };
  const page = render(<AuctionPage />);
  await act(async () => { for (const ear of ears.values()) { ear.next(null); ear.status?.("connected"); } });
  expect(page.container.textContent).toBe("This tournament has no player auction See the tournament");
});

it("who runs it finds the way to the auctioneer's page, large while there is nothing else to do", async () => {
  here.organiser = true;
  const key = async (done: Parameters<typeof server>[1]) => {
    const { textContent, dataset } = (await phone("org@example.org", undefined, done)).getByTestId("run");
    cleanup();
    return [textContent, dataset.look];
  };
  expect(await key([])).toEqual(["Get the auction ready", "primary"]);
  expect(await key([start])).toEqual(["Run the auction", "outline"]);
});

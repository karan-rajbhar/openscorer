import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { cloneElement, isValidElement, useEffect, useState, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The squad's page and one's own with all that is on them, by the server's own
 * rules: what stands there for whoever goes away and comes back.
 */

vi.mock("server-only", () => ({}));
const { state, auth, router } = vi.hoisted(() => ({
  state: { client: null as unknown, ds: null as unknown },
  auth: { user: null as { id: string; user_metadata: object } | null },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "openscorer.test", "x-forwarded-proto": "https" }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", async () => ({
  ...(await import("~/test/search-params")),
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (to: string) => {
    throw new Error(`on to ${to}`);
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/components/follow/entity-actions", () => ({ EntityActions: () => null }));

import { answerClaim, claimPlayer, claimsToAnswer, myClaims } from "~/app/players/claims";
import PlayerPage from "~/app/players/[id]/page";
import TeamPage from "~/app/teams/[id]/page";
import { reminderText } from "~/lib/claims/words";
import { ME, PLAYER, world } from "~/lib/firebase/rpc/__fixtures__/claims";
import { serverClientFor } from "~/lib/firebase/server-client";
import { clearMetadataCache } from "~/lib/metadata-cache";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";

const SITE = "https://openscorer.test";
/** The squad's page wants an id as they are made. */
const TEAM = "11111111-1111-4111-8111-111111111111";
const CAPTAIN = "cap1";
const YOURS = "1 match and 10 runs are yours now.";
const WAITING = "Waiting for Ravi Shinde for Lakeside Juniors to say yes.";
let w: Awaited<ReturnType<typeof world>>;

/** Who the server knows, and who the browser does. */
function be(id: string | null, here = id) {
  auth.user = here ? { id: here, user_metadata: {} } : null;
  state.client = serverClientFor({
    ds: w.raw,
    db: w.db,
    getUser: async () => (id ? ({ id, email: null, phone: null, user_metadata: {} } as never) : null),
    isBlocked: async () => false,
  });
}

/** What the server sends of a page: its async parts have been read. */
async function read(node: unknown): Promise<unknown> {
  if (Array.isArray(node)) return Promise.all(node.map(read));
  if (!isValidElement(node)) return node;
  const { type, props } = node as ReactElement<Record<string, unknown>>;
  if (typeof type === "function" && type.constructor.name === "AsyncFunction") {
    return read(await (type as (p: unknown) => Promise<unknown>)(props));
  }
  const changed: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (isValidElement(value) || Array.isArray(value)) changed[name] = await read(value);
  }
  const { children = props.children, ...rest } = changed;
  return Array.isArray(children)
    ? cloneElement(node, rest, ...(children as ReactNode[]))
    : cloneElement(node, rest, children as ReactNode);
}

let show: (page: ReactNode) => void = () => {};
function Shown({ first }: { first: ReactNode }) {
  const [page, setPage] = useState(first);
  useEffect(() => {
    show = setPage;
  }, []);
  return page;
}

async function settled() {
  await act(() => new Promise((go) => setTimeout(go, 40)));
  await waitFor(() => expect(getQueryClient().isFetching()).toBe(0));
  await act(() => new Promise((go) => setTimeout(go, 40)));
}

/** A page by its address; `router.refresh()` reads it again. */
async function open(address: string) {
  const url = new URL(address, SITE);
  const [, kind, id] = url.pathname.split("/");
  const Page = kind === "teams" ? TeamPage : PlayerPage;
  const load = async () =>
    (await read(
      await Page({ params: Promise.resolve({ id: id! }), searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) }),
    )) as ReactNode;
  window.history.replaceState(null, "", url.pathname + url.search);
  router.refresh.mockImplementation(() => void load().then((page) => act(() => show(page))));
  render(<QueryProvider><Shown first={await load()} /></QueryProvider>);
  await settled();
}

let inSight = true;
const look = (is: boolean) =>
  act(async () => {
    inSight = is;
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });

/** Into another app and back, and what somebody else did meanwhile. */
async function away(minutes: number, meanwhile: () => Promise<unknown>) {
  const me = auth.user!.id;
  await look(false);
  await meanwhile();
  be(me);
  vi.setSystemTime(Date.now() + minutes * 60_000);
  await look(true);
  await settled();
}

async function captainSaysYes() {
  be(CAPTAIN);
  const [question] = (await claimsToAnswer(TEAM)).data!;
  expect((await answerClaim(question!.id, true)).data?.state).toBe("done");
}

const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
async function thatsMe({ close }: { close: boolean }) {
  await tap(/^edvin/);
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "That's me" }));
  await within(dialog).findByText(WAITING);
  if (!close) return;
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

let n = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  clearMetadataCache();
  getQueryClient().clear();
  // What was answered outlives a page: each test asks on another day.
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-10T18:00:00Z") + (n += 1) * 24 * 60 * 60_000 });
  inSight = true;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (inSight ? "visible" : "hidden") });
  w = await world({ squads: [] });
  state.ds = w.raw;
  await w.team(TEAM, "Lakeside Juniors", CAPTAIN);
  for (const id of [CAPTAIN, PLAYER]) await w.inSquad(TEAM, id);
  await w.match("m1", [PLAYER, "a"], { side: TEAM });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "visibilityState");
});

describe("the captain", () => {
  it.each([
    ["signed in", CAPTAIN, CAPTAIN],
    ["not signed in", null, null],
    // After 14 days: the browser signs in again by itself, but this page was read before.
    ["signed in here, and not on the server any more", null, CAPTAIN],
  ])("by the reminder finds the question, or how to get to it: %s", async (_, server, here) => {
    be(ME);
    await claimPlayer(PLAYER);
    const reminder = reminderText((await myClaims()).data![0]!, SITE);
    be(server, here);
    await open(/https:\S+/.exec(reminder)![0]);

    const signIn = "Somebody waits for your yes";
    if (server) {
      expect(screen.getByRole("heading", { name: "Is Edvin Norling your edvin?" })).toBeInTheDocument();
      expect(screen.queryByText(signIn)).toBeNull();
    } else {
      const back = encodeURIComponent(`/teams/${TEAM}?tab=squad&yes=1`);
      expect(within(screen.getByRole("region", { name: signIn })).getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        `/auth/login?redirect=${back}`,
      );
    }
  });

  it("back on the squad's page finds who has asked since", async () => {
    be(CAPTAIN);
    await open(`/teams/${TEAM}?tab=squad`);
    expect(screen.queryByText("Waiting for your answer")).toBeNull();
    // The link has gone to the team's group from this very page.
    await away(1, async () => {
      be(ME);
      await claimPlayer(PLAYER);
    });
    expect(screen.getByRole("heading", { name: "Is Edvin Norling your edvin?" })).toBeInTheDocument();
  });
});

describe("the player", () => {
  it.each([true, false])("back on their own page has it all (dialog closed before: %s)", async (close) => {
    be(ME);
    await open(`/players/${ME}`);
    await tap("Find my matches");
    await thatsMe({ close });
    await away(1, captainSaysYes);
    expect(screen.getByText(YOURS)).toBeInTheDocument();
    // Their figures, and not the dialog over them.
    expect(document.body).toHaveTextContent("Matches1Runs10");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Nobody found by your name")).toBeNull();
    expect(screen.getByRole("button", { name: "Matches missing? Find them" })).toBeInTheDocument();
  });

  it("on the squad's page sees how it stands, and then that it is theirs", async () => {
    await w.added("arne", "arne");
    await w.inSquad(TEAM, "arne");
    be(ME);
    await open(`/teams/${TEAM}?tab=squad&me=1`);
    await thatsMe({ close: true });
    expect(screen.getByText(WAITING)).toBeInTheDocument();

    await away(1, captainSaysYes);
    expect(screen.getByText(YOURS)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See your page" })).toBeInTheDocument();
    const left = within(screen.getByRole("region", { name: "Which one are you?" }));
    expect(left.getByRole("button", { name: /arne/ })).toBeInTheDocument();
    expect(left.queryByRole("button", { name: /edvin/ })).toBeNull();

    // The page read again says so too.
    await act(async () => router.refresh());
    await settled();
    expect(screen.getByText(YOURS)).toBeInTheDocument();
  });
});

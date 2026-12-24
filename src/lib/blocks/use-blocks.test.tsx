import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getMyBlocks = vi.fn();
const setBlocked = vi.fn();
vi.mock("~/app/blocked/actions", () => ({
  getMyBlocks: () => getMyBlocks(),
  setBlocked: (id: string, blocked: boolean) => setBlocked(id, blocked),
}));
vi.mock("~/app/follows/actions", () => ({ getMyFollows: vi.fn(), setFollow: vi.fn() }));
vi.mock("server-only", () => ({}));
const auth = vi.hoisted(() => ({ user: { id: "me" } as { id: string } | null }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
const store = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("~/lib/firebase/client", () => ({ createClient: () => store.client }));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { followingFeedQueryKey, followsQueryKey } from "~/lib/follows/use-follows";
import type { Match } from "~/lib/match-types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { withoutTheirs, withoutThem } from "./hide";
import { BLOCKS_MARK, forgetBlocks, keepBlocks, keptBlocks } from "./on-device";
import { useBlocked, useSetBlocked, useShownMatches } from "./use-blocks";

const DAY = 24 * 60 * 60 * 1000;
const marked = () => document.cookie.includes(BLOCKS_MARK);

let queries: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>;

beforeEach(() => {
  localStorage.clear();
  forgetBlocks();
  auth.user = { id: "me" };
  queries = new QueryClient();
  getMyBlocks.mockReset().mockResolvedValue({ data: [], error: null });
  setBlocked.mockReset();
});

describe("lists without whom somebody blocked", () => {
  const blocked = new Set(["x"]);
  it("leave out the people, and what they made", () => {
    expect(withoutThem([{ id: "x" }, { id: "y" }], blocked)).toEqual([{ id: "y" }]);
    const things = [{ id: 1, created_by: "x" }, { id: 2, created_by: "y" }, { id: 3, owner_id: "x" }, { id: 4 }, { id: 5, created_by: null }];
    expect(withoutTheirs(things, blocked).map((t) => t.id)).toEqual([2, 4, 5]);
    // What is one's own stays, whoever made it.
    expect(withoutTheirs(things, blocked, (t) => t.id === 1).map((t) => t.id)).toEqual([1, 2, 4, 5]);
  });

  it("are the very same for who blocked nobody", () => {
    const rows = [{ id: "x", created_by: "x" }];
    expect(withoutThem(rows, new Set())).toBe(rows);
    expect(withoutTheirs(rows, new Set())).toBe(rows);
  });
});

describe("what the device remembers", () => {
  it("is one person's, with a mark for the server only while there are any", () => {
    keepBlocks("me", ["a"], 5);
    expect(keptBlocks("me")).toEqual({ uid: "me", ids: ["a"], at: 5 });
    expect(keptBlocks("somebody else")).toBeNull();
    expect(marked()).toBe(true);
    keepBlocks("me", []);
    expect(marked()).toBe(false);
    expect(keptBlocks("me")?.ids).toEqual([]);
  });

  it("is gone after signing out", () => {
    keepBlocks("me", ["a"]);
    forgetBlocks();
    expect(keptBlocks("me")).toBeNull();
    expect(marked()).toBe(false);
  });

  it("is nothing where it cannot be read", () => {
    localStorage.setItem("openscorer-blocks", "{nope");
    expect(keptBlocks("me")).toBeNull();
    localStorage.setItem("openscorer-blocks", JSON.stringify({ uid: "me", ids: "a" }));
    expect(keptBlocks("me")).toBeNull();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => keepBlocks("me", ["a"])).not.toThrow();
  });
});

describe("useBlocked", () => {
  it("asks the server once a day, and nobody who is not signed in", async () => {
    const first = renderHook(() => useBlocked(), { wrapper });
    await waitFor(() => expect(keptBlocks("me")).not.toBeNull());
    first.unmount();
    // Another start of the app.
    queries = new QueryClient();
    renderHook(() => useBlocked(), { wrapper });
    await act(async () => undefined);
    expect(getMyBlocks).toHaveBeenCalledTimes(1);

    auth.user = null;
    const out = renderHook(() => useBlocked(), { wrapper });
    expect(out.result.current.size).toBe(0);
    expect(getMyBlocks).toHaveBeenCalledTimes(1);
  });

  it("knows it at once by the device, and hears of another device's the day after", async () => {
    keepBlocks("me", ["a"], Date.now() - DAY - 1);
    getMyBlocks.mockResolvedValue({ data: ["a", "b"], error: null });
    const { result } = renderHook(() => useBlocked(), { wrapper });
    expect([...result.current]).toEqual(["a"]);
    await waitFor(() => expect([...result.current]).toEqual(["a", "b"]));
    expect(keptBlocks("me")?.ids).toEqual(["a", "b"]);
  });

  it("goes on by what it knows when the server gives no answer", async () => {
    keepBlocks("me", ["a"], 1);
    getMyBlocks.mockResolvedValue({ data: [], error: "Could not load whom you blocked." });
    const { result } = renderHook(() => useBlocked(), { wrapper });
    await waitFor(() => expect(getMyBlocks).toHaveBeenCalled());
    await act(async () => undefined);
    expect([...result.current]).toEqual(["a"]);
    expect(keptBlocks("me")?.ids).toEqual(["a"]);
  });
});

describe("useShownMatches", () => {
  const match = (id: string, team1_id: string, more: object = {}) =>
    ({ id, created_by: "x", match_admins: [], team1_id, team2_id: "t9", ...more }) as unknown as Match;
  const matches = [match("our team's", "t1"), match("mine to score", "t3", { match_admins: ["me"] }), match("theirs", "t3")];
  const squads = new MemoryDataSource({ team_players: [{ id: "1", team_id: "t1", user_id: "me" }] });
  beforeEach(() => {
    squads.readsByTable = {};
    store.client = serverClientFor({ ds: squads, db: null, getUser: async () => null });
  });
  const shownBy = (teamIds?: string[]) => {
    const { result } = renderHook(() => useShownMatches(teamIds), { wrapper });
    return () => result.current(matches).map((m) => m.id);
  };

  it("leaves out what they made, but no match of one's own team, whoever set it up", async () => {
    keepBlocks("me", ["x"]);
    const shown = shownBy();
    await waitFor(() => expect(shown()).toEqual(["our team's", "mine to score"]));
  });

  it("asks for those teams only when somebody is blocked, and not where the page knows them", async () => {
    keepBlocks("me", []);
    expect(shownBy()()).toHaveLength(3);
    keepBlocks("me", ["x"]);
    queries = new QueryClient();
    expect(shownBy(["t1"])()).toEqual(["our team's", "mine to score"]);
    await act(async () => undefined);
    expect(squads.readsByTable).toEqual({});
  });
});

describe("useSetBlocked", () => {
  const both = () => renderHook(() => ({ blocked: useBlocked(), set: useSetBlocked() }), { wrapper });

  it("hides them everywhere at once, and stops following them", async () => {
    queries.setQueryData(followsQueryKey("me"), ["player:a", "team:t"]);
    queries.setQueryData(followingFeedQueryKey("me"), { targets: [] });
    setBlocked.mockResolvedValue({ data: ["a"], error: null });
    const { result } = both();
    await act(async () => expect(await result.current.set("a", true)).toBeNull());
    await waitFor(() => expect([...result.current.blocked]).toEqual(["a"]));
    expect(keptBlocks("me")?.ids).toEqual(["a"]);
    expect(queries.getQueryData(followsQueryKey("me"))).toEqual(["team:t"]);
    expect(queries.getQueryState(followingFeedQueryKey("me"))?.isInvalidated).toBe(true);

    setBlocked.mockResolvedValue({ data: [], error: null });
    await act(async () => expect(await result.current.set("a", false)).toBeNull());
    await waitFor(() => expect(result.current.blocked.size).toBe(0));
    expect(setBlocked.mock.calls).toEqual([["a", true], ["a", false]]);
  });

  it("is not undone by an answer from before it", async () => {
    let answer!: (with_: unknown) => void;
    getMyBlocks.mockReturnValue(new Promise((done) => { answer = done; }));
    setBlocked.mockResolvedValue({ data: ["a"], error: null });
    const { result } = both();
    await act(async () => void (await result.current.set("a", true)));
    await waitFor(() => expect([...result.current.blocked]).toEqual(["a"]));
    await act(async () => {
      answer({ data: [], error: null });
      await new Promise((r) => setTimeout(r, 10));
    });
    expect([...result.current.blocked]).toEqual(["a"]);
    expect(keptBlocks("me")?.ids).toEqual(["a"]);
  });

  it("says what went wrong, and changes nothing", async () => {
    const { result } = both();
    setBlocked.mockResolvedValue({ data: null, error: "You cannot block yourself." });
    await act(async () => expect(await result.current.set("me", true)).toBe("You cannot block yourself."));
    setBlocked.mockRejectedValue(new TypeError("Failed to fetch"));
    await act(async () => expect(await result.current.set("a", true)).toBe(NETWORK_ERROR_MESSAGE));
    expect(result.current.blocked.size).toBe(0);
  });
});

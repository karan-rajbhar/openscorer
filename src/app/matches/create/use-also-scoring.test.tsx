import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberScorer } from "~/lib/offline-match-cache";

vi.mock("../mutations", () => ({ getMatchScorers: vi.fn() }));
/** Whom this person blocked. */
let blocked = new Set<string>();
vi.mock("~/lib/blocks/use-blocks", () => ({ useBlocked: () => blocked }));
import { getMatchScorers } from "../mutations";
import { useAlsoScoring } from "./use-also-scoring";

const person = (id: string, full_name: string) => ({ id, full_name, avatar_url: null });
const [me, per, noor] = [person("me", "Me"), person("per", "Per Dal"), person("noor", "Noor Iqbal")];
const read = vi.mocked(getMatchScorers);
/** The page as it opens: what an earlier one read is not there. */
const open = (before?: string, tournamentId = "") => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 60_000 } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useAlsoScoring("me", tournamentId, before), { wrapper }).result;
};

beforeEach(() => {
  localStorage.clear();
  blocked = new Set();
  read.mockReset().mockResolvedValue({ data: { createdBy: me, matchAdmins: [per, noor], tournamentId: null }, error: null });
});

describe("who scores the next match too", () => {
  it("is everybody who scored the last one here, until they are taken off", async () => {
    rememberScorer("m0", "me");
    const now = open();
    // A quick tap would leave them out.
    expect(now.current).toMatchObject({ loading: true, people: [] });
    await waitFor(() => expect(now.current.loading).toBe(false));
    expect(now.current.people).toEqual([
      { id: "per", name: "Per Dal", on: true },
      { id: "noor", name: "Noor Iqbal", on: true },
    ]);
    expect(now.current.chosen).toEqual({ scorerIds: ["per", "noor"], scorersOf: "m0" });
    act(() => now.current.toggle("per"));
    // Still there, to be put back.
    expect(now.current.people[0]).toEqual({ id: "per", name: "Per Dal", on: false });
    expect(now.current.chosen).toEqual({ scorerIds: ["noor"], scorersOf: "m0" });
    act(() => now.current.toggle("noor"));
    expect(now.current.chosen).toEqual({});
    act(() => now.current.toggle("per"));
    expect(now.current.chosen).toEqual({ scorerIds: ["per"], scorersOf: "m0" });
    // The match just made is the last one now: the page stays with its own.
    rememberScorer("m1", "me");
    act(() => now.current.toggle("noor"));
    expect(now.current.chosen).toMatchObject({ scorersOf: "m0" });
    expect(read.mock.calls).toEqual([["m0"]]);
  });

  it("goes by the match that is played again first, whoever made it", async () => {
    rememberScorer("m0", "me");
    read.mockResolvedValue({ data: { createdBy: per, matchAdmins: [me], tournamentId: null }, error: null });
    const now = open("m5");
    await waitFor(() => expect(now.current.chosen).toEqual({ scorerIds: ["per"], scorersOf: "m5" }));
    expect(read.mock.calls).toEqual([["m5"]]);
  });

  it("is there for who scored a match without being named in it, as one who runs its club", async () => {
    rememberScorer("m0", "me");
    read.mockResolvedValue({ data: { createdBy: per, matchAdmins: [], tournamentId: null }, error: null });
    for (const now of [open(), open("m0")]) {
      await waitFor(() => expect(now.current.chosen).toEqual({ scorerIds: ["per"], scorersOf: "m0" }));
    }
  });

  it("is nobody after a match that this person did not score, or that is gone", async () => {
    read.mockResolvedValue({ data: { createdBy: per, matchAdmins: [noor], tournamentId: null }, error: null });
    const theirs = open("m5");
    read.mockResolvedValue({ data: null, error: "Match not found" });
    const gone = open("m6");
    await waitFor(() => expect([theirs.current.loading, gone.current.loading]).toEqual([false, false]));
    for (const now of [theirs, gone]) expect(now.current).toMatchObject({ people: [], chosen: {} });
  });

  // They score a cup because its organiser has them on the list, or made its matches.
  it("is nobody of a tournament's match outside it, nor of a friendly in a tournament", async () => {
    rememberScorer("m0", "me");
    const inCup = { createdBy: per, matchAdmins: [me, noor], tournamentId: "cup" };
    read.mockResolvedValue({ data: inCup, error: null });
    const [friendly, other, same] = [open(), open(undefined, "cup2"), open(undefined, "cup")];
    await waitFor(() => expect(same.current.chosen).toEqual({ scorerIds: ["per", "noor"], scorersOf: "m0" }));
    read.mockResolvedValue({ data: { ...inCup, tournamentId: null }, error: null });
    const cup = open(undefined, "cup");
    await waitFor(() => expect([friendly, other, cup].map((p) => p.current.loading)).toEqual([false, false, false]));
    for (const now of [friendly, other, cup]) expect(now.current).toMatchObject({ people: [], chosen: {} });
  });

  it("is nobody whom this person blocked since", async () => {
    blocked = new Set(["per"]);
    const now = open("m5");
    await waitFor(() => expect(now.current.chosen).toEqual({ scorerIds: ["noor"], scorersOf: "m5" }));
    expect(now.current.people).toHaveLength(1);
  });

  it("asks nothing before anything was scored here, and does not wait for a lost line", async () => {
    expect(open().current).toMatchObject({ loading: false, people: [], chosen: {} });
    expect(read).not.toHaveBeenCalled();
    read.mockRejectedValue(new Error("offline"));
    const lost = open("m5");
    await waitFor(() => expect(lost.current).toMatchObject({ loading: false, people: [] }));
  });
});

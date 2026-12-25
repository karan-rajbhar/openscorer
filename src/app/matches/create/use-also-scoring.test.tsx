import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberScorer } from "~/lib/offline-match-cache";

vi.mock("../mutations", () => ({ getMatchScorers: vi.fn() }));
import { getMatchScorers } from "../mutations";
import { useAlsoScoring } from "./use-also-scoring";

const person = (id: string, full_name: string) => ({ id, full_name, avatar_url: null });
const [me, per, noor] = [person("me", "Me"), person("per", "Per Dal"), person("noor", "Noor Iqbal")];
const read = vi.mocked(getMatchScorers);
/** The page as it opens: what an earlier one read is not there. */
const open = (before?: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 60_000 } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useAlsoScoring("me", before), { wrapper }).result;
};

beforeEach(() => {
  localStorage.clear();
  read.mockReset().mockResolvedValue({ data: { createdBy: me, matchAdmins: [per, noor] }, error: null });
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
    read.mockResolvedValue({ data: { createdBy: per, matchAdmins: [me] }, error: null });
    const now = open("m5");
    await waitFor(() => expect(now.current.chosen).toEqual({ scorerIds: ["per"], scorersOf: "m5" }));
    expect(read.mock.calls).toEqual([["m5"]]);
  });

  it("is nobody after a match that this person did not score, or that is gone", async () => {
    read.mockResolvedValue({ data: { createdBy: per, matchAdmins: [noor] }, error: null });
    const theirs = open("m5");
    read.mockResolvedValue({ data: null, error: "Match not found" });
    const gone = open("m6");
    await waitFor(() => expect([theirs.current.loading, gone.current.loading]).toEqual([false, false]));
    for (const now of [theirs, gone]) expect(now.current).toMatchObject({ people: [], chosen: {} });
  });

  it("asks nothing before anything was scored here, and does not wait for a lost line", async () => {
    expect(open().current).toMatchObject({ loading: false, people: [], chosen: {} });
    expect(read).not.toHaveBeenCalled();
    read.mockRejectedValue(new Error("offline"));
    const lost = open("m5");
    await waitFor(() => expect(lost.current).toMatchObject({ loading: false, people: [] }));
  });
});

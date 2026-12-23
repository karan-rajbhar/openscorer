import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";

vi.mock("server-only", () => ({}));
// The app has its own copy of React: its hooks run in the one that draws here.
vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));
const ds = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("~/lib/firebase/client", () => ({
  createClient: () => serverClientFor({ ds: ds.current as MemoryDataSource, db: null, getUser: async () => null }),
  getFirebaseDb: () => ({}),
}));
vi.mock("~/app/matches/queries", () => ({}));
vi.mock("~/app/follows/actions", () => ({}));

import { partsMs } from "../../../mobile/src/data/list-query";
import { useMyMatches } from "../../../mobile/src/data/matches";

const MINUTE = 60_000;
const NOW = Date.parse("2026-10-24T09:00:00Z");
const WHO = { id: "me", teamIds: [] };
const team = (id: string) => ({ id, name: `Team ${id}`, short_name: id, logo_url: null });
const later = (minutes: number) => void vi.setSystemTime(Date.now() + minutes * MINUTE);

let source: MemoryDataSource;
let queries: QueryClient;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  source = new MemoryDataSource({
    matches: Array.from({ length: 65 }, (_, i) => ({
      id: `m${String(i).padStart(2, "0")}`, title: `Match ${i}`, status: "scheduled", scheduled_at: new Date(NOW + i * 24 * 60 * MINUTE).toISOString(),
      team1_id: "a", team2_id: "b", team1_snapshot: team("a"), team2_snapshot: team("b"), innings_summary: [], match_admins: ["me"],
    })),
  });
  ds.current = source;
  queries = new QueryClient();
});
afterEach(() => {
  queries.clear();
  vi.useRealTimers();
});

/** Somebody's fixtures, read on to three parts of twenty. */
async function readOn() {
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>;
  const { result, rerender } = renderHook((on: boolean) => useMyMatches(WHO, "scheduled", on), { wrapper, initialProps: true });
  await waitFor(() => expect(result.current.matches).toHaveLength(20));
  expect(partsMs(result.current)).toBe(5 * MINUTE);
  for (const length of [40, 60]) {
    act(() => void result.current.fetchNextPage());
    await waitFor(() => expect(result.current.matches).toHaveLength(length));
  }
  let before = source.billedReads;
  /** What was read since it was last asked. */
  const reads = async () => {
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const read = source.billedReads - before;
    before = source.billedReads;
    return read;
  };
  return { list: () => result.current, look: rerender, reads };
}

describe("a list of matches that was read on", () => {
  it("costs nothing when its tab is looked at again, or the network is back", async () => {
    const { list, look, reads } = await readOn();
    look(false);
    later(6);
    look(true);
    expect(await reads()).toBe(0);
    window.dispatchEvent(new Event("offline"));
    later(6);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(await reads()).toBe(0);
    expect(list().matches).toHaveLength(60);
  });

  it("does not stay as it was for good: after an hour it begins with its first part", async () => {
    const { list, reads } = await readOn();
    await source.update("matches", "m00", { status: "completed" });
    await reads();
    expect(partsMs(list())).toBe(60 * MINUTE);
    act(() => void list().refetch());
    // One more than it shows, to know whether there are others.
    expect(await reads()).toBe(21);
    expect(list().matches.map((m) => m.id)).toEqual(Array.from({ length: 20 }, (_, i) => `m${String(i + 1).padStart(2, "0")}`));
  });

  it("has its news before its next part, when that is asked for meanwhile, and reads each once", async () => {
    const { list, reads } = await readOn();
    await source.update("matches", "m00", { status: "completed" });
    await reads();
    const query = source.query.bind(source);
    vi.spyOn(source, "query").mockImplementation(async (...asked) => {
      await new Promise((r) => setTimeout(r, 100));
      return query(...asked);
    });
    act(() => void list().refetch());
    await waitFor(() => expect(list().isRefetching).toBe(true));
    // Tapped twice, as nothing seems to happen.
    act(() => { for (let taps = 0; taps < 2; taps++) void list().fetchNextPage(); });
    await waitFor(() => expect(list().matches).toHaveLength(40));
    expect(list().matches[0]!.id).toBe("m01");
    expect(await reads()).toBe(2 * 21);
  });

  it("stays whole while there is no network to read it by", async () => {
    const { list, reads } = await readOn();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => void list().refetch());
    expect(await reads()).toBe(0);
    expect(list().matches).toHaveLength(60);
  });
});

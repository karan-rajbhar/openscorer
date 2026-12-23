import { focusManager, InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";

const ds = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("~/lib/firebase/client", () => ({
  createClient: () => serverClientFor({ ds: ds.current as MemoryDataSource, db: null, getUser: async () => null }),
}));

import { nextPart } from "../../../mobile/src/data/list-query";
import { matchPages, readAgain } from "../../../mobile/src/data/match-pages";

const DAY = 86_400_000;
const snap = (id: string) => ({ id, name: `Team ${id}`, short_name: id, logo_url: null });

let memory: MemoryDataSource;
let client: QueryClient;
let stop: () => void;
let observer: InfiniteQueryObserver<unknown, Error, { pages: { matches: { id: string }[] }[] }, readonly unknown[], never>;

/** A club of 90 matches, its Matches tab open. */
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00:00Z") });
  memory = new MemoryDataSource({
    matches: Array.from({ length: 90 }, (_, i) => ({
      id: `m${i}`, status: "completed", club_id: "c1", team1_id: "t1", team2_id: "t2", team1_snapshot: snap("t1"), team2_snapshot: snap("t2"),
      scheduled_at: new Date(Date.now() - (i + 1) * DAY).toISOString(), innings_summary: [],
    })),
    tournaments: [], teams: [],
  });
  ds.current = memory;
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  client.mount();
  observer = new InfiniteQueryObserver(client, matchPages("club", "c1") as never) as never;
  stop = observer.subscribe(() => undefined);
  await settled();
});
afterEach(() => {
  stop();
  client.unmount();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

const settled = () => vi.waitFor(() => expect(client.isFetching()).toBe(0));
const cost = async (work: () => unknown) => {
  const before = memory.billedReads;
  await work();
  await settled();
  return memory.billedReads - before;
};
/** Another app for an hour, and back. */
const comeBack = () => {
  focusManager.setFocused(false);
  vi.setSystemTime(Date.now() + 3_600_000);
  focusManager.setFocused(true);
};
const shown = () => observer.getCurrentResult().data!.pages.flatMap((p) => p.matches).length;

describe("a club's matches, read on", () => {
  beforeEach(async () => {
    for (let i = 0; i < 3; i++) await observer.fetchNextPage();
    expect(shown()).toBe(80);
  });

  it("stay as they were read when the app comes back", async () => {
    expect(await cost(comeBack)).toBe(0);
    expect(shown()).toBe(80);
  });

  it("are not read again for a member or a season that changed", async () => {
    expect(await cost(() => client.invalidateQueries({ queryKey: ["app"] }))).toBe(0);
  });

  it("begin anew when the page is pulled down, with all else about the club", async () => {
    const [mine, other] = [["app", "club", "c1"], ["app", "club", "c2"]];
    for (const key of [mine, other]) client.setQueryData(key, {});
    expect(await cost(() => readAgain(client as never, "club", "c1"))).toBe(20);
    expect(shown()).toBe(20);
    expect([mine, other].map((key) => client.getQueryState(key)!.isInvalidated)).toEqual([true, false]);
  });

  it("have their news before older ones, when those are asked for meanwhile", async () => {
    await memory.update("matches", "m0", { status: "abandoned" });
    expect(await cost(() => {
      void readAgain(client as never, "club", "c1");
      const list = observer.getCurrentResult() as never;
      expect(list).toMatchObject({ isRefetching: true });
      return Promise.all([nextPart(list), nextPart(list)]);
    })).toBe(40);
    expect(shown()).toBe(40);
    expect(observer.getCurrentResult().data!.pages[0]!.matches[0]).toMatchObject({ id: "m0", status: "abandoned" });
  });

  it("are read again for a match that was added", async () => {
    expect(await cost(() => client.invalidateQueries({ queryKey: ["matches"] }))).toBe(80);
  });
});

describe("a club's latest matches", () => {
  it("are read again when the app comes back", async () => {
    expect(await cost(comeBack)).toBe(20);
  });
});

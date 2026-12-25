// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { client } = vi.hoisted(() => ({ client: { now: null as unknown } }));
vi.mock("server-only", () => ({}));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => client.now }));

import type { OverlaySnapshots } from "~/components/overlay/types";
import { MemoryDataSource, type DataSource, type Doc } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { clearMetadataCache } from "~/lib/metadata-cache";
import { getOverlaySnapshots } from "~/app/overlay/snapshot-actions";
import { GET } from "./route";

const OF_THE_CUP = "950e8400-e29b-41d4-a716-446655440003";
const ON_ITS_OWN = "950e8400-e29b-41d4-a716-446655440008";
const NOBODY = "950e8400-e29b-41d4-a716-446655440099";

const seed = () => JSON.parse(readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8")) as Record<string, Doc[]>;
const as = (ds: DataSource, uid: string | null = null) => {
  client.now = serverClientFor({ ds, db: null, getUser: async () => (uid ? { id: uid } : null) } as Parameters<typeof serverClientFor>[0]);
};
let ds: MemoryDataSource;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2024-07-30T09:00:00.000Z") });
  clearMetadataCache();
  ds = new MemoryDataSource(seed());
  as(ds);
});
afterEach(() => void vi.useRealTimers());

async function get(matchId: string) {
  const res = await GET(new Request("http://localhost/") as never, { params: Promise.resolve({ matchId }) });
  const body = (await res.json()) as { snapshots?: OverlaySnapshots; error?: string };
  return { status: res.status, cache: res.headers.get("cache-control"), ...body };
}

describe("GET /api/overlay/match/[matchId]/tables", () => {
  it("gives anybody the tournament's table, both lists of leaders and the next match", async () => {
    const { status, cache, snapshots } = await get(OF_THE_CUP);
    expect(status).toBe(200);
    expect(cache).toContain("max-age=60");
    expect(snapshots!.pointsTable!.rows).toHaveLength(4);
    // This match's two are marked.
    expect(snapshots!.pointsTable!.rows.filter((r) => r.highlight)).toHaveLength(2);
    expect(snapshots).toMatchObject({ leaderboard: { title: "Most runs" }, mostWickets: { title: "Most wickets" }, nextFixture: { startsAt: "2024-08-10T14:00:00.000Z" } });
    expect(Object.keys(snapshots!.series!).length).toBeGreaterThan(0);
  });

  it("asks the database once a minute", async () => {
    await get(OF_THE_CUP);
    const once = ds.billedReads;
    await get(OF_THE_CUP);
    expect(ds.billedReads).toBe(once);
    vi.setSystemTime(Date.now() + 61_000);
    await get(OF_THE_CUP);
    expect(ds.billedReads).toBe(2 * once);
  });

  it("has nothing for a match of no tournament, and no answer for one that is none", async () => {
    expect(await get(ON_ITS_OWN)).toMatchObject({ status: 200, snapshots: {} });
    for (const id of [NOBODY, "test", "../x"]) {
      expect(await get(id)).toEqual({ status: 404, cache: "no-store", error: "not_found" });
    }
  });

  it("does not keep what could not be read", async () => {
    const failing = Object.assign(Object.create(ds) as MemoryDataSource, {
      query: async () => {
        throw new Error("did not answer");
      },
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    as(failing);
    expect(await get(OF_THE_CUP)).toMatchObject({ status: 503, cache: "no-store" });
    as(ds);
    expect(await get(OF_THE_CUP)).toMatchObject({ status: 200 });
  });
});

describe("the control room's own reading", () => {
  it("is the same data, for the match's producers", async () => {
    const { created_by } = (await ds.getById("matches", OF_THE_CUP)) as unknown as { created_by: string };
    const { snapshots } = await get(OF_THE_CUP);
    as(ds, created_by);
    expect(await getOverlaySnapshots(OF_THE_CUP)).toEqual({ data: snapshots, error: null });
    // One list was asked for by name before there were two.
    expect((await getOverlaySnapshots(OF_THE_CUP, "wickets")).data!.leaderboard).toEqual(snapshots!.mostWickets);
    as(ds, "a stranger");
    expect(await getOverlaySnapshots(OF_THE_CUP)).toMatchObject({ data: null, error: "Only this match's producers can do that" });
    as(ds);
    expect(await getOverlaySnapshots(OF_THE_CUP)).toMatchObject({ data: null, error: "You must be logged in" });
  });

  it("says what is missing", async () => {
    const { created_by } = (await ds.getById("matches", ON_ITS_OWN)) as unknown as { created_by: string };
    as(ds, created_by);
    expect(await getOverlaySnapshots(ON_ITS_OWN)).toEqual({ data: null, error: "This match is not part of a tournament" });
  });
});

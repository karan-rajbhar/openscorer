import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

/** Each read of `table/id` waits until the test answers it. */
const reads = new Map<string, (doc: unknown) => void>();
/** What is followed, and how a new version of it comes in. */
const followed = new Map<string, (doc: Record<string, unknown>) => void>();
/** The innings whose overs were read. */
const overs: string[] = [];
vi.mock("firebase/firestore", async (original) => ({
  ...(await original<typeof import("firebase/firestore")>()),
  collection: () => ({}),
  where: (_field: string, _op: string, id: string) => id,
  query: (_from: unknown, id: string) => id,
  getDocs: async (id: string) => (overs.push(id), { docs: [] }),
}));
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, table: string, id: string, { next }: { next: (doc: Record<string, unknown>) => void }) => {
    followed.set(`${table}/${id}`, next);
    return () => {};
  },
  readDoc: (_db: unknown, table: string, id: string) =>
    new Promise((resolve) => reads.set(`${table}/${id}`, resolve)),
}));

import { DEMO_MATCH_DETAILS } from "~/app/overlay/[matchId]/demo-data";
import { buildLiveScorecard } from "~/lib/firebase/live-scorecard";
import { DESK } from "~/lib/overlay/desk";
import { clearOverlayDocCache, showsScorecard, useDocWhenShown, useStageMatch } from "./overlay-data";

afterEach(() => {
  reads.clear();
  followed.clear();
  overs.length = 0;
  clearOverlayDocCache();
});

describe("the scorecard as it is now", () => {
  it("is read for every chart that is up", () => {
    const charts = DESK.find((g) => g.id === "charts")!.parts.flatMap((p) => p.entries.map((e) => e.puts[0].split(":")[1]));
    expect(charts).toContain("48");
    expect(charts.filter((view) => !showsScorecard(view, null))).toEqual([]);
  });
});

describe("useDocWhenShown", () => {
  it("never shows the previous player's document while the next one is read", async () => {
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) =>
        useDocWhenShown<{ runs: number }>("player_career_stats", id, true),
      { initialProps: { id: "striker" } },
    );
    expect(result.current).toEqual({ data: null, loaded: false });
    await act(async () => reads.get("player_career_stats/striker")!({ runs: 812 }));
    expect(result.current).toEqual({ data: { runs: 812 }, loaded: true });

    // The strike changes: nothing until the new batter's figures land.
    rerender({ id: "non-striker" });
    expect(result.current).toEqual({ data: null, loaded: false });
    await act(async () =>
      reads.get("player_career_stats/non-striker")!({ runs: 95 }),
    );
    expect(result.current).toEqual({ data: { runs: 95 }, loaded: true });

    // Back to the first: its read is kept.
    rerender({ id: "striker" });
    expect(result.current).toEqual({ data: { runs: 812 }, loaded: true });
  });
});

describe("useStageMatch", () => {
  const ID = "33333333-2222-4333-8444-777777777777";
  const match = { ...DEMO_MATCH_DETAILS, id: ID };
  const innings = match.innings!;

  it("reads for the card that comes next by itself, so it does not come in empty", async () => {
    type Soon = { view: string | null; card: string } | null;
    const { result, rerender } = renderHook(
      ({ soon }: { soon: Soon }) => useStageMatch(ID, match, { view: null, card: "none", soon }),
      { initialProps: { soon: null as Soon } },
    );
    expect([...followed.keys()]).toEqual([]);
    // A table has no need of it.
    rerender({ soon: { view: "20", card: "none" } });
    expect([...followed.keys()]).toEqual([]);
    rerender({ soon: { view: "21", card: "none" } });
    expect([...followed.keys()]).toEqual([`live_scorecard/${ID}`]);
    // A chart's balls are read when it is known how far the innings are.
    expect(overs).toEqual([]);
    const now = innings.map((i) => ({ ...i, total_runs: (i.total_runs ?? 0) + 6, batting: [], bowling: [] }));
    const card = buildLiveScorecard({ matchId: ID, innings: now as never, nameOf: () => null, version: 1, now: "2026-11-10T00:00:00.000Z" });
    await act(async () => followed.get(`live_scorecard/${ID}`)!(card as never));
    expect(overs).toEqual(innings.map((i) => i.id));
    const runs = (of: typeof now | undefined) => of?.map((i) => `${i.id} ${i.total_runs}`).sort();
    expect(runs(result.current?.innings as typeof now)).toEqual(runs(now));
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, type ComponentType, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
const state: { client: unknown; ds: unknown } = { client: null, ds: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));

import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { LivePerformanceCard } from "~/components/players/live-performance-card";
import { PlayerActivityTabs } from "~/components/players/player-activity-tabs";
import { FORMER_PLAYER } from "~/lib/former-player";
import PlayerPage, { generateMetadata } from "./page";

const seed = JSON.parse(
  readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8"),
) as Record<string, Doc[]>;
const liveMatch = seed.matches!.find((m) => m.status === "live")!;
const current = seed.innings!.find(
  (i) => i.match_id === liveMatch.id && !i.is_completed,
)!;
const batter = (
  current.batting as { user_id: string; runs_scored: number }[]
)[0]!;
const bowler = (current.bowling as { user_id: string }[])[0]!;

/** A component's props in a rendered server component tree. */
function propsOf<P>(node: ReactNode, type: ComponentType<P>): P | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = propsOf(child, type);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  if (node.type === type) return node.props as P;
  const props = node.props as {
    children?: ReactNode;
    /** PlayerActivityTabs' first tab. */
    statistics?: ReactNode;
    /** SeasonStatistics' slot under the headline tiles. */
    between?: ReactNode;
  };
  return (
    propsOf(props.children, type) ??
    propsOf(props.statistics, type) ??
    propsOf(props.between, type)
  );
}

async function render(userId: string) {
  const ds = new MemoryDataSource(seed);
  state.client = serverClientFor({ ds, db: null, getUser: async () => null });
  const before = ds.billedReads;
  const tree = await PlayerPage({
    params: Promise.resolve({ id: userId }),
    searchParams: Promise.resolve({}),
  });
  const card = propsOf(tree, LivePerformanceCard)?.performances ?? null;
  return { card, reads: ds.billedReads - before, ds };
}

describe("the page of somebody who deleted their account", () => {
  it("is not there, by its own address or that of who became them", async () => {
    const { ds } = await render(batter.user_id);
    await ds.insert("users", [{ id: batter.user_id, full_name: FORMER_PLAYER, is_former: true }]);
    await ds.insert("player_merges", [{ id: "was-added-by-name", to: batter.user_id, matches: [], squads: [], profile: { id: "was-added-by-name" } }]);
    state.ds = ds;
    const open = (id: string) => PlayerPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });
    await expect(open(batter.user_id)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("was-added-by-name")).rejects.toThrow(`NEXT_REDIRECT /players/${batter.user_id}`);
    expect(await generateMetadata({ params: Promise.resolve({ id: batter.user_id }) })).toEqual({ title: "Player" });
  });
});

describe("player page: innings in progress", () => {
  it("shows a batter's live figures from live_scorecard", async () => {
    const { card } = await render(batter.user_id);
    expect(card).not.toBeNull();
    expect(card![0]).toMatchObject({
      matchId: liveMatch.id,
      match: { id: liveMatch.id },
      batting: [{ inningsId: current.id, runs: batter.runs_scored }],
    });
  });

  it("shows a bowler's live figures", async () => {
    const { card } = await render(bowler.user_id);
    expect(card![0]!.bowling).toHaveLength(1);
  });

  it("costs one read per live match once the doc exists", async () => {
    const first = await render(batter.user_id);
    // Built on the first view (it predates the seed); later views read it.
    expect(await first.ds.getById("live_scorecard", liveMatch.id)).toBeTruthy();
    state.client = serverClientFor({
      ds: first.ds,
      db: null,
      getUser: async () => null,
    });
    const without = new MemoryDataSource({
      ...seed,
      matches: seed.matches!.map((m) =>
        m.id === liveMatch.id ? { ...m, status: "completed" } : m,
      ),
    });
    const base = async (ds: MemoryDataSource) => {
      state.client = serverClientFor({
        ds,
        db: null,
        getUser: async () => null,
      });
      const before = ds.billedReads;
      await PlayerPage({
        params: Promise.resolve({ id: batter.user_id }),
        searchParams: Promise.resolve({}),
      });
      return ds.billedReads - before;
    };
    expect((await base(first.ds)) - (await base(without))).toBe(1);
  });

  it("shows nothing for a player not in the live match", async () => {
    const inLive = new Set(
      (seed.player_matches ?? [])
        .filter((pm) => pm.match_id === liveMatch.id)
        .map((pm) => pm.user_id),
    );
    for (const inn of seed.innings!.filter(
      (i) => i.match_id === liveMatch.id,
    )) {
      for (const r of [
        ...((inn.batting as { user_id: string }[]) ?? []),
        ...((inn.bowling as { user_id: string }[]) ?? []),
      ]) {
        inLive.add(r.user_id);
      }
    }
    const other = seed.users!.find((u) => !inLive.has(u.id))!;
    const { card } = await render(other.id);
    expect(card).toBeNull();
  });
});

describe("player page: the matches listed", () => {
  it("come with who went through where nobody won", async () => {
    const tied = seed.matches!.find((m) => m.result_type === "tie")!;
    const through = { team_ids: [tied.team1_id], cup: false };
    const ds = new MemoryDataSource({
      ...seed,
      matches: seed.matches!.map((m) => (m === tied ? { ...m, through } : m)),
    });
    state.client = serverClientFor({ ds, db: null, getUser: async () => null });
    const one = seed.player_matches!.find((pm) => pm.match_id === tied.id)!;
    const tree = await PlayerPage({
      params: Promise.resolve({ id: String(one.user_id) }),
      searchParams: Promise.resolve({ tab: "matches" }),
    });
    const props = propsOf(tree, PlayerActivityTabs)!;
    const said = expect.objectContaining({ id: tied.id, through });
    expect(props.matches).toContainEqual(said);
    // Also beside what they did in it.
    const innings = [...props.batting, ...props.bowling].map((p) => p.match);
    expect(innings).toContainEqual(said);
  });
});

describe("player page: which player the URL names", () => {
  // Real accounts carry a Firebase Auth uid: 28 mixed-case characters.
  const UID = "w4RVc8WK0UbGVm8jb2O1iUoGv1S2";
  const open = async (id: string) => {
    const ds = new MemoryDataSource({
      ...seed,
      users: [
        ...seed.users!,
        { id: UID, full_name: "Uid Player", username: "uid_player" },
      ],
      player_merges: [
        { id: "p-gone", username: "edvin_1", to: UID, squads: [] },
        // Their matches are still moving: they are there themselves.
        { id: batter.user_id, username: null, to: UID, squads: null },
      ],
    });
    state.ds = ds;
    state.client = serverClientFor({ ds, db: null, getUser: async () => null });
    return PlayerPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({}),
    });
  };

  it("opens a player by their Firebase uid, case kept", async () => {
    await expect(open(UID)).resolves.toBeTruthy();
  });

  it("does not match an id by another case", async () => {
    await expect(open(UID.toLowerCase())).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("opens a player by @handle", async () => {
    await expect(open("@Uid_Player")).resolves.toBeTruthy();
  });

  it("sends an old bare handle to the canonical address", async () => {
    await expect(open("uid_player")).rejects.toThrow(
      "NEXT_REDIRECT /players/@uid_player",
    );
  });

  it("404s for nobody", async () => {
    await expect(open("nobody_here")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it.each(["p-gone", "@edvin_1", "%40edvin_1"])("leads from a player added by name to whom they have become (%s)", async (id) => {
    await expect(open(id)).rejects.toThrow(`NEXT_REDIRECT /players/${UID}`);
  });

  it("shows a player whose matches are still moving", async () => {
    await expect(open(batter.user_id)).resolves.toBeTruthy();
  });
});

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, renderHook } = await import("@testing-library/react");

/** What is on the lock screen. As on an iPhone: the page that a tap opens stays the one it was started with. */
let there: { score: string; url: string } | null = null;

const APP = "../../../mobile";
for (const [name, from] of [["react", "react"], ["zustand/esm/index.mjs", "zustand"], ["zustand/esm/middleware.mjs", "zustand/middleware"]]) {
  vi.doMock(`${APP}/node_modules/${name}`, () => vi.importActual(from!));
}
vi.doMock(`${APP}/node_modules/react-native`, () => ({ AppState: { addEventListener: () => ({ remove: () => undefined }) }, Linking: {} }));
vi.doMock("@/bridge/toast", () => parts);
vi.doMock(`${APP}/src/live/score`, () => ({ liveScoreOf: (s: { score?: string }) => (s.score ? { score: s.score } : null) }));
vi.doMock(`${APP}/src/live/surface`, () => ({
  mayShow: async () => true,
  show: async ({ score }: { score: string }, url: string) => { there = { url: there?.url ?? url, score }; },
  clear: async () => { there = null; },
}));

const { startLockScreen, useLockScreenScore } = (await import(`${APP}/src/live/use-lock-screen` as string)) as { startLockScreen: () => () => void; useLockScreenScore: (s: object) => void };

/** A scoring page: `score` null when nothing is live in its match. */
const open = (matchId: string, first: string | null) => {
  const { rerender, unmount } = renderHook(({ score }) => useLockScreenScore({ matchId, isScorer: true, score }), { initialProps: { score: first } });
  return { now: (score: string | null) => rerender({ score }), close: unmount };
};
const settled = () => act(async () => { await new Promise((done) => setTimeout(done)); });
const of = (matchId: string, score: string) => ({ score, url: `openscorer://matches/${matchId}/score` });

beforeEach(async () => { startLockScreen(); await settled(); });
afterEach(async () => { cleanup(); await settled(); });

describe("the score on the lock screen, with two scoring pages open", () => {
  it("is of the one opened last, and the other one's again as soon as that is closed", async () => {
    const under = open("m1", "40/2");
    await settled();
    expect(there).toEqual(of("m1", "40/2"));
    const over = open("m2", "7/0");
    await settled();
    expect(there).toEqual(of("m2", "7/0"));
    over.close();
    await settled();
    expect(there).toEqual(of("m1", "40/2"));
    under.close();
    await settled();
    expect(there).toBeNull();
  });

  it("stays the upper one's when somebody else scores in the match under it", async () => {
    const under = open("m1", "40/2");
    const over = open("m2", "7/0");
    under.now("44/2");
    await settled();
    expect(there).toEqual(of("m2", "7/0"));
    over.close();
    await settled();
    expect(there).toEqual(of("m1", "44/2"));
  });

  it("is of the one under it, once the upper one's match is over", async () => {
    open("m1", "40/2");
    const over = open("m2", "7/0");
    over.now(null);
    await settled();
    expect(there).toEqual(of("m1", "40/2"));
  });
});

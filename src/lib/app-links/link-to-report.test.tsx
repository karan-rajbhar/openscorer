// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

// As in `app-auction/run-page.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, render } = await import("@testing-library/react");

const APP = "../../../mobile";
/** The page: whether it is in front, and what the link asks of it. */
const page = { front: true, asked: {} as Record<string, string | undefined> };
const opened: Match[] = [];

vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/expo-router`, () => ({
  useLocalSearchParams: () => page.asked,
  useIsFocused: () => page.front,
  router: { setParams: (more: object) => { page.asked = { ...page.asked, ...more }; } },
}));
vi.doMock("@/links/use-asked", () => vi.importActual(`${APP}/src/links/use-asked`));
vi.doMock("@/files/app-files", () => vi.importActual(`${APP}/src/files/app-files`));
vi.doMock(`${APP}/src/matches/match-sheet-store`, () => ({ openShare: (match: Match) => void opened.push(match) }));

interface Read { dataUpdatedAt: number; refetch: () => Promise<{ data?: Match | null }> }
const { LinkToReport } = (await import(`${APP}/src/matches/link-to-report` as string)) as { LinkToReport: ComponentType<{ match: Match; read: Read }> };

const at = (status: "scheduled" | "live" | "completed", runs: number) =>
  makeMatch({ status, innings: status === "scheduled" ? [] : [makeInnings({ total_runs: runs, total_balls: runs })] });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** What the site has by now, and how long it takes to say so. */
const read = (age: number, now?: Match, takes = 300): Read => ({
  dataUpdatedAt: Date.now() - age,
  refetch: vi.fn(() => new Promise<{ data?: Match }>((ok) => { if (now) setTimeout(ok, takes, { data: now }); })),
});

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(page, { front: true, asked: { report: "1" } });
  opened.length = 0;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("a link to a match's report", () => {
  it("opens the sheet with it at once where the match was just read, and only once", async () => {
    const its = read(1_000, at("completed", 160));
    const match = at("completed", 160);
    const view = render(<LinkToReport match={match} read={its} />);
    await pass(0);
    expect(opened).toEqual([match]);
    expect(its.refetch).not.toHaveBeenCalled();
    view.rerender(<LinkToReport match={match} read={its} />);
    await pass(10_000);
    expect(opened).toHaveLength(1);
  });

  // It was open in the background since before the last ball, or the first.
  it.each([["live", 45], ["scheduled", 0]] as const)("reads a page that was left open anew first: it was %s", async (status, runs) => {
    const now = at("completed", 160);
    render(<LinkToReport match={at(status, runs)} read={read(10 * 60_000, now)} />);
    await pass(100);
    expect(opened).toEqual([]);
    await pass(300);
    expect(opened).toEqual([now]);
  });

  it("does not wait for a signal: after five seconds it takes what is there", async () => {
    const old = at("live", 45);
    render(<LinkToReport match={old} read={read(10 * 60_000)} />);
    await pass(5_000);
    expect(opened).toEqual([old]);
  });

  it("opens nothing before the first ball, or over another page", async () => {
    render(<LinkToReport match={at("scheduled", 0)} read={read(0)} />);
    await pass(10_000);
    cleanup();
    page.asked = { report: "1" };
    const its = read(10 * 60_000, at("completed", 160));
    const view = render(<LinkToReport match={at("live", 45)} read={its} />);
    page.front = false;
    view.rerender(<LinkToReport match={at("live", 45)} read={its} />);
    await pass(10_000);
    expect(opened).toEqual([]);
  });
});

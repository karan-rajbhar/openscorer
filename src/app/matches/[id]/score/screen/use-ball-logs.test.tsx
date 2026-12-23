import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { enqueueAction, type QueuedAction } from "~/lib/offline-queue";
import { getMatchBallLog } from "../../../queries";
import type { LoggedBall } from "../ball-correction";
import { ballLogsOf, useBallLogs } from "./use-ball-logs";

vi.mock("../../../queries", () => ({ getMatchBallLog: vi.fn() }));

const ball = (id: string, runs: number): LoggedBall => ({
  id,
  innings_id: "i1",
  over_number: 0,
  runs_scored: runs,
  extras: 0,
  bowler_id: "w1",
});
const four = {
  queueId: "q1",
  matchId: "m1",
  type: "updateBall",
  enqueuedAt: 3000,
  payload: {
    ballId: "b1",
    runsScored: 4,
    extras: 0,
    extraType: null,
    isWicket: false,
    dismissalType: null,
  },
} satisfies QueuedAction;

describe("the match's ball logs", () => {
  let client: QueryClient;
  const open = () =>
    renderHook(() => useBallLogs("m1"), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
  const key = (match: string, version: string) => [
    ...ballLogsOf(match),
    version,
  ];
  const read = (match: string, version: string, updatedAt: number) =>
    client.setQueryData(key(match, version), [ball("b1", 1), ball("b2", 0)], {
      updatedAt,
    });
  const runs = (match: string, version: string) =>
    client
      .getQueryData<LoggedBall[]>(key(match, version))
      ?.map((b) => b.runs_scored);

  beforeEach(() => {
    localStorage.clear();
    client = new QueryClient();
  });

  it("hold a correction as soon as it is saved, and stay as old as they are", () => {
    read("m1", "v1", 1000);
    read("m1", "v2", 2000);
    read("m2", "v1", 2000);
    open().result.current.onSaved(four);
    expect([runs("m1", "v1"), runs("m1", "v2"), runs("m2", "v1")]).toEqual([
      [4, 0],
      [4, 0],
      [1, 0],
    ]);
    // The newest one stands in while the log is read again.
    expect(
      ["v1", "v2"].map(
        (v) => client.getQueryState(key("m1", v))?.dataUpdatedAt,
      ),
    ).toEqual([1000, 2000]);
    expect(client.getQueryState(key("m1", "v2"))?.isInvalidated).toBe(false);
  });

  it("are read again when the other scorer can have corrected it since, too", () => {
    read("m1", "v3", 4000);
    open().result.current.onSaved(four);
    expect(client.getQueryState(key("m1", "v3"))?.isInvalidated).toBe(true);
  });

  it("hold a correction that was saved while they were read", async () => {
    let answer: (balls: LoggedBall[]) => void = () => undefined;
    vi.mocked(getMatchBallLog).mockImplementation(
      () =>
        new Promise(
          (resolve) =>
            (answer = (data) => resolve({ data: data as never, error: null })),
        ),
    );
    const { fetchBallLog, onSaved } = open().result.current;
    const reading = fetchBallLog();
    onSaved(four);
    answer([ball("b1", 1)]);
    expect(await reading).toEqual([
      expect.objectContaining({ id: "b1", runs_scored: 4 }),
    ]);
  });

  it("go with the screen when a correction is still to be sent, and stay otherwise", () => {
    read("m1", "v1", 1000);
    open().unmount();
    expect(runs("m1", "v1")).toEqual([1, 0]);
    enqueueAction("m1", "updateBall", four.payload);
    open().unmount();
    expect(runs("m1", "v1")).toBeUndefined();
  });
});

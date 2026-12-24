import { beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn());
vi.mock("~/app/matches/queries", () => ({ getFullMatchForExport: read }));

import { ballFile } from "../../../mobile/src/matches/ball-file";
import { whyFailed } from "../../../mobile/src/ui/load-state";
import { makeInnings, makeMatch } from "~/test/factories";

const over = { status: "completed", actual_start_time: "2026-07-20T10:00:00.000Z", innings: [makeInnings({ total_balls: 2, is_completed: true })] } as const;
const played = makeMatch({ ...over, innings: [...over.innings] });
const ball = (seq: number, runs_scored: number) => ({ id: `b${seq}`, match_id: "m1", innings_id: "inn-1", seq, over_number: 0, ball_number: seq, batsman_id: "p1", non_striker_id: "p2", bowler_id: "p3", runs_scored, extras: 0, extra_type: null, is_wicket: false });
const withBalls = { ...played, innings: [{ ...played.innings![0]!, ball_by_ball: [ball(1, 4), ball(2, 1)] }] };

beforeEach(() => read.mockReset().mockResolvedValue({ data: withBalls, error: null }));

/** The app makes it itself. */
const made = async () => (ballFile(played)!.from as () => Promise<string>)();

describe("the ball-by-ball file of a match", () => {
  it("is there for everybody once the match is over, if a ball was bowled in it", () => {
    expect(ballFile(played)).toMatchObject({ kind: "json", called: "the ball-by-ball file", name: "Royal Tigers v Coastal Kings, 20 Jul 2026, ball by ball" });
    for (const status of ["scheduled", "live", "abandoned"] as const) expect(ballFile({ ...played, status })).toBeNull();
    expect(ballFile(makeMatch({ status: "completed", innings: [] }))).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it("holds every ball, read when somebody wants it", async () => {
    const file = JSON.parse(await made()) as { info: { teams: string[] }; innings: { overs: { deliveries: { runs: { batter: number } }[] }[] }[] };
    expect(read).toHaveBeenCalledWith("m1");
    expect(file.info.teams).toEqual(["Royal Tigers", "Coastal Kings"]);
    expect(file.innings[0]!.overs[0]!.deliveries.map((d) => d.runs.batter)).toEqual([4, 1]);
  });

  /** What the one who waits for it is told. */
  const told = () => made().then(() => "a file", whyFailed);

  it("is never an empty one: it says why there is none", async () => {
    read.mockRejectedValue(new Error("Network request failed"));
    expect(await told()).toBe("Check your connection and try again.");
    read.mockResolvedValue({ data: null, error: "Something broke" });
    expect(await told()).toContain("a mistake on our side");
    // The match was read and its balls were not.
    read.mockResolvedValue({ data: played, error: null });
    expect(await told()).toContain("a mistake on our side");
  });
});

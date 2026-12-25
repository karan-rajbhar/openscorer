import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("~/app/matches/queries", () => ({}));

import { goingOn, sidesInBattingOrder } from "~/lib/cricket";
import { cardDate } from "~/lib/dates";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { fetchHeadToHead } from "~/lib/hooks/useMatchQueries";
import { listedAt } from "~/lib/match-groups";
import type { MatchSide } from "~/lib/match-lines";
import { makeMatch } from "~/test/factories";
import { isQuiet } from "../../../mobile/src/matches/match-words";
import { recordOf } from "../../../mobile/src/matches/record";
import { endOf, scoreOf } from "../../../mobile/src/matches/row-words";

let made = 0;
/** An innings as a match carries it. */
const inn = (innings_number: number, team_id: string, total_runs: number, total_wickets: number, total_balls: number, more = {}) => ({
  id: `i${++made}`, team_id, innings_number, total_runs, total_wickets, total_balls, total_overs: Math.floor(total_balls / 6) + (total_balls % 6) / 10, extras_total: 0, is_completed: true, target_runs: null, ...more,
});
const on = makeMatch({ id: "now", status: "scheduled" });
const sides = { team1_id: "t1", team2_id: "t2" };
let source: MemoryDataSource;

async function meetings() {
  const db = serverClientFor({ ds: source, db: null, getUser: async () => null });
  return recordOf(on, await fetchHeadToHead(db as never, "t1", "t2"))!;
}

/** The rows of "Head to head": each side, in bold or quiet, and what stands at the end. */
async function rows() {
  const record = await meetings();
  return [...record.next, ...record.past].map((m) => [
    ...(sidesInBattingOrder(m) as MatchSide[]).map((s) => `${s.team.name} ${scoreOf(m, s)}${isQuiet(m, s) ? "" : " (bold)"}`),
    endOf(m).map((w) => w.words).join(" "),
  ]);
}

describe("earlier meetings of two sides", () => {
  beforeEach(() => {
    source = new MemoryDataSource({
      matches: [
        {
          ...sides, id: "test", title: "Test", status: "completed", innings_per_side: 2, scheduled_at: "2026-09-01T05:00:00.000Z", winning_team_id: "t1", result_type: "runs", result_description: "Royal Tigers won by 75 runs",
          innings_summary: [inn(1, "t1", 245, 10, 480), inn(2, "t2", 312, 10, 600), inn(3, "t1", 290, 8, 500, { declared: true }), inn(4, "t2", 148, 10, 300, { target_runs: 224 })],
        },
        {
          ...sides, id: "chase", title: "Chase", status: "live", balls_per_over: 6, overs_per_innings: 20, scheduled_at: "2026-10-24T05:00:00.000Z",
          innings_summary: [inn(1, "t1", 163, 4, 120), inn(2, "t2", 88, 3, 65, { is_completed: false, target_runs: 164 })],
        },
      ],
      innings: [],
    });
  });

  it("have both innings of a Test, and the overs of the innings being played", async () => {
    expect(await rows()).toEqual([
      ["Royal Tigers 163/4", "Coastal Kings 88/3 (bold)", "Live 10.5 ov"],
      ["Royal Tigers 245 & 290/8d (bold)", "Coastal Kings 312 & 148/10", "Won by 75 runs"],
    ]);
  });

  it("stand under the day they were played, also when that was before the one planned", async () => {
    await source.insert("matches", [{ ...sides, id: "early", title: "Early", status: "completed", scheduled_at: "2026-10-10T05:00:00.000Z", actual_end_time: "2026-08-02T05:00:00.000Z", winning_team_id: "t2", result_type: "runs", result_description: "Coastal Kings won by 5 runs" }]);
    expect((await meetings()).past.map((m) => [m.id, cardDate(listedAt(m))])).toEqual([["test", "Tue 1 Sept"], ["early", "Sun 2 Aug"]]);
  });

  it("say who went through from a tie, which is no win", async () => {
    await source.update("matches", "test", { winning_team_id: null, result_type: "tie", result_description: "Match tied", through: { team_ids: ["t2"], cup: false } });
    const record = await meetings();
    expect(record).toMatchObject({ wins: [0, 0], others: 1 });
    expect(record.past.map(goingOn)).toEqual(["Coastal Kings go through"]);
  });

  it("cost a read for each match, whatever its innings", async () => {
    await rows();
    // One more: the sides the other way round, none of which there are.
    expect(source.billedReads).toBe(3);
  });
});

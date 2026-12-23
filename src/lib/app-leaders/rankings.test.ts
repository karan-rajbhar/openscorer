import { describe, expect, it } from "vitest";
import { answered, CARDS, QUESTIONS, rankingOf, readRow, teamsOfPlayers, type By } from "../../../mobile/src/leaders/rankings";
import { emptyAcc, type StatsAcc } from "~/lib/firebase/stats.mjs";
import { leaderboardFromPlayers, type LeaderboardPlayer } from "~/lib/leaderboard";

/** A board from what each player has to their name. */
const board = (players: Record<string, Partial<StatsAcc>>) =>
  leaderboardFromPlayers(
    Object.fromEntries(Object.entries(players).map(([id, p]) => [id, { ...emptyAcc(), m: 1, ...p, name: `Player ${id}`, avatar_url: null } satisfies LeaderboardPlayer])),
  );
const batter = (r: number, b: number, more: Partial<StatsAcc> = {}): Partial<StatsAcc> => ({ bi: 1, r, b, hs: { r, no: false, b, f4: 0, f6: 0, n: 1 }, ...more });
const bowler = (w: number, rc: number, wb: number, more: Partial<StatsAcc> = {}): Partial<StatsAcc> => ({ wi: 1, w, rc, wb, bb: { w, r: rc, b: wb, n: 1 }, ...more });

const places = (of: ReturnType<typeof board>, by: By) => rankingOf(of, by).rows.map((r) => [r.rank, r.userId, r.figure]);

describe("a ranking in the app", () => {
  it("gives the same figure the same place, and the next one its own", () => {
    expect(places(board({ a: batter(40, 30), b: batter(52, 30), c: batter(40, 20), d: batter(12, 9) }), "runs")).toEqual([
      [1, "b", "52"],
      [2, "c", "40"],
      [2, "a", "40"],
      [4, "d", "12"],
    ]);
  });

  it("puts a not-out score before the same score out, as the site does", () => {
    const of = board({ a: batter(45, 30), b: batter(45, 30, { no: 1, hs: { r: 45, no: true, b: 30, f4: 6, f6: 1, n: 1 } }) });
    expect(places(of, "highest")).toEqual([[1, "b", "45*"], [2, "a", "45"]]);
    expect(rankingOf(of, "highest").rows[0]!.note).toBe("30 balls · 6 fours · 1 six");
  });

  it("leaves out who has nothing in it, and a question nobody answers", () => {
    const of = board({ a: batter(0, 4), b: batter(20, 14, { f6: 2 }), c: bowler(0, 30, 12) });
    expect(places(of, "runs")).toEqual([[1, "b", "20"]]);
    expect(places(of, "sixes")).toEqual([[1, "b", "2"]]);
    expect(places(of, "wickets")).toEqual([]);
    expect(answered(of)).toEqual(expect.arrayContaining(["runs", "sixes", "strikerate", "economy"]));
    expect(answered(of)).not.toEqual(expect.arrayContaining(["wickets"]));
    expect(answered(board({}))).toEqual([]);
  });

  it("ranks by rate only those who have played enough, and still lists the others", () => {
    const of = board({ slogger: batter(6, 1), steady: batter(30, 24), slow: batter(10, 20) });
    const { rows, below, from, belowTitle } = rankingOf(of, "strikerate");
    expect([from, belowTitle]).toEqual(["from 12 balls", "Fewer than 12 balls"]);
    expect(rows.map((r) => r.userId)).toEqual(["steady", "slow"]);
    expect(below).toEqual([{ userId: "slogger", name: "Player slogger", avatar: null, rank: null, figure: "600.00", note: "6 runs off 1 ball" }]);
  });

  it("asks for more balls once ten players have faced them", () => {
    const season = (n: number) => board(Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, batter(100, 60 + i)])));
    expect(rankingOf(season(9), "strikerate").from).toBe("from 12 balls");
    expect(rankingOf(season(10), "strikerate").from).toBe("from 60 balls");
  });

  it("counts overs for bowlers and innings for an average", () => {
    const of = board({ a: bowler(2, 10, 12), b: bowler(1, 2, 6), c: batter(90, 80, { bi: 3, no: 3 }), d: batter(60, 80, { bi: 3 }) });
    expect(rankingOf(of, "economy")).toMatchObject({ from: "from 2 overs", rows: [{ userId: "a", figure: "5.00", note: "10 runs in 2.0 overs" }], below: [{ userId: "b" }] });
    expect(rankingOf(of, "average")).toMatchObject({ from: "from 3 innings", rows: [{ userId: "c", figure: "90*", note: "90 runs · never out" }, { userId: "d", figure: "20.00", note: "60 runs · out 3 times" }] });
  });

  it("answers all the site's rankings, each with a title and a line of its own", () => {
    const all = board({
      a: { ...batter(260, 150, { bi: 4, f4: 20, f6: 12, c50: 1, c100: 1, bp: 300 }), ...bowler(9, 80, 120, { md: 2, w3: 1, w5: 1, wp: 200 }), ct: 3, st: 1, ro: 1 },
    });
    const every = Object.keys(QUESTIONS) as By[];
    expect(answered(all)).toEqual(every);
    expect(new Set(every.map((by) => QUESTIONS[by].title)).size).toBe(every.length);
    for (const by of every) {
      const [row] = rankingOf(all, by).rows;
      expect(row!.note, by).toMatch(/\d/);
      expect(row!.note, by).not.toMatch(/undefined|null|NaN|—/);
    }
    // 9 of batting, 8 of bowling, 4 of fielding, 4 of points.
    expect(every).toHaveLength(25);
    expect(CARDS).toEqual(["runs", "wickets", "valuable", "sixes", "highest", "figures", "average", "strikerate", "economy", "fielding"]);
  });

  it("is read out in one sentence", () => {
    const [row] = rankingOf(board({ a: batter(40, 30) }), "runs").rows;
    expect(readRow(row!, { name: "Riverside", logo_url: null }, true)).toBe("1. Player a, you, Riverside: 40, 1 innings, average 40.00");
    expect(readRow({ ...row!, rank: null })).toBe("Player a: 40, 1 innings, average 40.00");
  });
});

describe("which team a player plays for", () => {
  it("is not said of somebody in two squads of the tournament", () => {
    const squad = (...ids: string[]) => ids.map((user_id) => ({ user_id }));
    expect(teamsOfPlayers([
      { name: "Riverside", logo_url: "r.png", roster: squad("a", "b") },
      { name: "Lakeside", logo_url: null, roster: squad("b", "c") },
      { name: "Hillside", logo_url: null, roster: null },
    ])).toEqual({ a: { name: "Riverside", logo_url: "r.png" }, c: { name: "Lakeside", logo_url: null } });
  });
});

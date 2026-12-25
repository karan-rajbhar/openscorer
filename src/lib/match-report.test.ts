import { describe, expect, it } from "vitest";
import {
  allInnings,
  buildExportSummary,
  buildMatchReport,
  phaseBoundaries,
} from "./match-report";
import { rankPlayersByImpact } from "./cricket";
import { makeInnings, makeMatch } from "~/test/factories";
import { playedMatch } from "~/test/played-match";
import type { Innings, Match } from "./match-types";

describe("overs of another length", () => {
  const bowler = { id: "b", match_id: "m1", innings_id: "inn-1", user_id: "u", overs_bowled: 0, balls_bowled: 23, runs_conceded: 23, wickets_taken: 1 };
  const innings = [makeInnings({ total_runs: 90, total_wickets: 2, total_balls: 98, bowling_performances: [bowler as never] })];

  it("are counted as such on the scorecard", () => {
    const [inn] = allInnings(makeMatch({ balls_per_over: 5, innings }));
    expect(inn).toMatchObject({ overs: "19.3", runRate: "4.59", bowlers: [{ overs: "4.3", economy: "5.00" }] });
  });

  it("are counted as such in the summary", () => {
    const { team1 } = buildExportSummary(makeMatch({ balls_per_over: 5, innings }), "");
    expect(team1.scoreLine).toBe("90/2 (19.3)");
    expect(team1.bowlers[0]).toMatchObject({ overs: "4.3", econ: "5.00" });
  });

  it.each([5, 8])("are counted as such over by over: a bowler's last line there is the one on their card, %i balls an over", (balls_per_over) => {
    for (const dice of [1, 2, 3]) {
      const match = playedMatch({ dice, match: { balls_per_over, overs_per_innings: 20 } });
      const { rows } = buildMatchReport(match).overs!;
      for (const i of [0, 1] as const) {
        const last = rows.flatMap((row) => row[i] ?? []).map((o) => [o.bowlerName, `${o.bowlerOvers}-${o.bowlerMaidens}-${o.bowlerRuns}-${o.bowlerWickets}`]);
        const card = allInnings(match)[i]!.bowlers.map((b) => [b.name, `${b.overs}-${b.maidens}-${b.runs}-${b.wickets}`]);
        expect(Object.fromEntries(last)).toEqual(Object.fromEntries(card));
      }
    }
  });
});

describe("extras", () => {
  it("name every kind that the total counts, bonus runs too", () => {
    const innings = [makeInnings({ extras_total: 13, extras_wides: 5, extras_penalties: 5, extras_bonuses: 3 })];
    expect(allInnings(makeMatch({ innings }))[0]!.extras).toEqual({ total: 13, detail: "(wd 5, p 5, bonus 3)" });
  });
});

describe("match-report export helpers", () => {
  const innings1: Innings = {
    id: "inn1",
    match_id: "m1",
    team_id: "t1",
    innings_number: 1,
    total_runs: 178,
    total_wickets: 5,
    total_balls: 120,
    total_overs: 20,
    is_completed: true,
    extras_total: 10,
    extras_byes: 2,
    extras_leg_byes: 1,
    extras_wides: 5,
    extras_no_balls: 2,
    extras_penalties: 0,
    batting_performances: [
      {
        id: "bp1",
        match_id: "m1",
        innings_id: "inn1",
        user_id: "u1",
        runs_scored: 82,
        balls_faced: 48,
        fours: 8,
        sixes: 4,
        is_out: true,
        user: { id: "u1", full_name: "Virat Kohli" },
      },
      {
        id: "bp2",
        match_id: "m1",
        innings_id: "inn1",
        user_id: "u2",
        runs_scored: 45,
        balls_faced: 30,
        fours: 4,
        sixes: 1,
        is_out: false,
        user: { id: "u2", full_name: "Rohit Sharma" },
      },
    ],
    bowling_performances: [],
    fall_of_wickets: [
      {
        id: "fow1",
        match_id: "m1",
        innings_id: "inn1",
        wicket_number: 1,
        runs_at_fall: 26,
        overs_at_fall: 2.5,
        batsman_out_id: "u4",
        batsman: { id: "u4", full_name: "David Brown" },
      },
      {
        id: "fow2",
        match_id: "m1",
        innings_id: "inn1",
        wicket_number: 2,
        runs_at_fall: 46,
        overs_at_fall: 5.4,
        batsman_out_id: "u5",
        batsman: { id: "u5", full_name: "Tom Garcia" },
      },
      {
        id: "fow3",
        match_id: "m1",
        innings_id: "inn1",
        wicket_number: 3,
        runs_at_fall: 73,
        overs_at_fall: 8.4,
        batsman_out_id: "u6",
        batsman: { id: "u6", full_name: "Mike Wilson" },
      },
      {
        id: "fow4",
        match_id: "m1",
        innings_id: "inn1",
        wicket_number: 4,
        runs_at_fall: 94,
        overs_at_fall: 11.3,
        batsman_out_id: "u7",
        batsman: { id: "u7", full_name: "John Smith" },
      },
      {
        id: "fow5",
        match_id: "m1",
        innings_id: "inn1",
        wicket_number: 5,
        runs_at_fall: 117,
        overs_at_fall: 14.2,
        batsman_out_id: "u8",
        batsman: { id: "u8", full_name: "Ryan Martinez" },
      },
      {
        id: "fow6",
        match_id: "m1",
        innings_id: "inn1",
        wicket_number: 6,
        runs_at_fall: 141,
        overs_at_fall: 17.1,
        batsman_out_id: "u9",
        batsman: { id: "u9", full_name: "Alex Davis" },
      },
    ],
  };

  const innings2: Innings = {
    id: "inn2",
    match_id: "m1",
    team_id: "t2",
    innings_number: 2,
    total_runs: 160,
    total_wickets: 9,
    total_balls: 120,
    total_overs: 20,
    is_completed: true,
    extras_total: 8,
    extras_byes: 0,
    extras_leg_byes: 2,
    extras_wides: 4,
    extras_no_balls: 2,
    extras_penalties: 0,
    batting_performances: [
      {
        id: "bp3",
        match_id: "m1",
        innings_id: "inn2",
        user_id: "u3",
        runs_scored: 60,
        balls_faced: 40,
        fours: 6,
        sixes: 2,
        is_out: true,
        user: { id: "u3", full_name: "Steve Smith" },
      },
    ],
    bowling_performances: [
      {
        id: "bwp1",
        match_id: "m1",
        innings_id: "inn2",
        user_id: "ub1",
        overs_bowled: 4,
        balls_bowled: 24,
        runs_conceded: 26,
        wickets_taken: 3,
        maidens: 0,
        wides: 1,
        no_balls: 0,
        user: { id: "ub1", full_name: "Jasprit Bumrah" },
      },
    ],
  };

  const sampleMatch: Match = makeMatch({
    id: "match-124",
    title: "T20 Championship Final",
    match_format: "T20",
    overs_per_innings: 20,
    venue: "Melbourne Cricket Ground",
    scheduled_at: "2026-03-15T10:00:00Z",
    status: "completed",
    result_description: "Royal Tigers won by 18 runs",
    innings: [innings1, innings2],
  });

  describe("buildExportSummary", () => {
    it("builds correct metadata and team summary structure", () => {
      const summary = buildExportSummary(
        sampleMatch,
        "https://cricket.app/matches/match-124",
      );

      expect(summary.title).toBe("T20 Championship Final");
      expect(summary.format).toBe("T20 · 20 ov");
      expect(summary.venue).toBe("Melbourne Cricket Ground");
      expect(summary.result).toBe("Royal Tigers won by 18 runs");
      expect(summary.matchUrl).toBe("https://cricket.app/matches/match-124");

      // Team 1
      expect(summary.team1.name).toBe("Royal Tigers");
      expect(summary.team1.shortName).toBe("RTG");
      expect(summary.team1.scoreLine).toBe("178/5 (20.0)");
      expect(summary.team1.batters).toHaveLength(2);
      expect(summary.team1.batters[0]?.name).toBe("Virat Kohli");
      expect(summary.team1.batters[0]?.runs).toBe(82);
      expect(summary.team1.batters[0]?.sr).toBe("170.8");

      // Team 2
      expect(summary.team2.name).toBe("Coastal Kings");
      expect(summary.team2.shortName).toBe("CKS");
      expect(summary.team2.scoreLine).toBe("160/9 (20.0)");
      expect(summary.team2.batters).toHaveLength(1);
      expect(summary.team2.batters[0]?.name).toBe("Steve Smith");
    });

    it("says which side lost, by who won and not by its name", () => {
      const lost = (more: Partial<Match>) => {
        const { team1, team2 } = buildExportSummary({ ...sampleMatch, ...more }, "");
        return [team1.lost, team2.lost];
      };
      expect(lost({ winning_team_id: "t1" })).toEqual([false, true]);
      expect(lost({ winning_team_id: "t2" })).toEqual([true, false]);
      expect(lost({ winning_team_id: null })).toEqual([false, false]);
    });

    it("has who goes through apart from the result, which a picture may cut", () => {
      const rained: Match = {
        ...sampleMatch,
        status: "abandoned",
        result_description: "Match abandoned: Rain",
        through: { team_ids: ["t1"], cup: false },
      };
      expect(buildExportSummary(rained, "")).toMatchObject({
        result: "Match abandoned: Rain",
        on: "Royal Tigers go through",
      });
      expect(buildExportSummary(sampleMatch, "").on).toBeNull();
    });

    it("pairs each innings' batters with the bowlers who bowled in it", () => {
      const bowler = (innings_id: string, name: string) => ({
        id: name,
        match_id: "m1",
        innings_id,
        user_id: name,
        overs_bowled: 4,
        balls_bowled: 24,
        runs_conceded: 30,
        wickets_taken: 2,
        maidens: 0,
        wides: 0,
        no_balls: 0,
        user: { id: name, full_name: name },
      });
      const summary = buildExportSummary(
        {
          ...sampleMatch,
          innings: [
            { ...innings1, bowling_performances: [bowler("inn1", "Rashid Khan")] },
            {
              ...innings2,
              bowling_performances: [bowler("inn2", "Jasprit Bumrah")],
            },
          ],
        },
        "",
      );

      // Tigers batted first, so Kings' bowlers bowled at them.
      expect(summary.team1.name).toBe("Royal Tigers");
      expect(summary.team1.bowlers.map((b) => b.name)).toEqual(["Rashid Khan"]);
      expect(summary.team1.bowlingSide).toBe("Coastal Kings");
      expect(summary.team2.name).toBe("Coastal Kings");
      expect(summary.team2.bowlers.map((b) => b.name)).toEqual([
        "Jasprit Bumrah",
      ]);
      expect(summary.team2.bowlingSide).toBe("Royal Tigers");
    });

    it("gives a side yet to bat no batters and no bowlers", () => {
      const summary = buildExportSummary(
        { ...sampleMatch, status: "live", innings: [innings1] },
        "",
      );
      expect(summary.team2.scoreLine).toBe("Yet to bat");
      expect(summary.team2.batters).toEqual([]);
      expect(summary.team2.bowlers).toEqual([]);
      expect(summary.team2.bowlingSide).toBe("Royal Tigers");
    });

    it("leaves a super over out of the two innings", () => {
      const superOver: Innings = {
        ...innings2,
        id: "so",
        innings_number: 3,
        team_id: "t1",
        total_runs: 9,
      };
      const summary = buildExportSummary(
        { ...sampleMatch, innings: [innings1, innings2, superOver] },
        "",
      );
      expect(summary.team1.scoreLine).toBe("178/5 (20.0)");
    });
  });

  const ball = (n: number, extra: Record<string, unknown>) => ({
    id: `b${n}`,
    match_id: "m1",
    innings_id: "inn1",
    over_number: 1,
    ball_number: n,
    runs_scored: 0,
    extras: 0,
    extra_type: null,
    is_wicket: false,
    dismissal_type: null,
    bowler_id: "b_u1",
    batsman_id: "u1",
    non_striker_id: "u2",
    bowler: { id: "b_u1", full_name: "Mitchell Starc" },
    batsman: { id: "u1", full_name: "Virat Kohli" },
    ...extra,
  });
  const deliveriesOf = (): Innings["ball_by_ball"] =>
    [
      ball(1, { runs_scored: 4 }),
      ball(2, { extras: 1, extra_type: "wide" }),
      ball(3, { is_wicket: true, dismissal_type: "bowled" }),
    ] as never;

  describe("buildMatchReport", () => {
    it("holds each innings' scorecard, fall of wickets and the match facts", () => {
      const r = buildMatchReport(sampleMatch);
      expect(r.title).toBe("T20 Championship Final");
      expect(r.innings.map((i) => i.heading)).toEqual([
        "1st innings",
        "2nd innings",
      ]);
      const first = r.innings[0]!;
      expect(first.score).toBe("178/5");
      expect(first.batters.map((b) => b.name)).toContain("Virat Kohli");
      expect(first.extras).toEqual({ total: 10, detail: "(b 2, lb 1, wd 5, nb 2)" });
      expect(first.fallOfWickets.slice(0, 2)).toEqual([
        { score: "1-26", name: "David Brown", over: "2.5" },
        { score: "2-46", name: "Tom Garcia", over: "5.4" },
      ]);
      expect(first.fallOfWickets.at(-1)).toEqual({
        score: "6-141",
        name: "Alex Davis",
        over: "17.1",
      });
      expect(r.innings[1]!.bowlers[0]).toMatchObject({
        name: "Jasprit Bumrah",
        wickets: 3,
        wides: 1,
        // No ball log: dot balls, fours and sixes are not known.
        dots: null,
      });
      expect(r.info).toContainEqual({
        label: "Venue",
        value: "Melbourne Cricket Ground",
      });
    });

    it("builds the over-by-over comparison, charts and analysis from the ball log", () => {
      const r = buildMatchReport(
        {
          ...sampleMatch,
          innings: [{ ...innings1, ball_by_ball: deliveriesOf() }, innings2],
        },
      );
      const over = r.overs?.rows[0]?.[0];
      expect(over?.bowlerName).toBe("Mitchell Starc");
      expect(over?.balls.map((b) => b.type)).toEqual(["four", "extra", "wicket"]);
      expect(r.charts?.sides[0]?.overs[0]).toMatchObject({ runs: 5, wickets: 1 });
      expect(r.phases?.rows.map((p) => p.name)).toEqual([
        "Powerplay",
        "Middle overs",
        "Death overs",
      ]);
      expect(r.impact[0]?.name).toBe("Virat Kohli");
      expect(r.innings[0]!.bowlers).toEqual([]);
    });

    it("says one run as one", () => {
      const r = buildMatchReport({
        ...sampleMatch,
        innings: [
          {
            ...innings1,
            batting_performances: innings1.batting_performances!.map((b) =>
              b.user_id === "u2" ? { ...b, runs_scored: 1, balls_faced: 1, fours: 0, sixes: 0 } : b,
            ),
          },
          innings2,
        ],
      });
      expect(r.impact.find((l) => l.name === "Rohit Sharma")?.highlight).toMatch(/^1 run \(1b\)/);
    });

    it("gives each player the match page's points, fielding and the winning side included", () => {
      const fall = (n: number, out: string, type: string, fielder: string, name: string) => ({
        id: `fow2-${n}`,
        match_id: "m1",
        innings_id: "inn2",
        wicket_number: n,
        runs_at_fall: n * 20,
        overs_at_fall: n * 3,
        batsman_out_id: out,
        dismissal_type: type,
        fielder_id: fielder,
        fielder: { id: fielder, full_name: name },
      });
      const match: Match = {
        ...sampleMatch,
        winning_team_id: "t1",
        innings: [
          innings1,
          {
            ...innings2,
            fall_of_wickets: [
              fall(1, "u3", "caught", "u2", "Rohit Sharma"),
              fall(2, "u10", "run_out", "uf1", "Ravindra Jadeja"),
            ],
          },
        ],
      };
      const page = rankPlayersByImpact(match).slice(0, 5);
      const r = buildMatchReport(match);

      expect(r.impact.map((l) => [l.id, l.points])).toEqual(
        page.map((p) => [p.playerId, p.totalPoints]),
      );
      const rohit = r.impact.find((l) => l.name === "Rohit Sharma");
      expect(rohit).toMatchObject({
        teamTag: "RTG",
        highlight: "45 runs (30b) · 1 catch",
      });
      expect(rohit?.points).toBe(
        page.find((p) => p.playerId === "u2")?.totalPoints,
      );
      // A fielder who neither batted nor bowled still earns points.
      expect(r.impact.find((l) => l.id === "uf1")?.highlight).toBe("1 run out");
      expect(r.impact.find((l) => l.id === "ub1")?.highlight).toBe(
        "3/26 (4.0 ov)",
      );
    });

    it("spells balls as the app does and counts wickets as the engine does", () => {
      const r = buildMatchReport(
        {
          ...sampleMatch,
          innings: [
            {
              ...innings1,
              ball_by_ball: [
                ball(1, {
                  runs_scored: 3,
                  is_wicket: true,
                  dismissal_type: "run_out",
                }),
                ball(2, {
                  bowler_id: null,
                  is_wicket: true,
                  dismissal_type: "retired_hurt",
                }),
                ball(2, { is_wicket: true, dismissal_type: "bowled" }),
                ball(3, { extras: 2, extra_type: "bye" }),
              ] as never,
            },
            innings2,
          ],
        },
      );
      const over = r.overs?.rows[0]?.[0];
      expect(over?.balls).toEqual([
        { text: "W+3", type: "wicket" },
        { text: "rh", type: "dot" },
        { text: "W", type: "wicket" },
        { text: "b2", type: "extra" },
      ]);
      // The run out and the bowled fell; the bowler took only the bowled,
      // and is charged the run out's 3 but not the byes.
      expect(over).toMatchObject({ wickets: 2, bowlerWickets: 1, bowlerRuns: 3 });
    });

    it("shows a bowler's run out as a run out, on the scorecard and the bowler's figures", () => {
      const r = buildMatchReport(
        {
          ...sampleMatch,
          innings: [
            {
              ...innings1,
              batting_performances: [
                {
                  ...innings1.batting_performances![0]!,
                  is_out: true,
                  dismissal_type: "run_out",
                },
              ],
              fall_of_wickets: [
                {
                  id: "f1",
                  batsman_out_id: "u1",
                  wicket_number: 1,
                  runs_at_fall: 10,
                  overs_at_fall: 2,
                  bowler_id: "b_u1",
                  fielder_id: "b_u1",
                  bowler: { id: "b_u1", full_name: "Mitchell Starc" },
                  fielder: { id: "b_u1", full_name: "Mitchell Starc" },
                },
              ] as never,
            },
            innings2,
          ],
        },
      );
      expect(r.innings[0]!.batters[0]!.dismissal).toBe("run out (Mitchell Starc)");
    });

    it("does not count a retirement in the phase table", () => {
      const deliveries = [
        ball(1, { runs_scored: 1 }),
        ball(2, {
          bowler_id: null,
          is_wicket: true,
          dismissal_type: "retired_hurt",
        }),
        ball(2, { is_wicket: true, dismissal_type: "bowled" }),
      ];
      const r = buildMatchReport(
        {
          ...sampleMatch,
          innings: [{ ...innings1, ball_by_ball: deliveries as never }, innings2],
        },
      );
      expect(r.phases?.rows[0]?.sides[0]).toMatchObject({ score: "1/1" });
    });

    it("leaves out partnerships without a ball log, and signs off with blank name lines", () => {
      const r = buildMatchReport(sampleMatch);
      // Who batted together is not known without the ball log: no made-up
      // "Partner" rows.
      expect(r.innings.every((i) => i.partnerships.length === 0)).toBe(true);
      expect(r.signoff.map((s) => s.role)).toEqual([
        "RTG captain",
        "CKS captain",
        "Lead match umpire",
        "Official scorer / referee",
      ]);
      // A name only when the match holds it: a line to write it on.
      expect(r.signoff.every((s) => s.name === null)).toBe(true);
      expect(r.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it("builds partnerships from the actual pair, ball by ball", () => {
      const del = (
        seq: number,
        batsman: string,
        nonStriker: string,
        extra: Record<string, unknown> = {},
      ) => ({
        id: `d${seq}`,
        match_id: "m1",
        innings_id: "inn1",
        seq,
        over_number: 0,
        ball_number: seq,
        runs_scored: 1,
        extras: 0,
        extra_type: null,
        is_wicket: false,
        dismissal_type: null,
        bowler_id: "bw",
        batsman_id: batsman,
        non_striker_id: nonStriker,
        ...extra,
      });
      const names: Record<string, string> = { a: "Alpha", b: "Bravo", c: "Charlie" };
      const match: Match = {
        ...sampleMatch,
        innings: [
          {
            ...innings1,
            batting_performances: Object.entries(names).map(([id, full_name], i) => ({
              id: `bp-${id}`,
              match_id: "m1",
              innings_id: "inn1",
              user_id: id,
              batting_position: i + 1,
              runs_scored: 1,
              balls_faced: 1,
              fours: 0,
              sixes: 0,
              is_out: false,
              user: { id, full_name },
            })),
            ball_by_ball: [
              del(1, "a", "b"),
              // Retired hurt: the stand ends, but it is no wicket.
              del(2, "b", "a", { runs_scored: 0, is_wicket: true, dismissal_type: "retired_hurt", dismissed_player_id: "a" }),
              del(3, "b", "c", { runs_scored: 4 }),
              del(4, "c", "b", { runs_scored: 0, extras: 1, extra_type: "wide" }),
              // A no-ball is a ball faced: Charlie's, and the stand's.
              del(5, "c", "b", { runs_scored: 2, extras: 1, extra_type: "no_ball" }),
            ] as never,
          },
        ],
      };
      const stands = buildMatchReport(match).innings[0]!
        .partnerships;
      // Alpha-Bravo (2 balls), then Bravo-Charlie unbroken, still for the
      // 1st wicket (retired hurt is not one).
      expect(stands.map((p) => [p.wicketNumber, p.isUnbroken])).toEqual([
        [1, false],
        [1, true],
      ]);
      expect(stands[0]).toMatchObject({
        batter1: { name: "Alpha", runs: 1, balls: 1 },
        batter2: { name: "Bravo", runs: 0, balls: 1 },
      });
      expect(stands[1]).toMatchObject({
        runs: 8,
        balls: 2,
        batter1: { name: "Bravo", runs: 4, balls: 1 },
        batter2: { name: "Charlie", runs: 2, balls: 1 },
      });
    });

    it("has no stand for runs made alone, and says that the last batter bats on", () => {
      const del = (seq: number, batsman: string, nonStriker: string | null, extra: Record<string, unknown> = {}) => ({
        id: `d${seq}`, match_id: "m1", innings_id: "inn1", seq, over_number: 0, ball_number: seq, runs_scored: 4, extras: 0, extra_type: null,
        is_wicket: false, dismissal_type: null, bowler_id: "bw", batsman_id: batsman, non_striker_id: nonStriker, ...extra,
      });
      const report = (log: unknown[]) => buildMatchReport({ ...sampleMatch, last_man_stands: true, innings: [{ ...innings1, ball_by_ball: log as never }, innings2] });
      const alone = del(3, "a", null, { alone: true });
      const made = report([del(1, "a", "b"), del(2, "b", "a", { runs_scored: 0, is_wicket: true, dismissal_type: "bowled", dismissed_player_id: "b" }), alone]);
      expect(made.innings[0]!.partnerships.map((p) => [p.wicketNumber, p.runs, p.balls, p.isUnbroken])).toEqual([[1, 4, 2, false]]);
      // Their partner left between two balls: what comes after is no longer theirs.
      expect(report([del(1, "a", "b"), alone]).innings[0]!.partnerships.map((p) => [p.runs, p.isUnbroken])).toEqual([[4, false]]);
      expect(made.info.find((r) => r.label === "Special rules" || r.label === "Rules")?.value).toContain("The last batter bats on alone");
    });

    it("lists the side that batted first first and batters in batting order", () => {
      const bat = (id: string, name: string, pos: number, balls: number) => ({
        id: `bp-${id}`,
        match_id: "m1",
        innings_id: "inn1",
        user_id: id,
        batting_position: pos,
        runs_scored: balls,
        balls_faced: balls,
        fours: 0,
        sixes: 0,
        is_out: true,
        user: { id, full_name: name },
      });
      const r = buildMatchReport(
        {
          ...sampleMatch,
          innings: [
            { ...innings2, team_id: "t2", innings_number: 1 },
            {
              ...innings1,
              team_id: "t1",
              innings_number: 2,
              target_runs: 161,
              batting_performances: [
                // Number 5 faced the most balls: still listed fifth.
                bat("u5", "Fifth In", 5, 60),
                bat("u1", "Opener One", 1, 10),
                bat("u2", "Opener Two", 2, 12),
              ],
            },
          ],
        },
      );
      expect(r.teams.map((t) => t.name)).toEqual(["Coastal Kings", "Royal Tigers"]);
      expect(r.innings[1]!.target).toBe(161);
      expect(r.innings[1]!.batters.map((b) => b.name)).toEqual([
        "Opener One",
        "Opener Two",
        "Fifth In",
      ]);
    });

    it("states only facts the match holds, in plain words", () => {
      const r = buildMatchReport(
        { ...sampleMatch, toss_winner_team_id: "t2", toss_decision: "bowl" },
      );
      const text = JSON.stringify(r.info);
      for (const filler of [
        "11 Per Side",
        "Official League Umpires",
        "Standard Leather Ball",
        "Host Organiser",
        "Opted To",
      ]) {
        expect(text).not.toContain(filler);
      }
      expect(r.info.map((i) => i.label)).not.toContain("Umpires");
      expect(text).toContain("Coastal Kings won the toss and chose to bowl");
      const withScorer = buildMatchReport(
        { ...sampleMatch, umpire1_name: "A Umpire", scorer_name: "C Scorer" },
      );
      expect(withScorer.signoff[2]).toEqual({
        role: "Lead match umpire",
        name: "A Umpire",
      });
      expect(withScorer.signoff[3]!.name).toBe("C Scorer");
    });

    it("has a side's captain from its squad, to sign", () => {
      const captains = buildMatchReport(playedMatch()).signoff.slice(0, 2);
      expect(captains.map((s) => s.name)).toEqual(["Home Three", "Away Three"]);
    });

    it("includes super overs and marks a retired batter", () => {
      const r = buildMatchReport(
        {
          ...sampleMatch,
          innings: [
            {
              ...innings1,
              batting_performances: [
                ...(innings1.batting_performances ?? []),
                {
                  id: "bp-r",
                  match_id: "m1",
                  innings_id: "inn1",
                  user_id: "ur",
                  batting_position: 3,
                  runs_scored: 7,
                  balls_faced: 5,
                  fours: 1,
                  sixes: 0,
                  is_out: false,
                  dismissal_type: "retired_hurt",
                  user: { id: "ur", full_name: "Hurt Batter" },
                },
              ],
            },
            innings2,
            { ...innings1, id: "inn3", innings_number: 3 },
            { ...innings2, id: "inn4", innings_number: 4 },
          ],
        },
      );
      const hurt = r.innings[0]!.batters.find((b) => b.name === "Hurt Batter");
      expect(hurt).toMatchObject({ dismissal: "retired hurt", notOut: false });
      expect(r.innings.filter((i) => i.heading === "Super over")).toHaveLength(2);
    });
  });

  describe("phase analysis", () => {
    const phasesOf = (match: Match) => buildMatchReport(match).phases!.rows;

    it("compares what both sides have batted to its end", () => {
      const rows = phasesOf(playedMatch({ dice: 5 }));
      expect(rows.map((r) => r.sides.map((s) => s?.score))).toEqual([["59/3", "49/2"], ["74/2", "87/4"], ["29/2", "27/0"]]);
      expect(rows.map((r) => r.ahead)).toEqual([0, 1, "even"]);
    });

    it("has nobody ahead in one that is still batted, and no figures for one that has not begun", () => {
      const [powerplay, middle, death] = phasesOf(playedMatch({ dice: 5, stop: { innings: 1, balls: 47 }, match: { status: "live" } }));
      expect(powerplay!.ahead).toBe(0);
      expect(middle).toMatchObject({ sides: [{ score: "74/2" }, { score: "21/1" }], ahead: null });
      expect(death).toMatchObject({ sides: [{ score: "29/2" }, null], ahead: null });
      const first = phasesOf(playedMatch({ dice: 5, stop: { innings: 0, balls: 30 }, match: { status: "live" } }));
      expect(first.map((r) => r.sides.map((s) => s?.score ?? null))).toEqual([["52/2", null], [null, null], [null, null]]);
    });

    it("counts one an innings ended in, but not those it never came to", () => {
      const won = playedMatch({ dice: 134 });
      expect(won.innings![1]!.total_overs).toBe(12.1);
      const [, middle, death] = phasesOf(won);
      expect(middle!.sides[1]).not.toBeNull();
      expect(middle!.ahead).not.toBeNull();
      expect(death!.sides.map(Boolean)).toEqual([true, false]);
      expect(death!.ahead).toBeNull();
    });

    it("splits any length into powerplay, middle and death overs", () => {
      expect(phaseBoundaries(20)).toEqual({ ppEnd: 6, midEnd: 15 });
      expect(phaseBoundaries(10)).toEqual({ ppEnd: 3, midEnd: 7 });
      expect(phaseBoundaries(50)).toEqual({ ppEnd: 10, midEnd: 40 });
      expect(phaseBoundaries(5)).toEqual({ ppEnd: 2, midEnd: 4 });
      expect(phaseBoundaries(3)).toBeNull();
    });

    it("leaves out penalty runs awarded to the side yet to bat", () => {
      const ball = (over: number, n: number, extra: Record<string, unknown> = {}) => ({
        id: `b${over}-${n}`,
        match_id: "m1",
        innings_id: "inn1",
        over_number: over,
        ball_number: n,
        bowler_id: "bw1",
        batsman_id: "u1",
        non_striker_id: "u2",
        runs_scored: 1,
        extras: 0,
        extra_type: null,
        is_wicket: false,
        ...extra,
      });
      // 12 singles in 2 overs; in over 1, 5 penalty runs to t2, the
      // fielding side, carried into its own innings.
      const balls = [
        ...[1, 2, 3, 4, 5, 6].map((n) => ball(0, n)),
        ball(0, 7, {
          bowler_id: null,
          batsman_id: null,
          non_striker_id: null,
          runs_scored: 0,
          extras: 5,
          extra_type: "penalty",
          penalty_team_id: "t2",
        }),
        ...[1, 2, 3, 4, 5, 6].map((n) => ball(1, n)),
      ];
      const r = buildMatchReport(
        {
          ...sampleMatch,
          overs_per_innings: 20,
          innings: [
            {
              ...innings1,
              total_runs: 12,
              total_wickets: 0,
              total_balls: 12,
              ball_by_ball: balls as never,
            },
          ],
        },
      );
      const worm = r.charts!.sides[0]!.overs;
      expect(worm.map((o) => o.runs)).toEqual([6, 6]);
      expect(worm.at(-1)!.total).toBe(12);
      const overs = r.overs!.rows.map((row) => row[0]!);
      expect(overs.map((o) => o.cumulativeRuns)).toEqual([6, 12]);
      expect(overs[0]!.balls.map((b) => b.text)).not.toContain("p5");
      expect(r.phases!.rows[0]!.sides[0]!.score).toBe("12/0");
    });
  });
});


describe("a Test's report", () => {
  const inn = (
    n: number,
    team: "t1" | "t2",
    runs: number,
    extra: Partial<Innings> = {},
  ) =>
    makeInnings({
      id: `i${n}`,
      innings_number: n,
      team_id: team,
      total_runs: runs,
      total_wickets: 10,
      total_balls: 300,
      is_completed: true,
      ...extra,
    });
  const test = makeMatch({
    status: "completed",
    match_format: "Test",
    innings_per_side: 2,
    overs_per_innings: null,
    days: 5,
    result_description: "Royal Tigers won by 50 runs",
    innings: [
      inn(1, "t1", 300, { total_wickets: 7, declared: true }),
      inn(2, "t2", 250),
      inn(3, "t1", 150),
      inn(4, "t2", 150, { target_runs: 201 }),
    ],
  });

  it("names each side's innings, marks the declaration, and gives only the chase a target", () => {
    const r = buildMatchReport(test);
    expect(r.innings.map((i) => i.heading)).toEqual([
      "1st innings",
      "1st innings",
      "2nd innings",
      "2nd innings",
    ]);
    expect(r.innings[0]).toMatchObject({
      score: "300/7d",
      runs: 300,
      wickets: 7,
      declared: true,
    });
    expect(r.innings.map((i) => i.target)).toEqual([null, null, null, 201]);
  });

  it("speaks of one over as one", () => {
    const oversOf = (match: Match) =>
      buildMatchReport(match).info.find((row) => row.label === "Overs")?.value;
    expect(oversOf({ ...test, overs_per_innings: 1 })).toBe("1 over an innings");
    expect(
      oversOf({ ...test, match_format: "Custom", innings_per_side: 1, overs_per_innings: 1 }),
    ).toBe("1 over a side");
  });

  it("says the days and no overs limit, and leaves out the over-by-over comparison", () => {
    const r = buildMatchReport(test);
    const info = Object.fromEntries(r.info.map((row) => [row.label, row.value]));
    expect(info).toMatchObject({
      Format: "Test",
      Innings: "Two a side",
      Days: "5 days",
      Overs: "No overs limit",
    });
    expect(r.overs).toBeNull();
    expect(r.phases).toBeNull();
  });

  const ball = [{ innings_id: "x", over_number: 1, ball_number: 1, ball_sequence: 1, runs_scored: 1, extras: 0, is_wicket: false }] as never;
  const played = (innings: Innings[]) => ({ ...test, innings: innings.map((i) => ({ ...i, ball_by_ball: ball })) });

  // As the site writes an innings that is over (`inningsScoreText`).
  it("writes a side that was all out one way: in the summary, over its innings and beside the charts", () => {
    const r = buildMatchReport(played(test.innings!));
    expect(r.summary.map((s) => s.scoreLine)).toEqual(["300/7d & 150", "250 & 150"]);
    expect(r.innings.map((i) => i.score)).toEqual(["300/7d", "250", "150", "150"]);
    expect(r.charts!.sides.map((s) => s.score)).toEqual(["300/7d", "250"]);
    // Seven a side: six wickets are all of them.
    const seven = (innings: Innings) => buildMatchReport({ ...test, wickets_per_innings: 6, innings: [innings] }).summary.map((s) => s.scoreLine);
    expect(seven(inn(1, "t1", 95, { total_wickets: 6 }))).toEqual(["95", "Yet to bat"]);
    expect(seven(inn(1, "t1", 95, { total_wickets: 4, is_completed: false }))).toEqual(["95/4", "Yet to bat"]);
    // With one innings a side, as on the match page.
    const one = { ...test, innings_per_side: 1, match_format: "T20", overs_per_innings: 20 } as const;
    expect(buildMatchReport({ ...one, innings: [inn(1, "t1", 95, { total_balls: 90 })] }).innings[0]!.score).toBe("95/10");
  });

  it("has the second innings of both in charts of their own, each side in its colour", () => {
    const sides = (innings: Innings[]) => buildMatchReport(played(innings)).laterCharts?.sides.map((s) => [s.side, s.label]);
    expect(sides(test.innings!)).toEqual([[0, "RTG 2nd innings"], [1, "CKS 2nd innings"]]);
    // The side that follows on bats first.
    expect(sides([inn(1, "t1", 400), inn(2, "t2", 150), inn(3, "t2", 300, { follow_on: true }), inn(4, "t1", 51)])).toEqual([[0, "RTG 2nd innings"], [1, "CKS 2nd innings"]]);
    expect(sides([inn(1, "t1", 400), inn(2, "t2", 150), inn(3, "t2", 200, { follow_on: true })])).toEqual([[1, "CKS 2nd innings"]]);
    expect(sides(test.innings!.slice(0, 2))).toBeUndefined();
    // Super overs are not anybody's second innings.
    expect(buildMatchReport({ ...played(test.innings!), innings_per_side: 1 }).laterCharts).toBeNull();
  });

  it("marks a follow-on on the innings that follows on", () => {
    const r = buildMatchReport(
      {
        ...test,
        innings: [
          inn(1, "t1", 400),
          inn(2, "t2", 150),
          inn(3, "t2", 200, { follow_on: true }),
        ],
      },
    );
    expect(r.innings[2]!.heading).toBe("2nd innings (f/o)");
  });
});

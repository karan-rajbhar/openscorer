import { describe, expect, it } from "vitest";
import { chosenBalls, feedOf, inningsChoices } from "../../../mobile/src/matches/ball-feed";
import { recomputeInnings, type BallInput, type RecomputeInput } from "~/lib/firebase/scoring/recompute";
import type { BallEvent, BattingPerformance, Innings, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const NAMES: Record<string, string> = { mehta: "Arjun Mehta", field: "Sam Field", brook: "Lee Brook", stone: "Max Stone", wood: "Rob Wood" };
const who = (id?: string | null) => (id ? { id, full_name: NAMES[id]! } : null);

/** Balls as they are logged: numbered by the legal balls before them. */
function log(...entries: Partial<BallEvent>[]): BallEvent[] {
  let legal = 0;
  return entries.map((e, i) => {
    const between = e.dismissal_type?.startsWith("retired") || e.extra_type === "penalty";
    const b = {
      id: `b${i + 1}`, match_id: "m1", innings_id: "inn-1", seq: i + 1, over_number: Math.floor(legal / 6), ball_number: (legal % 6) + 1,
      batsman_id: "mehta", non_striker_id: "field", bowler_id: between ? null : "stone", runs_scored: 0, extras: 0, is_wicket: false, ...e,
    } as BallEvent;
    if (b.bowler_id && !["wide", "no_ball", "penalty"].includes(b.extra_type ?? "")) legal += 1;
    return { ...b, batsman: who(b.batsman_id), bowler: who(b.bowler_id), fielder: who(b.fielder_id), dismissed_player: who(b.dismissed_player_id) };
  });
}
const dots = (n: number, more: Partial<BallEvent> = {}) => Array.from({ length: n }, () => ({ ...more }));
const out = (dismissal_type: string, dismissed_player_id = "mehta", more: Partial<BallEvent> = {}) => ({ is_wicket: true, dismissal_type, dismissed_player_id, ...more });

/** The innings as the scoring engine leaves it after these balls. */
function after(balls: BallEvent[], more: Partial<Innings> = {}): Innings {
  const { inningsPatch, batting } = recomputeInnings({
    match: { id: "m1", balls_per_over: 6 } as RecomputeInput["match"], innings: { id: "inn-1", match_id: "m1", team_id: "t1" },
    balls: balls as unknown as BallInput[], existingBatting: [], existingBowling: [], now: "2026-07-15T09:00:00.000Z",
  });
  return makeInnings({ ...(inningsPatch as Partial<Innings>), batting_performances: batting as unknown as BattingPerformance[], ...more });
}
const feed = (balls: BallEvent[], inn = after(balls), match: Partial<Match> = {}) => feedOf(makeMatch(match), inn, balls);

describe("the balls of an innings", () => {
  it("is told over by over, the latest on top", () => {
    const [second, first] = feed(log({ runs_scored: 1 }, { runs_scored: 4 }, ...dots(3), { runs_scored: 6 }, { bowler_id: "wood", runs_scored: 2 }));
    expect(first).toMatchObject({ over: 1, sum: "11 runs", score: "11/0", bowlers: "M Stone 0/11 (1)" });
    expect(second).toMatchObject({ over: 2, sum: "2 runs", score: "13/0", bowlers: "R Wood 0/2 (0.1)" });
    expect(first!.balls.map((b) => [b.place, b.label])).toEqual([["0.6", "6"], ["0.5", "0"], ["0.4", "0"], ["0.3", "0"], ["0.2", "4"], ["0.1", "1"]]);
    expect(second!.balls[0]).toMatchObject({ who: "R Wood to A Mehta", said: "2 runs", score: "13/0", spoken: "Ball 1.1. Rob Wood to Arjun Mehta. 2 runs" });
    expect(first!.spoken).toBe("Over 1. 11 runs. 11 for 0. M Stone 0 for 11 in 1 overs");
  });

  it("counts wides and no-balls to the over, not to its balls", () => {
    const [over] = feed(log({ extra_type: "wide", extras: 1 }, { extra_type: "no_ball", extras: 1, runs_scored: 4 }, { extra_type: "bye", extras: 2 }));
    expect(over).toMatchObject({ sum: "8 runs", score: "8/0", bowlers: "M Stone 0/6 (0.1)" });
    expect(over!.balls.map((b) => [b.place, b.said, b.kind])).toEqual([["0.1", "2 byes", "extra"], ["0.1", "No ball, four off the bat", "four"], ["0.1", "1 run, wide", "extra"]]);
  });

  it("says how a batter went, with what they had and the score", () => {
    const [over] = feed(log({ runs_scored: 4 }, { runs_scored: 2 }, out("caught", "mehta", { fielder_id: "wood" })));
    expect(over!.balls[0]).toMatchObject({ wicket: true, said: "Out, caught by Rob Wood", left: "A Mehta 6 off 3", score: "6/1" });
    expect(over!.balls[0]!.spoken).toBe("Ball 0.3. Max Stone to Arjun Mehta. Out, caught by Rob Wood. A Mehta 6 off 3. 6 for 1");
    expect(over!.bowlers).toBe("M Stone 1/6 (0.3)");
  });

  it("has a wicket on a wide, which the batter did not face", () => {
    const [over] = feed(log({ runs_scored: 1 }, out("stumped", "mehta", { extra_type: "wide", extras: 1 })));
    expect(over!.balls[0]).toMatchObject({ label: "W+wd", said: "1 run, wide. Out, stumped", left: "A Mehta 1 off 1", score: "2/1", place: "0.2" });
  });

  it("names the other batter when they were run out, not the bowler's wicket", () => {
    const [over] = feed(log({ batsman_id: "field", non_striker_id: "mehta", runs_scored: 3 }, out("run_out", "field", { runs_scored: 1, fielder_id: "wood" })));
    expect(over!.balls[0]).toMatchObject({ who: "M Stone to A Mehta", said: "1 run. Sam Field run out (Rob Wood)", left: "3 off 1", score: "4/1" });
    expect(over!.bowlers).toBe("M Stone 0/4 (0.2)");
  });

  it("tells a retirement between balls, and what they had when they come back", () => {
    const balls = log({ runs_scored: 4 }, out("retired_hurt", "mehta", { commentary: "Player retired hurt: a knee" }), { batsman_id: "brook" }, { runs_scored: 6 }, out("bowled"));
    const [over] = feed(balls);
    expect(over!.balls.map((b) => b.said)).toEqual(["Out, bowled", "Six", "No run", "Arjun Mehta retired hurt", "Four"]);
    expect(over!.balls[3]).toMatchObject({ place: null, who: null, left: "4 off 1", note: "a knee", wicket: false });
    expect(over!.balls[0]).toMatchObject({ left: "A Mehta 10 off 3", score: "10/1" });
  });

  it("counts awarded runs, and those for the other side not", () => {
    const [over] = feed(log({ runs_scored: 1 }, { extra_type: "penalty", extras: 5, commentary: "Penalty: +5 runs awarded to batting team (ball on the helmet)" }));
    expect(over).toMatchObject({ sum: "6 runs", score: "6/0", bowlers: "M Stone 0/1 (0.1)" });
    expect(over!.balls[0]).toMatchObject({ place: null, said: "5 penalty runs", note: "ball on the helmet" });
    const theirs = log({ runs_scored: 1 }, { extra_type: "penalty", extras: 5, penalty_team_id: "t2" } as Partial<BallEvent>);
    expect(feed(theirs)[0]).toMatchObject({ score: "1/0", balls: [{ said: "5 penalty runs to Coastal Kings" }, {}] });
  });

  it("keeps runs awarded after the last ball in the last over", () => {
    const balls = log(...dots(6), { extra_type: "penalty", extras: 5 });
    expect(feed(balls, after(balls, { is_completed: true })).map((o) => [o.over, o.score])).toEqual([[1, "5/0"]]);
    expect(feed(balls).map((o) => o.over)).toEqual([2, 1]);
  });

  it("calls a maiden a maiden, and two bowlers of an over by name", () => {
    expect(feed(log(...dots(6)))[0]!.sum).toBe("Maiden");
    expect(feed(log(...dots(5), out("bowled")))[0]!.sum).toBe("Maiden, 1 wicket");
    expect(feed(log(...dots(2), ...dots(4, { bowler_id: "wood" })))[0]).toMatchObject({ sum: "0 runs", bowlers: "M Stone 0/0 (0.2), R Wood 0/0 (0.4)" });
  });

  it("follows a ball that was corrected, everywhere", () => {
    const balls = log({ runs_scored: 1 }, { runs_scored: 0 }, out("bowled"));
    const put = balls.map((b) => (b.id === "b2" ? { ...b, runs_scored: 6 } : b));
    // The server may send the changed over's balls after the others.
    expect(feed([put[2]!, put[0]!, put[1]!], after(put))[0]).toMatchObject({ score: "7/1", balls: [{ left: "A Mehta 7 off 3" }, { said: "Six" }, {}] });
  });

  it("counts as the scoring engine does", () => {
    const balls = log(
      { runs_scored: 1 }, { extra_type: "no_ball", extras: 3, no_ball_runs: "bye" }, { extra_type: "leg_bye", extras: 4 }, { extra_type: "wide", extras: 5 }, { runs_scored: 4 }, out("caught"), { batsman_id: "brook", runs_scored: 3 }, {},
      { batsman_id: "brook", bowler_id: "wood", runs_scored: 6 }, out("retired_out", "field"), out("run_out", "brook", { batsman_id: "brook", bowler_id: "wood", runs_scored: 1 }),
    );
    const inn = after(balls);
    expect(feed(balls, inn)[0]!.score).toBe(`${inn.total_runs}/${inn.total_wickets}`);
    expect(feed(balls, inn)[0]!.balls[0]!.left).toBe("L Brook 10 off 3");
    const { bowling } = recomputeInnings({ match: { id: "m1", balls_per_over: 6 } as RecomputeInput["match"], innings: { id: "inn-1", match_id: "m1", team_id: "t1" }, balls: balls as unknown as BallInput[], existingBatting: [], existingBowling: [], now: "" });
    expect(feed(balls, inn).map((o) => o.bowlers).reverse()).toEqual(bowling.map((b) => expect.stringContaining(` ${b.wickets_taken}/${b.runs_conceded} (`)));
  });
});

describe("a log that is not whole", () => {
  const all = log({ runs_scored: 4 }, ...dots(5), { runs_scored: 2 }, out("bowled"), ...dots(4), { runs_scored: 1 });
  const card = { user_id: "mehta", is_out: true, runs_scored: 6, balls_faced: 8 } as BattingPerformance;
  const inn = after(all, { is_completed: true, batting_performances: [card] });

  it("works back from the total when only its beginning is missing", () => {
    const [last, second] = feed(all.slice(7), inn);
    expect([last!.score, second!.score]).toEqual(["7/1", "6/1"]);
    // Whose figures began before the log does: from the scorecard, or not at all.
    expect(second!.bowlers).toBe("M Stone");
    expect(second!.balls.at(-1)).toMatchObject({ left: "A Mehta 6 off 8", score: "6/1" });
  });

  it("gives no score it cannot be sure of", () => {
    const gap = [...all.slice(0, 6), ...all.slice(12)];
    expect(feed(gap, inn).map((o) => o.score)).toEqual([null, null]);
    expect(feed(all.slice(7), { ...inn, total_wickets: 0 })[0]!.score).toBeNull();
    // Only dots are missing: the score is right, whose figures are whole nobody knows.
    expect(feed(all.filter((b) => b.id !== "b3"), inn)[1]).toMatchObject({ score: "6/1", bowlers: "M Stone", balls: [{}, {}, {}, {}, { left: "A Mehta 6 off 8" }, {}] });
    expect(feed(all.slice(7), { ...inn, is_completed: false })[0]!.score).toBeNull();
  });

  it("is not thrown by a score that comes before its ball", () => {
    expect(feed(all, { ...inn, is_completed: false, total_runs: 99 })[0]!.score).toBe("7/1");
    expect(feed(all, { ...inn, total_runs: 99 })[0]!.score).toBe("7/1");
  });

  it("takes an over of seven when the sum is right", () => {
    const seven = log(...dots(7, { runs_scored: 1 })).map((b, i) => ({ ...b, over_number: 0, ball_number: i + 1 }));
    const next = { ...seven[0]!, id: "x", seq: 9, over_number: 1 };
    expect(feed([...seven, next], makeInnings({ is_completed: true, total_runs: 8 })).map((o) => o.score)).toEqual(["8/0", "7/0"]);
  });
});

describe("what is shown of it", () => {
  it("leaves the wickets, or the fours and sixes", () => {
    const told = feed(log({ runs_scored: 4 }, out("bowled"), { runs_scored: 6 }, { extra_type: "no_ball", extras: 1, runs_scored: 4 }, { extra_type: "bye", extras: 4 }, out("retired_hurt", "field"), out("retired_out", "brook")));
    expect(chosenBalls(told, "wickets").map((b) => b.label)).toEqual(["ro", "W"]);
    expect(chosenBalls(told, "boundaries").map((b) => b.label)).toEqual(["nb+4", "6", "4"]);
    expect(feed([])).toEqual([]);
  });

  it("names every innings", () => {
    const inn = (n: number, team: string, runs: number, more: Partial<Innings> = {}) => makeInnings({ id: `i${n}`, innings_number: n, team_id: team, total_runs: runs, total_wickets: 3, total_balls: 6, ...more });
    const labels = (match: Partial<Match>) => inningsChoices(makeMatch(match)).map((i) => i.label);
    expect(labels({ innings: [inn(2, "t2", 150), inn(1, "t1", 150)] })).toEqual(["RTG 150/3", "CKS 150/3"]);
    expect(labels({ innings: [inn(1, "t1", 150), inn(2, "t2", 150), inn(3, "t2", 9), inn(4, "t1", 9), inn(5, "t1", 8)] }).slice(2)).toEqual(["CKS super over 9/3", "RTG super over 9/3", "RTG super over 2 8/3"]);
    expect(labels({ innings_per_side: 2, innings: [inn(1, "t1", 450, { declared: true }), inn(2, "t2", 150), inn(3, "t2", 80)] })).toEqual(["RTG 450/3d", "CKS 150/3", "CKS 2nd 80/3"]);
  });
});

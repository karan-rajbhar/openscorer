import { describe, expect, it } from "vitest";
import { chosenBalls, feedOf, inningsChoices, spokenOver, type FeedOver } from "~/lib/ball-feed";
import { recomputeInnings, type BallInput, type RecomputeInput } from "~/lib/firebase/scoring/recompute";
import type { BallEvent, BattingPerformance, Innings, Match } from "~/lib/match-types";
import { after, dots, log, out } from "~/test/ball-log";
import { makeInnings, makeMatch } from "~/test/factories";

const feed = (balls: BallEvent[], inn = after(balls), match: Partial<Match> = {}) => feedOf(makeMatch(match), inn, balls);

describe("the balls of an innings", () => {
  it("is told over by over, the latest on top", () => {
    const [second, first] = feed(log({ runs_scored: 1 }, { runs_scored: 4 }, ...dots(3), { runs_scored: 6 }, { bowler_id: "wood", runs_scored: 2 }));
    expect(first).toMatchObject({ over: 1, sum: "11 runs", score: "11/0", bowlers: "M Stone 0/11 (1)" });
    expect(second).toMatchObject({ over: 2, sum: "2 runs", score: "13/0", bowlers: "R Wood 0/2 (0.1)" });
    expect(first!.balls.map((b) => [b.place, b.label])).toEqual([["0.6", "6"], ["0.5", "0"], ["0.4", "0"], ["0.3", "0"], ["0.2", "4"], ["0.1", "1"]]);
    expect(second!.balls[0]).toMatchObject({ who: "R Wood to A Mehta", said: "2 runs", score: "13/0", spoken: "Ball 1.1. Rob Wood to Arjun Mehta. 2 runs" });
    expect(first!.spoken).toBe("Over 1. 11 runs. 11 for 0. M Stone 0 for 11 in 1 over");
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

describe("what an over is remembered for", () => {
  const events = (over: FeedOver | undefined) => over!.events.map((e) => `${e.mark}: ${e.text}`);
  const sixes = (n: number, more: Partial<BallEvent> = {}) => dots(n, { runs_scored: 6, ...more });

  it("is nothing in most of them", () => {
    expect(feed(log({ runs_scored: 1 }, { runs_scored: 4 }, { extra_type: "wide", extras: 1 }))[0]!.events).toEqual([]);
    expect(feed(log(...dots(6)))[0]).toMatchObject({ sum: "Maiden", events: [] });
  });

  it("is who got out, with what they had and how, as it happened", () => {
    const [over] = feed(log({ runs_scored: 4 }, { runs_scored: 2 }, out("caught", "mehta", { fielder_id: "wood" }), { batsman_id: "brook", runs_scored: 1 }, out("caught", "brook", { batsman_id: "brook", fielder_id: "stone" })));
    expect(events(over)).toEqual(["W: A Mehta 6 off 3, caught by R Wood", "W: L Brook 1 off 2, caught and bowled"]);
    expect(over!.events.map((e) => e.kind)).toEqual(["wicket", "wicket"]);
  });

  it("has a wicket that brought runs, and one at the other end", () => {
    const [over] = feed(log({ batsman_id: "field", non_striker_id: "mehta", runs_scored: 3 }, out("run_out", "field", { runs_scored: 1, fielder_id: "wood" }), out("stumped", "mehta", { extra_type: "wide", extras: 1, fielder_id: "wood" })));
    expect(events(over)).toEqual(["W: S Field 3 off 1, run out (R Wood)", "W: A Mehta 1 off 1, stumped by R Wood"]);
  });

  it("does not take somebody hurt for a wicket, and counts on when they are back", () => {
    const [over] = feed(log({ runs_scored: 4 }, out("retired_hurt"), { batsman_id: "brook" }, { runs_scored: 6 }, out("bowled"), out("retired_out", "field")));
    expect(events(over)).toEqual(["W: A Mehta 10 off 3, bowled", "W: S Field 0 off 0, retired out", "rh: A Mehta 4 off 1, retired hurt"]);
    expect(over!.events.at(-1)!.kind).toBe("quiet");
  });

  it("is runs awarded, to whichever side", () => {
    const [over] = feed(log({ runs_scored: 1 }, { extra_type: "penalty", extras: 5 }, { extra_type: "penalty", extras: 5, penalty_team_id: "t2" } as Partial<BallEvent>));
    expect(over).toMatchObject({ sum: "6 runs", score: "6/0" });
    expect(events(over)).toEqual(["p5: 5 penalty runs", "p5: 5 penalty runs to Coastal Kings"]);
  });

  it("is a fifty, with the balls it took; a wicket goes before it", () => {
    const [second, first] = feed(log(...sixes(8), { runs_scored: 4 }, out("bowled")));
    expect(first!.events).toEqual([]);
    expect(events(second)).toEqual(["W: A Mehta 52 off 10, bowled", "50: A Mehta reached 50 off 9 balls"]);
    expect(second!.balls[1]).toMatchObject({ said: "Four", reached: "A Mehta reached 50 off 9 balls", spoken: "Ball 1.3. Max Stone to Arjun Mehta. Four. A Mehta reached 50 off 9 balls" });
  });

  it("is a fifty once, then a hundred, of the batter's own runs", () => {
    expect(feed(log(...sixes(17))).map(events)).toEqual([["100: A Mehta reached 100 off 17 balls"], ["50: A Mehta reached 50 off 9 balls"], []]);
    expect(feed(log(...sixes(8), { extra_type: "bye", extras: 4 })).flatMap(events)).toEqual([]);
  });

  it("is a fifty in a Test's hundredth over, and none carried into a super over", () => {
    const late = log(...dots(99 * 6 + 1, { batsman_id: "field" }), ...sixes(9));
    expect(feed(late, after(late), { innings_per_side: 2, overs_per_innings: null })[0]).toMatchObject({ over: 101, events: [{ mark: "50" }] });
    const main = log(...sixes(8));
    const again = log({ runs_scored: 4 }, out("bowled")).map((b) => ({ ...b, innings_id: "inn-3" }));
    expect(events(feed([...main, ...again], after(again, { id: "inn-3", innings_number: 3 }))[0])).toEqual(["W: A Mehta 4 off 2, bowled"]);
  });

  it("is no fifty that a gap in the log would only guess at", () => {
    const all = log(...sixes(11), out("bowled"), ...sixes(9, { batsman_id: "brook" }));
    const inn = after(all, { is_completed: true });
    expect(feed(all, inn).flatMap(events).filter((e) => e.startsWith("50"))).toHaveLength(2);
    expect(feed(all.slice(6), inn).flatMap(events)).toEqual(["W: A Mehta 66 off 12, bowled"]);
    // Nobody knows what they had: who and how is left.
    expect(events(feed(all.slice(6), { ...inn, is_completed: false }).at(-1))).toEqual(["W: A Mehta 66 off 12, bowled"]);
    expect(events(feed(all.slice(6), { ...inn, batting_performances: [] }).at(-1))).toEqual(["W: A Mehta, bowled"]);
  });

  it("is all read out, for every side that batted in it", () => {
    const [one, two] = [log(...dots(5), out("bowled"), { batsman_id: "brook", runs_scored: 4 }), log({ runs_scored: 1 })].map((balls) => new Map(feed(balls).map((o) => [o.over, o])));
    const sides = [{ name: "Royal Tigers", stories: one! }, { name: "Coastal Kings", stories: two! }];
    expect(spokenOver(1, sides)).toBe("Over 1. Royal Tigers: Maiden, 1 wicket. 0 for 1. A Mehta 0 off 6, bowled. M Stone 1 for 0 in 1 over. Balls: 0, 0, 0, 0, 0, W. Coastal Kings: 1 run. 1 for 0. M Stone 0 for 1 in 0.1 overs. Balls: 1");
    expect(spokenOver(2, sides)).toBe("Over 2. Royal Tigers: 4 runs. 4 for 1. M Stone 1 for 4 in 1.1 overs. Balls: 4");
    // What is in brackets in a name stays the name's.
    const named = log({ runs_scored: 1 }).map((b) => ({ ...b, bowler: { id: "stone", full_name: "Max Stone (C)" } }));
    expect(spokenOver(1, [{ name: "Royal Tigers", stories: new Map(feed(named).map((o) => [o.over, o])) }])).toContain("M Stone (C) 0 for 1 in 0.1 overs.");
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

import { describe, expect, it } from "vitest";
import { makeInnings, makeMatch } from "~/test/factories";
import { parEnd, parWords } from "./end-by-par";
import type { Innings, Match } from "./match-types";

/** 148 in 20 overs, and 62/3 after 9.2 when it rains for good. */
const first = makeInnings({ id: "i1", innings_number: 1, team_id: "t1", total_runs: 148, total_wickets: 6, total_balls: 120, is_completed: true });
const second = makeInnings({ id: "i2", innings_number: 2, team_id: "t2", total_runs: 62, total_wickets: 3, total_balls: 56, target_runs: 149 });
const rained = (chase: Partial<Innings> = {}, match: Partial<Match> = {}, opened: Partial<Innings> = {}) =>
  makeMatch({
    current_innings: 2,
    team1: { id: "t1", name: "Lions", short_name: "LIO" },
    team2: { id: "t2", name: "Falcons", short_name: "FAL" },
    innings: [{ ...first, ...opened }, { ...second, ...chase }],
    ...match,
  });
const endOf = (match: Match) => parEnd(match, match.innings ?? []);

describe("the par score when rain ends the chase", () => {
  it("is what the ICC's sheets give for the score as it stands", () => {
    // 56.6 at the start, 31.4 left with 10.4 overs to go and 3 down: 25.2 used.
    expect(Math.floor((148 * 252) / 566)).toBe(65);
    expect(endOf(rained())).toEqual({
      par: 65,
      // More overs than were bowled, as for every revised chase.
      revision: { innings_number: 2, target_runs: 66, overs: 10, by_hand: false, no_more_play: true },
    });
    // After a whole over too.
    expect(endOf(rained({ total_balls: 54 }))?.revision.overs).toBe(10);
  });

  it("counts overs of five balls as overs", () => {
    // 9.2 of 20 overs again: 47 balls of 100, 10.6 overs to go.
    expect(endOf(rained({ total_balls: 47 }, { balls_per_over: 5 }, { total_balls: 100 }))).toMatchObject({ par: 66, revision: { overs: 10 } });
  });

  it("is none where the sums do not reach", () => {
    // Not a ball bowled, or over already.
    expect(endOf(rained({ total_balls: 0, total_wickets: 0 }))).toBeNull();
    expect(endOf(rained({ is_completed: true }, { status: "completed" }))).toBeNull();
    expect(endOf(rained({ is_completed: true }))).toBeNull();
    // The first innings, a super over, a Test, more overs than the table has.
    expect(endOf(rained({}, { current_innings: 1 }))).toBeNull();
    expect(endOf(rained({}, { current_innings: 4 }))).toBeNull();
    expect(endOf(rained({}, { innings_per_side: 2 }))).toBeNull();
    expect(endOf(rained({}, { overs_per_innings: 60 }))).toBeNull();
  });

  it("is none for a chase that was changed before: that was one stop already", () => {
    const revision = { innings_number: 2, target_runs: 115, overs: 15, by_hand: false };
    expect(endOf(rained({ target_runs: 115 }, { dls_revision: revision }))).toBeNull();
    // By hand at the full overs there is no revision, only another target.
    expect(endOf(rained({ target_runs: 130 }))).toBeNull();
    // Cut in the settings since the first innings.
    expect(endOf(rained({}, { overs_per_innings: 12 }))).toBeNull();
  });
});

describe("what a scorer reads before the match ends by it", () => {
  it("names the winner, and what it goes by", () => {
    expect(parWords(rained())).toEqual({
      par: 65,
      basis: { innings: 2, balls: 56, runs: 62, wickets: 3 },
      score: "Lions made 148. Falcons are 62/3 after 9.2 overs.",
      result: "Lions win by 3 runs",
      why: "Falcons had to be at 65 by now. They are at 62.",
      notes: [],
      yes: "End the match",
    });
    expect(parWords(rained({ total_runs: 64 }))?.result).toBe("Lions win by 1 run");
    expect(parWords(rained({ total_runs: 72 }))).toMatchObject({ result: "Falcons win by 7 runs", yes: "End the match" });
    expect(parWords(rained({ total_runs: 65 }))).toMatchObject({ result: "A tie", yes: "End as a tie" });
  });

  it("knows the sides when the second one batted first", () => {
    const match = rained({ team_id: "t1" }, {}, { team_id: "t2" });
    expect(parWords(match)).toMatchObject({ result: "Falcons win by 3 runs", why: "Lions had to be at 65 by now. They are at 62." });
  });

  it("says when many cups would not count it", () => {
    const early = "Only 3.2 overs of the chase were bowled. Many cups ask for 5 before there is a result. If yours does, abandon the match instead.";
    expect(parWords(rained({ total_balls: 20 }))?.notes).toEqual([early]);
    expect(parWords(rained({ total_balls: 30 }))?.notes).toEqual([]);
    const oneDay = (total_balls: number) => parWords(rained({ total_balls }, { overs_per_innings: 50 }, { total_balls: 300 }))?.notes;
    expect(oneDay(119)).toEqual(["Only 19.5 overs of the chase were bowled. Many cups ask for 20 before there is a result. If yours does, abandon the match instead."]);
    expect(oneDay(120)).toEqual([]);
  });

  it("says when rain may have cut the first innings, which the sum does not know", () => {
    const cut = "Lions batted only 12.0 of 20 overs. If rain stopped them, this sum is wrong: work it out by hand.";
    expect(parWords(rained({}, {}, { total_balls: 72 }))?.notes).toEqual([cut]);
    // All out they had all they could get.
    expect(parWords(rained({}, {}, { total_balls: 72, total_wickets: 10 }))?.notes).toEqual([]);
    expect(parWords(rained({}, { wickets_per_innings: 7 }, { total_balls: 72, total_wickets: 7 }))?.notes).toEqual([]);
    // A short side, out when whoever batted on alone was.
    const alone = { total_balls: 72, total_wickets: 5, lone_batter_id: "a", batting_performances: [{ user_id: "a", is_out: true }] as never };
    expect(parWords(rained({}, { last_man_stands: true }, alone))?.notes).toEqual([]);
  });

  it("is silent when there is no par", () => {
    expect(parWords(rained({ total_balls: 0 }))).toBeNull();
    expect(parWords(makeMatch({ innings: undefined }))).toBeNull();
  });
});

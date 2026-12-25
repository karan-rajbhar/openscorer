import { describe, expect, it } from "vitest";
import { galleryMatch } from "../gallery-data";
import { battingMarks, endOf, inningsMark, madeBy, personMark, resultForms, standingOf, teamMarks, winnerMark } from "./marks";

const { state, match } = galleryMatch("live", "normal");

describe("the two sides as a look's parts take them", () => {
  it("in the match's order, each with its number, code and logo", () => {
    expect(teamMarks(state)).toEqual([
      { no: 1, name: "Riverside Rangers", code: "RIV", logo: null },
      { no: 2, name: "Harbour Hawks", code: "HAW", logo: null },
    ]);
  });

  it("who bats and who bowls; the first bats while nobody knows", () => {
    expect(battingMarks(state).bat.code).toBe("RIV");
    expect(battingMarks({ ...state, batting_team_name: "Harbour Hawks" }).bowl.code).toBe("RIV");
    expect(battingMarks({ ...state, batting_team_name: null }).bat.code).toBe("RIV");
  });

  it("two sides of one name are told apart by the team that batted", () => {
    const twins = { ...state, team1_name: "Wanderers", team2_name: "Wanderers" };
    const [first, second] = match.innings!;
    expect(inningsMark(twins, match, first!).no).toBe(2);
    expect(inningsMark(twins, match, second!).no).toBe(1);
  });
});

describe("what a side made", () => {
  const [riv, haw] = teamMarks(state);

  it("the innings in play is the live row's, the one before the scorecard's", () => {
    expect(madeBy(state, match, riv)).toEqual({ score: "138-5", overs: "18.4" });
    expect(madeBy(state, match, haw)).toEqual({ score: "156-5", overs: "20" });
  });

  it("both innings of a Test, and nothing of a side that is still to bat", () => {
    const [first, second] = match.innings!;
    const test = { ...state, innings_per_side: 2, innings_number: 3 };
    const third = { ...first!, id: "third", innings_number: 3 };
    const innings = [first!, second!, third];
    expect(madeBy({ ...test, total_runs: 44, total_wickets: 1 }, { ...match, innings }, haw)?.score).toBe("156-5 & 44-1");
    expect(madeBy({ ...state, innings_number: 1 }, { ...match, innings: [first!] }, riv)).toBeNull();
  });

  it("a super over is not one of a side's innings", () => {
    const over = { ...match.innings![0]!, id: "super", innings_number: 3, total_runs: 11 };
    expect(madeBy({ ...state, innings_number: 3 }, { ...match, innings: [...match.innings!, over] }, haw)?.score).toBe("156-5");
  });
});

it("a Test's standing, by the live row", () => {
  const test = { ...state, innings_per_side: 2, target_runs: null, total_runs: 100 };
  expect(standingOf(test, match)).toBe("Riverside Rangers trail by 56 runs");
  expect(standingOf({ ...test, innings_number: 1 }, match)).toBeNull();
  expect(standingOf(state, match)).toBeNull();
});

describe("the end", () => {
  const over = galleryMatch("result", "normal").state;

  it("who won, and nobody after a tie", () => {
    expect(winnerMark(over)?.code).toBe("HAW");
    expect(winnerMark({ ...over, winning_team_name: null })).toBeNull();
  });

  it("the result, then with the code where the name is too long", () => {
    expect(resultForms(over)).toEqual(["Harbour Hawks won by 18 runs", "HAW won by 18 runs"]);
    expect(resultForms({ ...over, result_description: null, status: "abandoned" })).toEqual(["Match abandoned"]);
  });

  it("a reason is said beside the result, and is the first to go", () => {
    const awarded = { ...over, result_description: "Match awarded to Harbour Hawks: The other side did not turn up" };
    expect(endOf(awarded)).toEqual({ result: ["Match awarded to Harbour Hawks", "Match awarded to HAW"], why: "The other side did not turn up" });
    expect(resultForms(awarded)).toEqual([awarded.result_description, "Match awarded to Harbour Hawks", "Match awarded to HAW"]);
    expect(endOf(over).why).toBeNull();
  });
});

it("a person with their photo and the side they are in", () => {
  const photos = galleryMatch("live", "photos");
  const who = personMark(photos.match, photos.state.striker_id, photos.state.striker_name);
  expect(who).toMatchObject({ name: "Ravi Iyer", side: 1 });
  expect(who.photo).toMatch(/^data:|^https?:|^\//);
  expect(personMark(match, state.striker_id, "Ravi Iyer").photo).toBeNull();
});

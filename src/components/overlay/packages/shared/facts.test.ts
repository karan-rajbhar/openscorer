import { describe, expect, it } from "vitest";
import type { Innings } from "~/lib/match-types";
import type { LiveMatchState } from "../../types";
import { galleryMatch } from "../gallery-data";
import {
  cardInningsLabel,
  chartAvailable,
  eventOf,
  extrasParts,
  inningsLabel,
  inningsStats,
  inningsTeamName,
  lastOutOf,
  overlayPhaseOf,
  playerInSlot,
  sidesOf,
  summaryInningsOf,
  teamCode,
  tossLineOf,
  wagonWheelAvailable,
} from "./facts";

const { state: LIVE, match: MATCH } = galleryMatch("live", "normal");
const [FIRST, SECOND] = MATCH.innings! as [Innings, Innings];
const live = (over: Partial<LiveMatchState>): LiveMatchState => ({ ...LIVE, ...over });

describe("where the match is", () => {
  const NOBODY_IN = { striker_name: null, non_striker_name: null, current_bowler_name: null };

  it("is before it until somebody can bat", () => {
    expect(overlayPhaseOf(live({ status: "scheduled", innings_number: null }))).toBe("pre");
    // The toss and the teams are in, no innings is open.
    expect(overlayPhaseOf(live({ status: "live", innings_number: null }))).toBe("pre");
    // Openers and bowler are still being picked.
    expect(overlayPhaseOf(live({ innings_number: 1, total_balls: 0, ...NOBODY_IN }))).toBe("live");
  });

  it("is a break from the last ball of an innings until the next one's openers are in", () => {
    const next = { innings_number: 2, total_balls: 0, total_runs: 0 };
    expect(overlayPhaseOf(live({ ...next, ...NOBODY_IN }))).toBe("break");
    expect(overlayPhaseOf(live(next))).toBe("live");
    expect(overlayPhaseOf(live({ status: "innings_break" }))).toBe("break");
    // Somebody has faced: a bowler not picked yet is no break.
    expect(overlayPhaseOf(live({ innings_number: 2, total_balls: 6, ...NOBODY_IN }))).toBe("live");
  });

  it.each(["completed", "abandoned", "cancelled"])("is over when it is %s", (status) => {
    expect(overlayPhaseOf(live({ status }))).toBe("done");
  });
});

it("says which match it is: the tournament, and the round out of the match's own title", () => {
  const at = (title: string | null, tournament_name: string | null) => eventOf(live({ title, tournament_name }));
  expect(at("Metro T20 League · Final", "Metro T20 League")).toBe("Metro T20 League · Final");
  expect(at("Semi-final 1: Riverside Rangers vs Harbour Hawks", "Metro T20 League")).toBe("Metro T20 League · Semi-final 1");
  expect(at("Riverside Rangers v Harbour Hawks", "Metro T20 League")).toBe("Metro T20 League");
  expect(at("Riverside Rangers vs Harbour Hawks", null)).toBeNull();
  expect(at(null, null)).toBeNull();
});

describe("what an innings is called", () => {
  it("is the first, the second, or a super over", () => {
    expect([1, 2, 3, 4].map((n) => inningsLabel(n))).toEqual(["1st innings", "2nd innings", "Super over", "Super over"]);
    expect([1, 2, 3, 4, 5].map((n) => cardInningsLabel(n))).toEqual(["1st innings", "2nd innings", "Super over", "Super over", "Super over 2"]);
    expect(inningsLabel(null)).toBe("1st innings");
  });

  it("is each side's own in a match of two innings a side", () => {
    const test = { innings_per_side: 2 };
    for (const label of [inningsLabel, cardInningsLabel]) {
      expect([1, 2, 3, 4].map((n) => label(n, test))).toEqual(["1st innings", "1st innings", "2nd innings", "2nd innings"]);
    }
  });
});

describe("the two sides", () => {
  const names = (state: LiveMatchState) => {
    const { batting, bowling } = sidesOf(state);
    return [batting.short, bowling.short];
  };

  it("are who bats and who bowls, whichever was named first", () => {
    expect(names(LIVE)).toEqual(["RIV", "HAW"]);
    expect(names(galleryMatch("first", "normal").state)).toEqual(["HAW", "RIV"]);
  });

  it("are both there before the match and after it, when nobody bowls", () => {
    expect(names(galleryMatch("pre", "normal").state)).toEqual(["RIV", "HAW"]);
    expect(names(galleryMatch("result", "normal").state)).toEqual(["RIV", "HAW"]);
  });

  it("have their own crest", () => {
    const logos = { team1_logo_url: "/one.png", team2_logo_url: "/two.png" };
    expect(sidesOf(live(logos))).toMatchObject({ batting: { logo: "/one.png" }, bowling: { logo: "/two.png" } });
    const first = { ...galleryMatch("first", "normal").state, ...logos };
    expect(sidesOf(first)).toMatchObject({ batting: { logo: "/two.png" }, bowling: { logo: "/one.png" } });
  });

  it("have a code even where nobody gave them one", () => {
    expect(teamCode("RIV", "Riverside Rangers")).toBe("RIV");
    expect(teamCode(null, "Reds")).toBe("RED");
    expect(teamCode(null, null)).toBe("");
  });

  it("are named with the innings they batted in", () => {
    expect(inningsTeamName(LIVE, FIRST, MATCH.team1_id)).toBe("Harbour Hawks");
    expect(inningsTeamName(LIVE, SECOND, MATCH.team1_id)).toBe("Riverside Rangers");
    // Without the match only the row says who is who.
    expect(inningsTeamName(LIVE, FIRST, null)).toBe("Harbour Hawks");
    expect(inningsTeamName(LIVE, SECOND, null)).toBe("Riverside Rangers");
  });
});

it("the toss is told once somebody has won it and chosen", () => {
  expect(tossLineOf(LIVE, MATCH)).toBe("Harbour Hawks won the toss and chose to bat");
  expect(tossLineOf(live({ toss_winner_team_id: MATCH.team1_id, toss_decision: "bowl" }), MATCH)).toBe("Riverside Rangers won the toss and chose to bowl");
  expect(tossLineOf(live({ toss_decision: null }), MATCH)).toBeNull();
  expect(tossLineOf(live({ toss_winner_team_id: null }), MATCH)).toBeNull();
  // Without the match nobody knows whose id it is.
  expect(tossLineOf(LIVE, null)).toBeNull();
});

it("a summary is of the match's own innings, a break's of the one just over", () => {
  const superOver = { ...FIRST, id: "so", innings_number: 3 };
  expect(summaryInningsOf(LIVE, [superOver, SECOND, FIRST], false)).toEqual({ shown: [FIRST, SECOND], target: null });
  expect(summaryInningsOf(galleryMatch("break", "normal").state, [FIRST, SECOND], true)).toEqual({ shown: [FIRST], target: 157 });
  expect(summaryInningsOf(LIVE, [], true)).toEqual({ shown: [], target: null });
});

it("extras say what they are made of, and nothing of what there was none of", () => {
  const extras = { ...FIRST, extras_byes: 1, extras_leg_byes: 2, extras_wides: 4, extras_no_balls: 8 };
  expect(extrasParts(extras)).toBe("b 1, lb 2, w 4, nb 8");
  expect(extrasParts({ ...extras, extras_byes: 0, extras_no_balls: 0, extras_penalties: 5, extras_bonuses: 3 })).toBe("lb 2, w 4, pen 5, bonus 3");
});

describe("a player's figures now", () => {
  it("are who is in that place, and nothing where nobody is", () => {
    expect((["striker", "non_striker", "bowler", "last_out"] as const).map((slot) => playerInSlot(LIVE, slot).name)).toEqual(["Ravi Iyer", "Ben Carter", "Faisal Khan", "Leo Fernandes"]);
    const { state: alone } = galleryMatch("live", "alone");
    expect(playerInSlot(alone, "non_striker")).toEqual({ id: null, name: null, bowler: false });
    expect(inningsStats(alone, "non_striker")).toBeNull();
    expect(inningsStats(live({ last_wicket: null }), "last_out")).toBeNull();
  });

  it("are a batter's runs and boundaries, a bowler's overs and economy", () => {
    expect(inningsStats(LIVE, "striker")).toEqual({
      headline: "34 (28)",
      stats: [{ label: "4s", value: 5 }, { label: "6s", value: 0 }, { label: "SR", value: "121.4" }],
    });
    expect(inningsStats(live({ bowler_balls: 10, bowler_runs: 12, bowler_wickets: 1 }), "bowler", 5)).toEqual({
      headline: "1-12",
      stats: [{ label: "Overs", value: "2.0" }, { label: "Maidens", value: 0 }, { label: "Econ", value: "6.00" }],
    });
  });

  it("say how the last one was out, with the fielder while that ball is the last", () => {
    const wicket = { ...LIVE.last_wicket!, dismissal_type: "caught" as const, bowler_name: "Faisal Khan" };
    expect(lastOutOf(live({ last_wicket: wicket }))).toMatchObject({ name: "Leo Fernandes", runs: 31, balls: 34, how: "caught b Khan" });
    const caught = { last_wicket: wicket, last_ball_is_wicket: true, last_ball_dismissed_player: "Leo Fernandes", last_ball_fielder: "Ryan Moss" };
    expect(lastOutOf(live(caught))?.how).toBe("c Moss b Khan");
    // The next ball's fielder has nothing to do with it.
    expect(lastOutOf(live({ ...caught, last_ball_dismissed_player: "Tom Ashby" }))?.how).not.toContain("Moss");
    expect(lastOutOf(live({ last_wicket: null }))).toBeNull();
  });
});

it("a chart waits for its first over, a wagon wheel for the striker's first run", () => {
  expect(chartAvailable("worm", live({ innings_number: 1, total_balls: 5 }))).toBe(false);
  expect(chartAvailable("worm", live({ innings_number: 1, total_balls: 6 }))).toBe(true);
  expect(chartAvailable("worm", live({ innings_number: 2, total_balls: 0 }))).toBe(true);
  expect(wagonWheelAvailable(live({ striker_runs: 0 }))).toBe(false);
  expect(wagonWheelAvailable(live({ striker_id: null }))).toBe(false);
  expect(wagonWheelAvailable(LIVE)).toBe(true);
});

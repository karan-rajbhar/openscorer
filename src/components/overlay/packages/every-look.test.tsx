/**
 * What has to be readable on the picture, whichever look draws it. What a
 * look makes of it is for its own tests.
 */
import { describe, expect, it } from "vitest";
import { DEMO_MATCH_DETAILS } from "~/app/overlay/[matchId]/demo-data";
import { drawElement } from "~/test/draw-element";
import { withPlainLook } from "~/test/plain-look";
import { plainLook } from "~/test/plain-parts";
import type { ActiveEventSting, LiveMatchState } from "../types";
import type { GalleryOptions } from "./gallery";
import { galleryMatch } from "./gallery-data";
import { PIECES } from "./pieces";
import { OVERLAY_PACKAGES } from "./registry";
import { avatarOf } from "./shared/derive";
import type { OverlayElementId } from "./types";

const RIV = /Riverside Rangers|\bRIV\b/i;
const HAW = /Harbour Hawks|\bHAW\b/i;
const WON = /won by 18 runs/i;
const HOW_OUT = /\bb(owled)?\b\.? .*Moss/i;

/** A look may shorten a first name, and write a score or a team its way. */
const SAID: Array<[OverlayElementId, Partial<GalleryOptions>, RegExp[]]> = [
  ["scoreBug", {}, [RIV, /138/, /18\.4/, /Iyer/i, /34/, /Carter/i, /Khan/i, /need 19/i]],
  ["scoreBug", { layout: "top" }, [RIV, /138/, /18\.4/, /Iyer/i, /34/, /Khan/i, /need 19/i]],
  ["scoreBug", { layout: "compact" }, [RIV, /138/, /18\.4/, /Iyer/i, /34/]],
  ["scoreBug", { state: "first" }, [HAW, /Desai/i, /Patel/i]],
  ["scoreBug", { state: "break" }, [RIV, /157/]],
  ["batterLowerThird", {}, [/Iyer/i, /34/, /28/]],
  ["batterLowerThird", { variant: "last_out" }, [/Fernandes/i, /31/]],
  ["bowlerLowerThird", {}, [/Khan/i, /2\D{1,5}26/]],
  ["newBatter", {}, [/Iyer/i]],
  ["newBowler", {}, [/Khan/i]],
  ["partnership", {}, [/Iyer/i, /Carter/i, /\b4\b/]],
  ["partnership", { variant: "card" }, [/Iyer/i, /Carter/i, /\b4\b/]],
  ["partnership", { variant: "split" }, [/Iyer/i, /Carter/i]],
  ["chase", {}, [/19/, /\b8\b/, /157/]],
  ["thisOver", { variant: "strap" }, [/end of over 18/i]],
  ["thisOver", { variant: "card" }, [/Khan/i]],
  ["sting", { kind: "four" }, [/four/i, /Iyer/i, /34/]],
  ["sting", { kind: "wicket" }, [/wicket|out/i, /Fernandes/i, /31/]],
  ["sting", { kind: "five_for" }, [/five|5/i, /Khan/i]],
  ["sting", { kind: "free_hit" }, [/free hit/i]],
  ["scorecard", {}, [RIV, /Mehta/i, /Whitfield/i, /Fernandes/i, /Rao/i, /Ashby/i, /Iyer/i, /Carter/i, /138/]],
  ["bowlingCard", {}, [HAW, /Bennett/i, /Kulkarni/i, /Moss/i, /Khan/i, /Hughes/i]],
  ["fallOfWickets", {}, [/Mehta/i, /Fernandes/i]],
  ["playingXi", { variant: "team1" }, [RIV, /Mehta/i, /Siddiqui/i, /Nair/i]],
  ["playingXi", {}, [RIV, HAW, /Mehta/i, /Nair/i, /Brooks/i, /Hughes/i]],
  ["toss", {}, [HAW, /\bbat(ting)?\b/i]],
  ["matchIntro", {}, [RIV, HAW, /Metro T20 League/i, /Victoria Park/i]],
  ["playerProfile", {}, [/Iyer/i, /1,?184/]],
  ["playerProfile", { variant: "tournament" }, [/Iyer/i, /150/]],
  ["pointsTable", {}, [HAW, RIV, /Quarry Lane Kites|QUA/i, /0\.91/]],
  ["leaderboard", {}, [/most runs/i, /Mehta/i, /246/, /Brooks/i]],
  ["nextFixture", {}, [/Hillside Comets|HIL/i, /Eastgate Owls|EAS/i, /Hillside Recreation Ground/i]],
  ["result", {}, [HAW, WON, /156/, /138/]],
  ["matchSummary", {}, [RIV, HAW, /156/, /138/]],
  ["inningsBreak", {}, [/157/, /156/]],
  ["playerOfTheMatch", {}, [/player of the match/i, /Carter/i]],
  // What is worked out from the score says that it is no more than that.
  ["winPredictor", {}, [/estimate/i, RIV, HAW]],
  ["winPredictor", { variant: "strap" }, [/estimate/i, RIV, HAW]],
  ["projectedScore", {}, [/estimate/i, /101/]],
  ["projectedScore", { variant: "strap" }, [/estimate/i]],
  ["comparison", {}, [RIV, HAW, /138/, /147/, /9 ahead/]],
  ["breakStrap", { kind: "drinks" }, [/drinks/i]],
  ["breakStrap", { kind: "rain_delay", variant: "card" }, [/rain/i]],
  ["breakStrap", { kind: "innings_break", state: "break" }, [/innings break/i, /157/]],
  ["message", { variant: "double" }, [/Play resumes at 3\.40pm/i, /Lunch is being taken/i]],
  ["message", { variant: "single" }, [/Play resumes at 3\.40pm/i]],
  ["message", { variant: "baseline" }, [/Play resumes at 3\.40pm/i]],
  ["sponsors", {}, [/Northfield Builders/i]],
  ["sponsorWall", {}, [/Northfield Builders/i, /Corner Bakery/i, /Vale Motors/i, /Park Road Pharmacy/i, /Lane & Sons/i]],
  ["ticker", {}, [/Hillside Comets v Eastgate Owls/i]],
  ["runsPerOver", {}, [RIV, HAW]],
  ["worm", {}, [RIV, HAW]],
  ["runRates", {}, [RIV, HAW]],
  ["wagonWheel", {}, [/Iyer/i]],
];

const PLAIN = plainLook(PIECES);

describe.each([...Object.values(OVERLAY_PACKAGES), PLAIN])("on $id", ({ id: look, elements }) => {
  if (look === PLAIN.id) withPlainLook(PLAIN);

  // The plain look has the shared pieces only, not what each look draws by hand.
  it.each(SAID.filter(([id]) => id in elements))("%s %o says what it is about", (id, options, what) => {
    const { words, html } = drawElement(look, id, options);
    for (const it of what) expect(words).toMatch(it);
    // Nobody can press anything on a stream.
    expect(html).not.toContain("<button");
  });

  describe.runIf("scoreBug" in elements)("the bar", () => {
    it("before the match says who plays, and no score or toss there is not", () => {
      const pre = galleryMatch("pre", "normal").state;
      const { words } = drawElement(look, "scoreBug", { state: "pre" }, { state: { ...pre, toss_winner_team_id: null, toss_decision: null } });
      expect(words).toMatch(RIV);
      expect(words).toMatch(HAW);
      expect(words).not.toMatch(/\b0 ?\/ ?0\b|toss/i);
    });

    it("after the match says who won, both scores and nothing left to need", () => {
      const { words } = drawElement(look, "scoreBug", { state: "result" });
      expect(words).toMatch(HAW);
      expect(words).toMatch(WON);
      expect(words).toMatch(/138/);
      expect(words).toMatch(/156/);
      expect(words).not.toMatch(/\bneed/i);
    });

    it("has the overs of a chase that rain cut short", () => {
      const cut = { dls_overs: 12, target_runs: 98, runs_needed: 38, balls_remaining: 32, total_runs: 60, total_balls: 40 };
      const state = { ...galleryMatch("live", "normal").state, ...cut };
      expect(drawElement(look, "scoreBug", {}, { state }).words).toMatch(/\b12\b/);
    });

    it.each(["bottom", "top"] as const)("at the %s says a free hit and the powerplay, for as long as they are on", (layout) => {
      const { state } = galleryMatch("first", "normal");
      const words = (more: Partial<LiveMatchState>) => drawElement(look, "scoreBug", { state: "first", layout }, { state: { ...state, ...more } }).words;
      const on = words({ free_hit: true, powerplay: { end_over: 20 } });
      expect(on).toMatch(/free hit/i);
      expect(on).toMatch(/power ?play|\bPP?\b/i);
      const off = words({ free_hit: false, powerplay: null });
      expect(off).not.toMatch(/free hit/i);
      expect(off).not.toMatch(/power ?play|\bPP?\b/i);
    });

    it.each(["bottom", "top", "compact"] as const)("at the %s says that it is a super over", (layout) => {
      const { state } = galleryMatch("first", "normal");
      const over = { ...state, innings_number: 3, dls_overs: null, overs_per_innings: 1, total_runs: 7, total_wickets: 1, total_balls: 3, this_over_balls: "1 6 W" };
      const { words } = drawElement(look, "scoreBug", { state: "first", layout }, { state: over });
      expect(words).toMatch(/super over/i);
      expect(words).toMatch(/\b7\D{1,3}1\b/);
    });
  });

  describe.runIf("sting" in elements)("an event card", () => {
    it("shows somebody who has a photo", () => {
      const { state, match } = galleryMatch("live", "photos");
      const out = match.team1!.team_players!.find((p) => p.user?.full_name === "Leo Fernandes")!.user!.avatar_url!;
      expect(drawElement(look, "sting", { data: "photos", kind: "wicket" }).html).toContain(out);
      expect(drawElement(look, "sting", { data: "photos", kind: "fifty" }).html).toContain(avatarOf(match, state.striker_id)!);
    });

    it("says how somebody was out", () => {
      expect(drawElement(look, "sting", { kind: "wicket" }).words).toMatch(HOW_OUT);
    });

    it("of an innings' last ball is about that ball, though the score is already the next side's", () => {
      const { state, match } = galleryMatch("break", "normal");
      const hitter = [...match.team1!.team_players!, ...match.team2!.team_players!].find((p) => p.user?.full_name === "Noah Pereira")!;
      const about = { player_id: hitter.user_id, name: "Noah Pereira", runs: 17, balls: 9, fours: 1, sixes: 2, wickets: null };
      const sting: ActiveEventSting = { id: "last", type: "six", title: "Six", durationMs: 4_200, about };
      const { words } = drawElement(look, "sting", { kind: "six" }, { state, sting });
      expect(words).toMatch(/Pereira/i);
      expect(words).toMatch(/\b17\b/);
      expect(words).not.toMatch(/Iyer/i);
    });
  });

  it("a lower third shows somebody who has a photo, and says how they were out", () => {
    const { state, match } = galleryMatch("live", "photos");
    expect(drawElement(look, "batterLowerThird", { data: "photos" }).html).toContain(avatarOf(match, state.striker_id)!);
    expect(drawElement(look, "newBowler", { data: "photos" }).html).toContain(avatarOf(match, state.bowler_id)!);
    expect(drawElement(look, "batterLowerThird", { variant: "last_out" }).words).toMatch(HOW_OUT);
  });

  it("the break before a chase that rain cut short has its target", () => {
    const state = { ...galleryMatch("break", "normal").state, dls_overs: 12, target_runs: 98, runs_needed: 98 };
    expect(drawElement(look, "inningsBreak", {}, { state }).words).toMatch(/98/);
  });

  it("the break before a super over's chase is about the super over", () => {
    const first = { ...DEMO_MATCH_DETAILS.innings![0]!, id: "super", innings_number: 3, total_runs: 11, total_wickets: 1, total_balls: 6, batting_performances: [], bowling_performances: [] };
    const state = { ...galleryMatch("break", "normal").state, innings_number: 4, target_runs: 12, runs_needed: 12, balls_remaining: 6 };
    const { words } = drawElement(look, "inningsBreak", {}, { state, innings: [...DEMO_MATCH_DETAILS.innings!, first] });
    expect(words).toMatch(/\b11\D{1,3}1\b/);
    expect(words).toMatch(/\b12\b/);
    expect(words).not.toMatch(/157/);
  });

  it("the wickets told at the break are those of the innings just over", () => {
    const { state } = galleryMatch("break", "normal");
    const { words } = drawElement(look, "fallOfWickets", {}, { state, innings: DEMO_MATCH_DETAILS.innings![0]!, teamName: state.team2_name! });
    expect(words).toMatch(/156/);
    expect(words).not.toMatch(/138|\b0 ?[/-] ?0\b/);
  });

  it("a player's profile has their photo, where there is one", () => {
    const photo = galleryMatch("live", "photos").career.avatarUrl!;
    expect(drawElement(look, "playerProfile", { data: "photos" }).html).toContain(photo);
    expect(drawElement(look, "playerProfile").html).not.toContain(photo);
  });

  it("a playing XI has only those who were picked", () => {
    const { team1 } = DEMO_MATCH_DETAILS;
    const reserve = { ...team1!.team_players![0]!, id: "reserve", user_id: "reserve", is_playing_xi: false, user: { id: "reserve", full_name: "Reserve Player" } };
    const match = { ...DEMO_MATCH_DETAILS, team1: { ...team1!, team_players: [...team1!.team_players!, reserve] } };
    const { words } = drawElement(look, "playingXi", { variant: "team1" }, { match });
    expect(words).toMatch(/Mehta/i);
    expect(words).not.toMatch(/Reserve/i);
  });

  it("the extras on a scorecard come to their total, penalty and bonus runs too", () => {
    const innings = {
      ...DEMO_MATCH_DETAILS.innings![0]!,
      extras_byes: 1,
      extras_leg_byes: 2,
      extras_wides: 4,
      extras_no_balls: 8,
      extras_penalties: 16,
      extras_bonuses: 32,
      extras_total: 63,
    };
    const { words } = drawElement(look, "scorecard", {}, { innings });
    expect(words).toContain("63");
    expect(words).toMatch(/pen(alties)? 16/i);
    expect(words).toMatch(/bonus 32/i);
    const without = { ...innings, extras_penalties: 0, extras_bonuses: 0 };
    expect(drawElement(look, "scorecard", {}, { innings: without }).words).not.toMatch(/pen(alties)? 0|bonus/i);
  });
});

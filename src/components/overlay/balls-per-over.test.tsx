import { describe, expect, it } from "vitest";
import { DEMO_MATCH_DETAILS, DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveEvent } from "~/lib/firebase/types";
import type { Match } from "~/lib/match-types";
import { drawElement } from "~/test/draw-element";
import { autoGraphics } from "./auto-graphics";
import { PACKAGE_MANIFEST } from "./packages/manifest";
import { bowlerNow, partnershipOf } from "./packages/shared/derive";
import { economyText, strapText } from "./packages/shared/facts";
import type { LiveMatchState } from "./types";

/** A 100-ball match: 20 overs of 5. */
const FIVE: Match = {
  ...DEMO_MATCH_DETAILS,
  balls_per_over: 5,
  innings: DEMO_MATCH_DETAILS.innings!.map((i) => ({ ...i, total_balls: 100 })),
};

/** A bowler on 1 for 12 off 10 balls (two five-ball overs). */
const bowling: LiveMatchState = {
  ...DEMO_MATCH_STATE,
  bowler_balls: 10,
  bowler_runs: 12,
  bowler_wickets: 1,
  bowler_maidens: 0,
  partnership_runs: 20,
  partnership_balls: 10,
};

describe("a match with five balls an over", () => {
  it("works out overs, economy and run rate in them", () => {
    expect(economyText(12, 10, 5)).toBe("6.00");
    expect(bowlerNow(bowling, 5)).toMatchObject({ overs: "2.0", economy: "6.00" });
    expect(partnershipOf(bowling, [], 5)?.runRate).toBe(10);
  });

  it("says so in a bowler's lower third, asked for or automatic", () => {
    expect(strapText({ id: "s", type: "bowler", title: "" }, bowling, 5)).toMatchObject({
      subtitle: "1-12 off 2 overs",
    });
    const event: LiveEvent = {
      type: "over_end",
      player_id: "x",
      name: "A Bowler",
      value: null,
      runs: 6,
      balls: null,
      wickets: 0,
      number: 4,
      bowling: { runs: 12, balls: 10, wickets: 1 },
    };
    const prev: LiveMatchState = { ...DEMO_MATCH_STATE, events: [] };
    const next: LiveMatchState = { ...prev, bowler_id: "x", events: [event] };
    const auto = autoGraphics(prev, next, null, 5).find((i) => i.kind === "strap");
    expect(auto?.kind === "strap" && auto.strap.subtitle).toBe("A Bowler 1-12 off 2 overs");
  });

  it("counts the win predictor's balls left in them", () => {
    const chase: LiveMatchState = {
      ...DEMO_MATCH_STATE,
      overs_per_innings: 20,
      total_balls: 40,
      total_runs: 60,
      total_wickets: 2,
      target_runs: 150,
      runs_needed: 90,
      balls_remaining: 60,
    };
    expect(strapText({ id: "w", type: "win_predictor", title: "" }, chase, 5)?.subtitle).toBe("Need 90 from 60 balls");
  });
});

describe.each(PACKAGE_MANIFEST.map((p) => p.id))("five balls an over on %s", (look) => {
  it("gives the bowler's overs and economy in them", () => {
    const given = { state: bowling, match: FIVE };
    for (const variant of ["strap", "figures"]) {
      const { words } = drawElement(look, "bowlerLowerThird", { variant }, given);
      expect(words, variant).toMatch(/\b2(\.0)? overs/);
      expect(words, variant).toMatch(/6\.00/);
    }
    // Neither 1.4 overs nor 7.20 an over.
    expect(drawElement(look, "scoreBug", {}, given).words).not.toMatch(/7\.20|\b1\.4\b/);
  });

  it("counts a hundred balls as twenty overs", () => {
    for (const id of ["result", "matchSummary"] as const) {
      const { words } = drawElement(look, id, {}, { match: FIVE, innings: FIVE.innings });
      expect(words, id).toMatch(/\b20(\.0)?\b/);
      expect(words, id).not.toMatch(/16\.4/);
    }
  });
});

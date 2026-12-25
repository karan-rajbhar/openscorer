import { describe, expect, it } from "vitest";
import type { Match } from "~/lib/match-types";
import {
  cardGraphic,
  strapGraphic,
  strapHidesScoreBug,
  viewAvailable,
  viewGraphic,
  VIEWS,
  type GraphicSize,
} from "./graphics";
import { GALLERY_DATA, GALLERY_STATES, galleryMatch } from "./packages/gallery-data";
import type { ElementBaseProps, OverlayElementId } from "./packages/types";
import type {
  ActiveLowerThirdStrap,
  BroadcastViewId,
  LiveMatchState,
  OverlaySnapshots,
  PresentationCardType,
} from "./types";

const RANGERS = "Riverside Rangers";
const HAWKS = "Harbour Hawks";

/** The demo's chase, with whatever a graphic may ask for. */
const { state, match, snapshots, sponsors } = galleryMatch("live", "normal");
const CHASE: ElementBaseProps = {
  state,
  match: { ...match, player_of_the_match: { id: "p", full_name: "Ben Carter" } },
  snapshots: {
    ...snapshots,
    mostWickets: { title: "Most wickets", metric: "Wickets", rows: [{ name: "Ben Carter", value: 9 }] },
    series: { ...snapshots.series, [state.last_wicket!.player_id]: { matches: 3 } },
  },
  layout: "bottom",
  sponsor: null,
};
const INNINGS = match.innings!;
const [FIRST, SECOND] = INNINGS;

const chaseWith = (change: Partial<LiveMatchState>): ElementBaseProps => ({
  ...CHASE,
  state: { ...state, ...change },
});

describe("a view", () => {
  const ON_AIR: Array<[BroadcastViewId, GraphicSize, OverlayElementId, object]> = [
    ["2", "full", "scorecard", { innings: FIRST, teamName: HAWKS, full: false }],
    ["3", "full", "bowlingCard", { innings: FIRST, teamName: RANGERS }],
    ["4", "full", "scorecard", { innings: SECOND, teamName: RANGERS, full: false }],
    ["5", "full", "bowlingCard", { innings: SECOND, teamName: HAWKS }],
    ["45", "full", "fallOfWickets", { innings: SECOND, teamName: RANGERS }],
    ["6", "full", "playingXi", { side: 1 }],
    ["7", "full", "playingXi", { side: 2 }],
    ["13", "full", "matchIntro", {}],
    ["14", "full", "inningsBreak", { innings: INNINGS }],
    ["15", "third", "breakStrap", { kind: "drinks" }],
    ["28", "third", "breakStrap", { kind: "rain_delay" }],
    ["16", "third", "batterLowerThird", { slot: "striker", variant: "figures" }],
    ["17", "third", "batterLowerThird", { slot: "non_striker", variant: "figures" }],
    ["18", "third", "bowlerLowerThird", { variant: "figures" }],
    ["19", "third", "batterLowerThird", { slot: "last_out", variant: "figures" }],
    ["24", "third", "playerProfile", { slot: "striker", mode: "career" }],
    ["25", "third", "playerProfile", { slot: "non_striker", mode: "career" }],
    ["26", "third", "playerProfile", { slot: "bowler", mode: "career" }],
    ["27", "third", "playerProfile", { slot: "last_out", mode: "career" }],
    ["36", "third", "playerProfile", { slot: "striker", mode: "tournament" }],
    ["37", "third", "playerProfile", { slot: "non_striker", mode: "tournament" }],
    ["38", "third", "playerProfile", { slot: "bowler", mode: "tournament" }],
    ["39", "third", "playerProfile", { slot: "last_out", mode: "tournament" }],
    ["23", "full", "partnership", { variant: "split" }],
    ["40", "full", "wagonWheel", { batterId: state.striker_id }],
    ["8", "full", "matchSummary", { innings: INNINGS }],
    ["21", "full", "runsPerOver", {}],
    ["22", "full", "worm", {}],
    ["41", "full", "runRates", {}],
    ["42", "full", "winPredictor", { variant: "card" }],
    ["20", "full", "pointsTable", { table: snapshots.pointsTable }],
    ["43", "full", "leaderboard", { board: snapshots.leaderboard }],
    ["47", "full", "leaderboard", { board: CHASE.snapshots!.mostWickets }],
    ["44", "full", "nextFixture", { fixture: snapshots.nextFixture }],
    ["29", "full", "playerOfTheMatch", { innings: INNINGS }],
    ["46", "full", "sponsorWall", { sponsors }],
  ];

  it.each(ON_AIR)("%s is %s, a %s", (view, size, element, props) => {
    expect(viewGraphic(view, CHASE, INNINGS, sponsors)).toMatchObject({
      size,
      element,
      props,
    });
  });

  it("is a graphic of its own, and all of them are above", () => {
    expect(ON_AIR.map(([view]) => view)).toEqual(VIEWS.map((v) => v.id));
    const keys = VIEWS.map((v) => viewGraphic(v.id, CHASE, INNINGS, sponsors)?.key);
    expect(new Set(keys).size).toBe(VIEWS.length);
  });

  // Take it away, and these have nothing to show.
  const WITHOUT: Array<
    [
      string,
      {
        state?: Partial<LiveMatchState>;
        match?: Match | null;
        snapshots?: OverlaySnapshots | null;
        sponsors?: [];
      },
      BroadcastViewId[],
    ]
  > = [
    ["an innings", { state: { innings_number: null } }, ["2", "3", "4", "5", "8", "14"]],
    ["a second innings", { state: { innings_number: 1 } }, ["4", "5", "14"]],
    ["a wicket", { state: { total_wickets: 0, last_wicket: null } }, ["45", "19", "27", "39"]],
    ["the other side's name", { state: { team2_name: null } }, ["13"]],
    ["a striker", { state: { striker_name: null, striker_id: null } }, ["16", "24", "36", "23", "40"]],
    ["a run by the striker", { state: { striker_runs: 0 } }, ["40"]],
    ["a partner", { state: { non_striker_name: null, non_striker_id: null } }, ["17", "25", "37", "23"]],
    ["a bowler", { state: { current_bowler_name: null, bowler_id: null } }, ["18", "26", "38"]],
    ["a whole over", { state: { innings_number: 1, total_balls: 5 } }, ["21", "22", "41"]],
    ["an innings in play", { state: { status: "completed" } }, ["42"]],
    ["the match read", { match: null }, ["6", "7", "29"]],
    ["the tables", { snapshots: null }, ["20", "43", "47", "44", "36", "37", "38", "39"]],
    [
      "a row in them",
      { snapshots: { pointsTable: { title: "Group A", rows: [] }, leaderboard: { title: "Most runs", metric: "Runs", rows: [] }, mostWickets: { title: "Most wickets", metric: "Wickets", rows: [] }, series: {} } },
      ["20", "43", "47", "36", "37", "38", "39"],
    ],
    ["sponsors", { sponsors: [] }, ["46"]],
  ];

  it.each(WITHOUT)("has nothing to show without %s", (_what, less, views) => {
    const base = { ...CHASE, ...less, state: { ...state, ...less.state } };
    const theirs = less.sponsors ?? sponsors;
    for (const view of views) {
      expect(viewAvailable(view, { ...base, sponsors: theirs }), view).toBe(false);
      expect(viewGraphic(view, base, INNINGS, theirs), view).toBeNull();
    }
  });

  it("always has something to show only for drinks and rain", () => {
    const need = new Set(WITHOUT.flatMap(([, , views]) => views));
    expect(VIEWS.map((v) => v.id).filter((id) => !need.has(id))).toEqual(["15", "28"]);
  });

  it("is offered when it can be shown and at no other time, all through a match", () => {
    for (const data of GALLERY_DATA) {
      for (const moment of GALLERY_STATES) {
        const now = galleryMatch(moment, data);
        const base = { ...now, layout: "bottom" as const, sponsor: null };
        for (const { id } of VIEWS) {
          expect(
            viewGraphic(id, base, now.match.innings!, now.sponsors) !== null,
            `${data} ${moment} ${id}`,
          ).toBe(viewAvailable(id, now));
        }
      }
    }
  });

  it("tells at the break how the wickets fell in the innings just over", () => {
    const now = { ...galleryMatch("break", "normal"), layout: "bottom" as const, sponsor: null };
    const innings = now.match.innings!;
    expect(viewGraphic("45", now, innings)).toMatchObject({ props: { innings: FIRST, teamName: HAWKS } });
    const nobodyOut = innings.map((i) => ({ ...i, total_wickets: 0 }));
    expect(viewGraphic("45", { ...now, match: { ...now.match, innings: nobodyOut } }, nobodyOut)).toBeNull();
  });

  it("waits for an innings that is not read yet", () => {
    expect(viewGraphic("4", CHASE, [FIRST!])).toBeNull();
    expect(viewGraphic("5", CHASE, [FIRST!])).toBeNull();
    expect(viewGraphic("2", CHASE, [])).toBeNull();
  });

  it("projects a score in the first innings: another graphic than the chances in the chase", () => {
    const first = { ...CHASE, state: galleryMatch("first", "normal").state };
    const projected = viewGraphic("42", first, INNINGS)!;
    expect(projected).toMatchObject({
      element: "projectedScore",
      size: "full",
      props: { variant: "card" },
    });
    // Else the one would be drawn with what the other is given.
    expect(projected.key).not.toBe(viewGraphic("42", CHASE, INNINGS)!.key);
  });

  it("that nobody knows, or none, is nothing", () => {
    // "1" was the score bar, in links and stored streams.
    for (const none of [null, undefined, "1", "99"]) {
      expect(viewGraphic(none as BroadcastViewId, CHASE, INNINGS)).toBeNull();
    }
  });
});

describe("a card", () => {
  it.each<[PresentationCardType, OverlayElementId, object]>([
    ["toss", "toss", {}],
    ["playing_xi", "playingXi", { side: null }],
    ["scorecard", "scorecard", { innings: SECOND, teamName: RANGERS, full: true }],
    ["partnership", "partnership", { variant: "card" }],
    ["over_summary", "thisOver", { variant: "card" }],
  ])("%s takes the whole picture", (card, element, props) => {
    expect(cardGraphic(card, CHASE, INNINGS)).toMatchObject({
      size: "full",
      element,
      props,
    });
  });

  it("of the result comes once there is one", () => {
    expect(cardGraphic("result", CHASE, INNINGS)).toBeNull();
    const over = { ...CHASE, state: galleryMatch("result", "normal").state };
    expect(cardGraphic("result", over, INNINGS)).toMatchObject({
      size: "full",
      element: "result",
      props: { innings: INNINGS },
    });
  });

  it.each<[PresentationCardType, Partial<LiveMatchState>]>([
    ["none", {}],
    ["toss", { toss_winner_team_id: null }],
    ["scorecard", { innings_number: null }],
    ["partnership", { partnership_runs: null }],
    ["partnership", { non_striker_name: null }],
    ["over_summary", { this_over_balls: "" }],
    ["result", { status: "completed", result_description: null }],
  ])("%s has nothing to show without its data (%j)", (card, change) => {
    expect(cardGraphic(card, chaseWith(change), INNINGS)).toBeNull();
  });

  it("of the teams has nothing to show while nobody is picked", () => {
    const unpicked = (side: Match["team1"]) =>
      side && {
        ...side,
        team_players: side.team_players?.map((p) => ({ ...p, is_playing_xi: false })),
      };
    const base = {
      ...CHASE,
      match: { ...match, team1: unpicked(match.team1), team2: unpicked(match.team2) },
    };
    expect(cardGraphic("playing_xi", base, INNINGS)).toBeNull();
    expect(cardGraphic("playing_xi", { ...base, match: null }, INNINGS)).toBeNull();
  });

  it("of the score shows the last innings there is while the one in play is not read yet", () => {
    expect(cardGraphic("scorecard", CHASE, [FIRST!])).toMatchObject({
      props: { innings: FIRST, teamName: HAWKS },
    });
    expect(cardGraphic("scorecard", CHASE, [])).toBeNull();
  });
});

describe("a lower third", () => {
  const strap = (
    type: ActiveLowerThirdStrap["type"],
    more: Partial<ActiveLowerThirdStrap> = {},
  ): ActiveLowerThirdStrap => ({ id: type, type, title: "", ...more });

  it.each<[ActiveLowerThirdStrap["type"], OverlayElementId, object]>([
    ["batsman", "batterLowerThird", { slot: "striker", variant: "strap" }],
    ["last_wicket", "batterLowerThird", { slot: "last_out", variant: "strap" }],
    ["bowler", "bowlerLowerThird", { variant: "strap" }],
    ["partnership", "partnership", { variant: "strap" }],
    ["target", "chase", {}],
    ["win_predictor", "winPredictor", { variant: "strap" }],
    ["commentary", "message", {}],
    ["drinks", "breakStrap", { kind: "drinks", variant: "strap" }],
    ["rain_delay", "breakStrap", { kind: "rain_delay", variant: "strap" }],
    ["timeout", "breakStrap", { kind: "timeout", variant: "strap" }],
    ["innings_break", "breakStrap", { kind: "innings_break", variant: "strap" }],
  ])("%s is a %s", (type, element, props) => {
    const asked = strap(type);
    expect(strapGraphic(asked, CHASE)).toMatchObject({
      size: "third",
      element,
      props: { ...props, strap: asked },
    });
  });

  it.each<[ActiveLowerThirdStrap["type"], OverlayElementId]>([
    ["new_batter", "newBatter"],
    ["new_bowler", "newBowler"],
    ["over_end", "thisOver"],
    ["custom", "message"],
    ["message", "message"],
  ])("%s brings its own words, as a %s", (type, element) => {
    const asked = strap(type, { title: "Ravi Iyer" });
    expect(strapGraphic(asked, CHASE)).toMatchObject({
      size: "third",
      element,
      props: { strap: asked },
    });
  });

  it("follows the match: a projection before the chase, the powerplay while it is on", () => {
    const first = { ...CHASE, state: galleryMatch("first", "normal").state };
    expect(strapGraphic(strap("win_predictor"), first)?.element).toBe("projectedScore");
    expect(
      strapGraphic(strap("powerplay"), chaseWith({ powerplay: { end_over: 6 } })),
    ).toMatchObject({ element: "breakStrap", props: { kind: "powerplay" } });
  });

  // The producer asked for it a moment ago, or a wicket fell under it: it
  // leaves as every graphic does, and is not an empty one.
  it.each<[ActiveLowerThirdStrap["type"], Partial<LiveMatchState>]>([
    ["batsman", { striker_name: null }],
    ["bowler", { current_bowler_name: null }],
    ["partnership", { non_striker_name: null, partnership_runs: null }],
    ["target", { target_runs: null, runs_needed: null }],
    ["last_wicket", { last_wicket: null }],
    ["win_predictor", { status: "completed" }],
    ["commentary", { last_ball_commentary: null }],
    ["powerplay", { powerplay: null }],
  ])("%s is nothing without its facts", (type, change) => {
    expect(strapGraphic(strap(type), chaseWith(change))).toBeNull();
  });

  it("keeps its key for other words, and has another one as another graphic", () => {
    const key = (asked: ActiveLowerThirdStrap) => strapGraphic(asked, CHASE)!.key;
    const lunch = key(strap("custom", { id: "a", title: "Lunch" }));
    expect(key(strap("custom", { id: "b", title: "Tea" }))).toBe(lunch);
    expect(key(strap("drinks"))).toBe(key(strap("timeout")));
    expect(key(strap("batsman"))).toBe(key(strap("last_wicket")));
    expect(key(strap("batsman"))).not.toBe(lunch);
    // A view that looks alike is another one too: it comes from elsewhere.
    expect(viewGraphic("16", CHASE, INNINGS)!.key).not.toBe(key(strap("batsman")));
  });

  it("is none when there is none", () => {
    expect(strapGraphic(null, CHASE)).toBeNull();
    expect(strapGraphic(strap("none", { title: "Left behind" }), CHASE)).toBeNull();
  });

  it("stands in for the score bar only as a message of one line", () => {
    expect(strapHidesScoreBug(strap("message", { form: "single" }))).toBe(true);
    for (const other of [
      null,
      strap("message", { form: "double" }),
      strap("message", { form: "baseline" }),
      strap("message"),
      strap("custom", { form: "single" }),
    ]) {
      expect(strapHidesScoreBug(other)).toBe(false);
    }
  });
});

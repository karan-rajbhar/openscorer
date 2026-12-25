import { describe, expect, it } from "vitest";
import { DEMO_MATCH_DETAILS, DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveEvent } from "~/lib/firebase/types";
import type { Match } from "~/lib/match-types";
import {
  applyOverlayPatch,
  DEFAULT_AUTO_RULES,
  overlayPatchOf,
  type OverlayCommandInput,
  type OverlayStateDoc,
} from "~/lib/overlay-state";
import type { LiveMatchState, OverlaySnapshots } from "../types";
import { turnsAround } from "./turns";
import type { Put, ShowInput } from "./types";

const NOW = 1_800_000_000_000;
const S = 1000;
const iso = (s: number) => new Date(NOW + s * S).toISOString();
const ev = (type: LiveEvent["type"]) => ({ type }) as LiveEvent;

const TABLES: OverlaySnapshots = {
  pointsTable: { title: "Cup", rows: [{ team: "Alpha", played: 1, won: 1, lost: 0, points: 2 }] },
  leaderboard: { title: "Most runs", metric: "Runs", rows: [{ name: "A", value: 90 }] },
  mostWickets: { title: "Most wickets", metric: "Wickets", rows: [{ name: "B", value: 5 }] },
  nextFixture: { team1: "Alpha", team2: "Bravo" },
};
const nobody = { striker_id: null, striker_name: null, non_striker_id: null, non_striker_name: null, bowler_id: null, current_bowler_name: null };

const row = (over: Partial<LiveMatchState>): LiveMatchState => ({
  ...DEMO_MATCH_STATE,
  events: [],
  updated_at: iso(0),
  last_change_at: iso(0),
  ...over,
});
const input = (state: Partial<LiveMatchState>, over: Partial<ShowInput> = {}): ShowInput => ({
  state: row(state),
  match: DEMO_MATCH_DETAILS,
  doc: null,
  snapshots: TABLES,
  ballsPerOver: 6,
  delayMs: 0,
  ...over,
});
const nameOf = (put: Put) => (put.kind === "strap" ? put.strap.type : put.kind === "view" ? put.view : put.card);
/** The turns that are on or still to come, as seconds after NOW: "8 to 38 14". */
const plan = (i: ShowInput, at = 0) =>
  turnsAround(i, NOW + at * S)
    .filter((t) => t.until > NOW + at * S)
    .map((t) => `${(t.from - NOW) / S} to ${(t.until - NOW) / S} ${nameOf(t.put)}`);
const names = (i: ShowInput, at = 0) => turnsAround(i, NOW + at * S).map((t) => nameOf(t.put));
const rules = (auto: Record<string, { on: boolean; seconds: number }>, scene = {}): OverlayStateDoc => ({
  match_id: "",
  version: 1,
  last_command_id: null,
  at: 0,
  scene,
  strap: null,
  cue: null,
  auto: { ...DEFAULT_AUTO_RULES, ...auto },
});
const sent = (seconds: number, cmd: OverlayCommandInput, doc: OverlayStateDoc | null = null) =>
  applyOverlayPatch(doc, overlayPatchOf(cmd, NOW + seconds * S)!, null, NOW + seconds * S);
const sponsors = rules({}, { sponsors: [{ id: "s1", name: "Harbour Bakery" }] });

describe("before the match", () => {
  const pre = { ...nobody, status: "scheduled", innings_number: null, total_balls: null, toss_winner_team_id: null, toss_decision: null };

  it("shows in turn what there is, with the camera between, round and round", () => {
    const i = input(pre, { doc: sponsors });
    expect(plan(i).slice(0, 8)).toEqual([
      "20 to 35 13",
      "55 to 70 6",
      "90 to 105 7",
      "125 to 140 20",
      "160 to 175 43",
      "195 to 210 47",
      "230 to 245 46",
      // And the next round.
      "265 to 280 13",
    ]);
    // An hour later it runs as before.
    expect(names(i, 3600)).toEqual(names(i));
  });

  it("goes on with the teams once the toss is made: its card has just been seen", () => {
    const tossed = { ...pre, status: "live", innings_number: 1, total_balls: 0, this_over_balls: "", toss_winner_team_id: DEMO_MATCH_DETAILS.team1_id, toss_decision: "bat" };
    expect(names(input(tossed)).slice(0, 7)).toEqual(["6", "7", "20", "43", "47", "13", "toss"]);
    // The toss' own card first, then the camera.
    expect(plan(input(tossed))[0]).toBe("35 to 50 6");
    expect(names(input(tossed, { doc: rules({ toss: { on: false, seconds: 15 } }) }))).not.toContain("toss");
  });

  it("does not begin again when a squad changes", () => {
    const innings = DEMO_MATCH_DETAILS.innings!.map((i) => (i.innings_number === 1 ? { ...i, created_at: iso(0) } : i));
    const match: Match = { ...DEMO_MATCH_DETAILS, created_at: iso(-90), innings };
    const again = (state: Partial<LiveMatchState>) => plan(input({ ...state, updated_at: iso(60) }, { match }), 60);
    expect(again(pre)).toEqual(plan(input({ ...pre, updated_at: iso(-90) }, { match }), 60));
    const tossed = { ...pre, status: "live", innings_number: 1, total_balls: 0, this_over_balls: "", toss_winner_team_id: DEMO_MATCH_DETAILS.team1_id, toss_decision: "bat" };
    expect(again(tossed)).toEqual(plan(input(tossed, { match }), 60));
  });

  it("leaves the openers the picture", () => {
    const named = { ...pre, status: "live", innings_number: 1, total_balls: 0, this_over_balls: "", striker_id: "a", striker_name: "A" };
    expect(plan(input(named))[0]).toMatch(/^30 to 45 /);
  });

  it("leaves out what has no data", () => {
    expect(new Set(names(input(pre, { match: null, snapshots: null })))).toEqual(new Set(["13"]));
  });

  it("shows no list of leaders twice", () => {
    const sentByHand = { ...TABLES, leaderboard: TABLES.mostWickets };
    expect(names(input(pre, { snapshots: sentByHand })).slice(0, 5)).toEqual(["13", "6", "7", "20", "43"]);
  });
});

describe("the innings break", () => {
  const over = { ...nobody, innings_number: 2, innings_completed: false, total_balls: 0, total_runs: 0, total_wickets: 0, this_over_balls: "", target_runs: 151, runs_needed: 151, balls_remaining: 120, last_wicket: null };

  it("begins with the summary, then the cards, and says between them what is needed", () => {
    expect(plan(input(over, { doc: sponsors }))).toEqual(
      expect.arrayContaining([
        "8 to 38 14",
        "38 to 53 2",
        "53 to 68 3",
        "68 to 83 target",
        "83 to 98 21",
        "98 to 113 22",
        "113 to 128 target",
        "128 to 143 45",
        "143 to 158 20",
        "158 to 173 target",
        "173 to 188 43",
        "188 to 203 47",
        "203 to 218 target",
        "218 to 233 46",
        "233 to 248 target",
        "248 to 263 2",
      ]),
    );
  });

  it("does not begin again when a squad changes", () => {
    const innings = DEMO_MATCH_DETAILS.innings!.map((i) => (i.innings_number === 2 ? { ...i, created_at: iso(0) } : i));
    const match = { ...DEMO_MATCH_DETAILS, innings } as Match;
    expect(plan(input({ ...over, updated_at: iso(60) }, { match }), 60)).toEqual(plan(input(over, { match }), 60));
  });

  it("gives the camera the openers walking out, and no summary again", () => {
    const named = input({ ...over, striker_id: "a", striker_name: "A", non_striker_id: "b", non_striker_name: "B" });
    expect(plan(named).slice(0, 2)).toEqual(["30 to 45 2", "45 to 60 3"]);
  });

  it("shows only what the rules allow", () => {
    expect(names(input(over, { doc: rules({ break_cards: { on: false, seconds: 15 } }) }))).toEqual(["14"]);
    expect(names(input(over, { doc: rules({ innings_break: { on: false, seconds: 30 } }) }))[0]).toBe("2");
    expect(names(input(over, { doc: rules({ break_cards: { on: false, seconds: 15 }, innings_break: { on: false, seconds: 30 } }) }))).toEqual([]);
  });
});

describe("other breaks", () => {
  it("show the notice first and between the cards", () => {
    const doc = sent(10, { type: "SHOW_STRAP", strap: { id: "s", type: "drinks", title: "", durationMs: -1 } });
    const drinks = input({ innings_number: 1, target_runs: null, runs_needed: null }, { doc });
    expect(plan(drinks, 10).slice(0, 5)).toEqual(["25 to 40 2", "40 to 55 3", "70 to 85 21", "85 to 100 22", "115 to 130 45"]);
  });

  it("show the cards of a Test's innings in play", () => {
    expect(names(input({ innings_per_side: 2, innings_number: 3, play_break: "tea" })).slice(0, 2)).toEqual(["scorecard", "21"]);
  });
});

describe("after the match", () => {
  const won = { status: "completed", result_description: "Harbour Hawks won by 4 wickets" };
  const best = { ...DEMO_MATCH_DETAILS, actual_end_time: iso(0), player_of_the_match: { id: "p", full_name: "A Player" } } as Match;

  it("shows the result, the player of the match, then both sides' cards", () => {
    expect(plan(input(won, { match: best })).slice(0, 8)).toEqual([
      "8 to 53 result",
      "53 to 68 29",
      "83 to 98 2",
      "98 to 113 3",
      "128 to 143 4",
      "143 to 158 5",
      "173 to 188 22",
      "188 to 203 20",
    ]);
  });

  it("says how it ended also when it was abandoned or awarded", () => {
    const off = input({ status: "abandoned", result_description: "Match abandoned: Rain" }, { match: { ...best, player_of_the_match: null } as Match });
    expect(plan(off).slice(0, 2)).toEqual(["8 to 53 result", "68 to 83 2"]);
  });

  it("shows a player of the match who is chosen later at once", () => {
    const later = input({ ...won, updated_at: iso(400) }, { match: best });
    expect(plan(later, 400).slice(0, 2)).toEqual(["404 to 419 29", "434 to 449 2"]);
    // Even when the show is over.
    const late = input({ ...won, updated_at: iso(3000) }, { match: best });
    expect(plan(late, 3000)).toEqual(["3004 to 3019 29"]);
  });

  it("is over after a quarter of an hour", () => {
    expect(plan(input(won, { match: best }), 880).length).toBeGreaterThan(0);
    expect(plan(input(won, { match: best }), 915)).toEqual([]);
  });
});

describe("in play", () => {
  /** After an over: a stand of 45, no bowler yet. */
  const overUp = (n: number, over: Partial<LiveMatchState> = {}) =>
    ({ innings_number: 1, target_runs: null, runs_needed: null, total_balls: n * 6, this_over_balls: "", bowler_id: null, current_bowler_name: null, partnership_runs: 45, striker_runs: 61, last_ball_runs: 1, last_ball_is_wicket: false, events: [ev("over_end")], ...over });

  it("has one more lower third after the end of an over", () => {
    expect(plan(input(overUp(7)))[0]).toBe("8 to 16 partnership");
    // After the last ball's own card.
    expect(plan(input(overUp(7, { last_ball_runs: 6 })))[0]).toBe("13 to 21 partnership");
    // The next bowler first, when they are named at once.
    const named = { bowler_id: "b", current_bowler_name: "B", events: [ev("new_bowler")] };
    expect(plan(input(overUp(7, { ...named, updated_at: iso(3) })))[0]).toBe("14 to 22 partnership");
    expect(plan(input(overUp(7, { ...named, updated_at: iso(12) })))[0]).toBe("8 to 16 partnership");
  });

  it("has a full card in its place every few overs, only until the next bowler is named", () => {
    expect(plan(input(overUp(5)))[0]).toBe("5 to 15 2");
    expect(plan(input(overUp(10)))[0]).toBe("5 to 15 3");
    expect(plan(input(overUp(15)))[0]).toBe("5 to 15 21");
    // Not later than 16 s after the ball.
    expect(plan(input(overUp(5, { last_ball_runs: 4 })))[0]).toBe("9 to 16 2");
    const named = { bowler_id: "b", current_bowler_name: "B", events: [ev("new_bowler")] };
    expect(names(input(overUp(5, named)))[0]).toBe("partnership");
    expect(names(input(overUp(5), { doc: rules({ over_cards: { on: false, seconds: 10 } }) }))[0]).toBe("partnership");
  });

  it("asks how long the match is, and leaves the last two overs alone", () => {
    const cards = (limit: number | null, over: Partial<LiveMatchState> = {}) =>
      Array.from({ length: (limit ?? 40) - 1 }, (_, i) => i + 1).filter((n) =>
        turnsAround(input(overUp(n, { overs_per_innings: limit, ...over })), NOW).some((t) => t.rule === "over_cards"),
      );
    expect(cards(5)).toEqual([]);
    expect(cards(6)).toEqual([3]);
    expect(cards(10)).toEqual([3, 6]);
    expect(cards(20)).toEqual([5, 10, 15]);
    expect(cards(40)).toEqual([10, 20, 30]);
    expect(cards(null, { innings_per_side: 2 })).toEqual([10, 20, 30]);
  });

  it("says nothing more after a wicket, an undo or with a ball bowled", () => {
    const overs = (over: Partial<LiveMatchState>) => turnsAround(input(overUp(5, over)), NOW).filter((t) => t.id.startsWith("over"));
    expect(overs({ last_ball_is_wicket: true })).toEqual([]);
    expect(overs({ events: [] })).toEqual([]);
    expect(overs({ this_over_balls: "wd" })).toEqual([]);
    expect(overs({ total_balls: 31, this_over_balls: "1" })).toEqual([]);
  });

  it("speaks up three times in a quiet spell, never with a full card", () => {
    const quiet = plan(input({ innings_number: 1, target_runs: null, runs_needed: null, total_balls: 50, partnership_runs: 45, bowler_balls: 14 }));
    expect(quiet.map((t) => t.replace(/ \S+$/, ""))).toEqual(["75 to 83", "165 to 173", "255 to 263"]);
  });
});

describe("the whole show", () => {
  const over = { ...nobody, innings_number: 2, innings_completed: false, total_balls: 0, this_over_balls: "", target_runs: 151, runs_needed: 151 };

  it("waits for the row's time and the tournament's data", () => {
    expect(turnsAround(input({ ...over, updated_at: null }), NOW)).toEqual([]);
    expect(turnsAround(input(over, { snapshots: undefined }), NOW)).toEqual([]);
  });

  it("runs so far behind as the score", () => {
    expect(plan(input(over, { delayMs: 30 * S }))[0]).toBe("38 to 68 14");
  });

  it("rests after two take-offs in a row, until the match goes on", () => {
    let doc = sent(40, { type: "PANIC_CLEAR" });
    expect(names(input(over, { doc }), 41).length).toBeGreaterThan(0);
    doc = sent(60, { type: "PANIC_CLEAR" }, doc);
    expect(names(input(over, { doc }), 61)).toEqual([]);
    expect(names(input({ ...over, updated_at: iso(90) }, { doc }), 91).length).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from "vitest";
import { settingsOf } from "~/app/matches/[id]/score/match-settings";
import { settingsChange, type SettingsInnings } from "~/lib/match-changes";
import type { MatchesRow } from "~/lib/firebase/types";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";
import { changedSettings, chaseOf, formatsFor, roomFor, settingsNotes } from "../../../mobile/src/scoring/settings";

const first = makeInnings({ id: "i1", innings_number: 1, total_balls: 50, total_runs: 87, total_wickets: 4 });
const chase = makeInnings({ id: "i2", innings_number: 2, team_id: "t2", total_balls: 12, total_wickets: 1, target_runs: 88 });
const batting = makeMatch({ innings: [first] });
const chasing = makeMatch({ current_innings: 2, innings: [{ ...first, is_completed: true }, chase] });
const room = (match: Match) => roomFor(match, settingsOf(match));

/** What the server says to this one change. */
const server = (match: Match, sent: Parameters<typeof settingsChange>[2]) => {
  const change = settingsChange(match as unknown as MatchesRow, (match.innings ?? []) as SettingsInnings[], sent);
  return "error" in change ? change.error : null;
};

describe("how far the overs and wickets go", () => {
  it("stops before what is bowled and out already, where the server would refuse too", () => {
    expect(room(batting).overs).toEqual({ min: 9, max: 50, why: "8.2 are bowled already" });
    expect(room(batting).wickets).toEqual({ min: 5, max: 15, why: "4 are down already" });
    expect(server(batting, { oversPerInnings: 8 })).toContain("already bowled");
    expect(server(batting, { oversPerInnings: 9 })).toBeNull();
    // At the end of an over the next one is the least there can be.
    expect(room(makeMatch({ innings: [{ ...first, total_balls: 48, total_wickets: 1 }] }))).toMatchObject({ overs: { min: 9, why: "8.0 are bowled already" }, wickets: { why: "1 is down already" } });
  });

  it("is free before the first ball, in a chase with its own overs and once it is over", () => {
    const own = { ...chasing, dls_revision: { innings_number: 2, target_runs: 60, overs: 12 } };
    const done = makeMatch({ status: "completed", current_innings: 2, innings: chasing.innings!.map((i) => ({ ...i, is_completed: true })) });
    for (const match of [makeMatch(), own, done]) expect(room(match).overs).toMatchObject({ min: 1, why: null });
    expect(room(makeMatch()).ballsPerOver).toBe(true);
    expect(room(chasing).ballsPerOver).toBe(false);
  });

  it("leaves the wickets of a super over alone", () => {
    const superOver = makeInnings({ id: "i3", innings_number: 3, total_balls: 3, total_wickets: 1 });
    expect(room(makeMatch({ current_innings: 3, innings: [...chasing.innings!, superOver] }))).toMatchObject({ overs: { min: 1 }, wickets: { min: 1 } });
  });

  it("has no overs in a match without a limit", () => {
    expect(room(makeMatch({ match_format: "Test", overs_per_innings: null, innings_per_side: 2 })).overs).toBeNull();
    expect(room(makeMatch({ match_format: "Test", overs_per_innings: 90, innings_per_side: 2 })).overs).toMatchObject({ max: 200 });
  });
});

describe("what the match is called", () => {
  const two = makeMatch({ match_format: "Test", overs_per_innings: null, innings_per_side: 2 });

  it("can be any format the server takes, but not of a match of two innings each", () => {
    expect(formatsFor(batting).map(([format]) => format)).toContain(settingsOf(batting).matchFormat);
    for (const [format] of formatsFor(batting)) expect(server(batting, { matchFormat: format })).toBeNull();
    expect(formatsFor(two)).toEqual([]);
    expect(server(two, { matchFormat: "T20" })).toContain("keeps the format");
  });

  it("is only its overs where the format has others: that is said before it is saved", () => {
    expect(settingsNotes(batting, { matchFormat: "T10" })).toEqual(["T10 means 10 overs a side. The match is shown as 20 overs."]);
    expect(settingsNotes(batting, { matchFormat: "T10", oversPerInnings: 10 })).toEqual([]);
    expect(settingsNotes(batting, { matchFormat: "Custom" })).toEqual([]);
    // A T20 cut short by rain is one still: nobody is asked about its name.
    expect(settingsNotes(batting, { oversPerInnings: 15 })).toEqual([]);
  });
});

describe("what is sent", () => {
  it("is what was changed, and nothing else", () => {
    const was = settingsOf(batting);
    expect(changedSettings(was, was)).toEqual({});
    expect(changedSettings(was, { ...was, oversPerInnings: 12, maxBallsPerOver: 8, freeHit: false })).toEqual({ oversPerInnings: 12, maxBallsPerOver: 8, freeHit: false });
    expect(changedSettings(was, { ...was, title: "  " })).toEqual({});
    expect(changedSettings(was, { ...was, title: " Final " })).toEqual({ title: "Final" });
  });
});

describe("what saving does besides", () => {
  it("says that the target stays when the overs of a chase are cut", () => {
    expect(chaseOf(chasing)).toBe(chase);
    expect(settingsNotes(chasing, { oversPerInnings: 15 })).toEqual(["Both innings count as 15 overs. The target stays 88."]);
    expect(settingsNotes(chasing, { oversPerInnings: 1 })).toEqual(["Both innings count as 1 over. The target stays 88."]);
    const own = { ...chasing, dls_revision: { innings_number: 2, target_runs: 88, overs: 12 } };
    expect(settingsNotes(own, { oversPerInnings: 15 })).toEqual(["The chase keeps its own 12 overs and its target of 88."]);
    own.dls_revision.overs = 1;
    expect(settingsNotes(own, { oversPerInnings: 15 })).toEqual(["The chase keeps its own 1 over and its target of 88."]);
  });

  it("has nothing to warn of in the first innings, or of a rule for the balls to come", () => {
    expect(chaseOf(batting)).toBeNull();
    expect(settingsNotes(batting, { oversPerInnings: 15, freeHit: false, lastManStands: true })).toEqual([]);
    expect(settingsNotes(makeMatch(), { wideRunsToBatsman: true })).toEqual([]);
  });

  it("says that balls are counted again, and that a result stays", () => {
    expect(settingsNotes(batting, { wideRunsToBatsman: true })).toEqual(["Every ball so far is counted again for its batter. The totals stay."]);
    expect(settingsNotes({ ...chasing, status: "completed" }, { wicketsPerInnings: 7 })).toEqual(["The result stays as it is."]);
  });

  it("knows no target of a fourth innings or a super over", () => {
    const fourth = makeInnings({ id: "i4", innings_number: 4, target_runs: 9 });
    expect(chaseOf(makeMatch({ current_innings: 4, innings: [...chasing.innings!, fourth] }))).toBeNull();
    expect(chaseOf({ ...chasing, innings_per_side: 2 })).toBeNull();
  });
});

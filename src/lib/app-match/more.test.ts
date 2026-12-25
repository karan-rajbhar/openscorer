import { describe, expect, it } from "vitest";
import { clubChangeOf, lostWith, mistakeMessage, moreOf, moveOf, NO_CLUB, pagesOnTop, STEPS, whenOf } from "../../../mobile/src/matches/more";
import type { BattingPerformance, BowlingPerformance, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const nobody = { scorer: false, streamer: false, organiser: false, club: false, again: false };
const all = { scorer: true, streamer: true, organiser: true, club: true, again: false };
const innings = [makeInnings({ total_balls: 120 })];

describe("what \"⋯\" on a match's page offers", () => {
  /** All but the last of the first group, which is there for everybody ("flag"). */
  const keys = (match: Match, rights = nobody) => moreOf(match, rights).map((group) => group.map((i) => i.key).filter((key) => key !== "flag"));

  it("has a report of a match that is over, and a way to say that it is wrong", () => {
    expect(keys(makeMatch({ status: "completed", innings }))).toEqual([["report", "wrong"]]);
    expect(keys(makeMatch({ status: "abandoned", innings }))).toEqual([["report"]]);
    // Won without a ball: there is nothing in it.
    expect(keys(makeMatch({ status: "completed" }))).toEqual([["wrong"]]);
    expect(keys(makeMatch({ status: "abandoned", innings: [makeInnings()] }))).toEqual([[]]);
  });

  it("has the report as a step of its own, with no browser", () => {
    expect(STEPS).toContain("report");
    expect(moreOf(makeMatch({ status: "completed", innings }), nobody)[0]![0]).toEqual({ key: "report", title: "Full match report", note: "PDF, to share or download" });
  });

  it("offers the same two teams once more, before all else", () => {
    const over = makeMatch({ status: "completed", innings, overs_per_innings: 8 });
    expect(moreOf(over, { ...nobody, again: true })[0]![0]).toEqual({ key: "again", title: "Play again", note: "The same two teams, 8 overs" });
    expect(keys(over, { ...nobody, again: true })).toEqual([["again", "report", "wrong"]]);
  });

  it("leads who may correct it to do so", () => {
    expect(keys(makeMatch({ status: "completed", innings }), { ...nobody, scorer: true })).toEqual([["report", "fix", "stream"]]);
  });

  it("has the way to stream it for everybody, as its link is open to all", () => {
    expect(keys(makeMatch({ status: "scheduled" }))).toEqual([["stream"]]);
    expect(keys(makeMatch({ status: "live", innings }))).toEqual([["stream"]]);
  });

  it("keeps it for who runs the stream once the match is over: a stream outlasts the last ball", () => {
    const over = makeMatch({ status: "completed", innings });
    expect(keys(over, { ...nobody, streamer: true })).toEqual([["report", "wrong", "stream"]]);
    for (const status of ["completed", "abandoned", "cancelled"] as const) {
      expect(keys(makeMatch({ status, innings })).flat()).not.toContain("stream");
      expect(keys(makeMatch({ status, innings }), { ...nobody, scorer: true }).flat()).toContain("stream");
    }
  });

  it("lets a scorer put another player in the place of a wrong one, as soon as somebody has played", () => {
    const played = [makeInnings({ total_balls: 1, batting_performances: [{ user_id: "a", runs_scored: 0 } as BattingPerformance] })];
    const scorer = { ...nobody, scorer: true };
    expect(keys(makeMatch({ innings: played }), scorer)).toEqual([["replace", "stream"], ["scorers"]]);
    expect(keys(makeMatch({ status: "completed", innings: played }), scorer)).toEqual([["report", "fix", "replace", "stream"]]);
    expect(keys(makeMatch({ status: "abandoned", innings: played }), scorer)).toEqual([["report", "replace", "stream"]]);
    expect(keys(makeMatch({ innings: played }))).toEqual([["stream"]]);
    expect(keys(makeMatch({ innings: [makeInnings()] }), scorer)).toEqual([["stream"], ["scorers"]]);
  });

  it("lets its organisers move it, but only before it begins", () => {
    expect(keys(makeMatch({ status: "scheduled" }), all)).toEqual([["stream"], ["scorers", "when", "noShow", "club", "delete"]]);
    expect(keys(makeMatch({ status: "live", innings }), all)).toEqual([["stream"], ["scorers", "club", "delete"]]);
    expect(keys(makeMatch({ status: "completed", innings }), all)).toEqual([["report", "fix", "stream"], ["club", "delete"]]);
    expect(keys(makeMatch({ status: "scheduled" }), { ...all, club: false })).toEqual([["stream"], ["scorers", "when", "noShow", "delete"]]);
  });

  it("does not let a co-scorer change what is the organisers'", () => {
    expect(keys(makeMatch({ status: "scheduled" }), { ...nobody, scorer: true })).toEqual([["stream"], ["scorers", "noShow"]]);
  });

  // Once it has begun it is ended from the scoring page, as after rain.
  it("lets a scorer say that a side did not turn up, until somebody begins to score", () => {
    const scorer = { ...nobody, scorer: true };
    expect(moreOf(makeMatch({ status: "scheduled" }), scorer).flat()).toContainEqual({ key: "noShow", title: "A side did not turn up" });
    expect(keys(makeMatch({ status: "scheduled" })).flat()).not.toContain("noShow");
    for (const status of ["live", "completed", "abandoned", "cancelled"] as const) {
      expect(keys(makeMatch({ status }), all).flat()).not.toContain("noShow");
    }
  });

  // From before the match on: no need to open the scoring page for it.
  it("has who scores it for a scorer, until it is over", () => {
    expect(moreOf(makeMatch({ status: "scheduled" }), { ...nobody, scorer: true })[1]![0]).toEqual({ key: "scorers", title: "Scorers", note: "Who may score this match" });
    expect(keys(makeMatch({ status: "scheduled" })).flat()).not.toContain("scorers");
    expect(keys(makeMatch({ status: "abandoned" }), { ...nobody, scorer: true }).flat()).not.toContain("scorers");
  });

  it("says what becomes of its club", () => {
    const titles = (match: Match) => moreOf(match, all).flat().map((i) => i.title);
    expect(titles(makeMatch())).toContain("Add it to a club");
    expect(titles(makeMatch({ club_id: "c1" }))).toContain("Change its club");
  });

  it("can say of every match that it should not be here", () => {
    for (const status of ["scheduled", "live", "completed", "abandoned", "cancelled"] as const) {
      expect(moreOf(makeMatch({ status }), nobody)[0]!.at(-1)).toEqual({ key: "flag", title: "Report this match" });
    }
  });
});

it("a message to a scorer ends where they say what is wrong", () => {
  expect(mistakeMessage(makeMatch(), "https://site.test")).toBe(
    "Something looks wrong in the scorecard of Royal Tigers v Coastal Kings:\nhttps://site.test/matches/m1?tab=scorecard\nWhat is wrong: ",
  );
});

describe("another day, time, ground or umpire", () => {
  // By this computer's clock, as the phone has its own.
  const at = (local: string) => new Date(local).toISOString();
  const match = makeMatch({ status: "scheduled", scheduled_at: at("2026-11-01T15:30"), venue: "Park ground", umpire1_name: "Lee Brook" });

  it("starts from what is planned", () => {
    expect(whenOf(match)).toEqual({ day: "2026-11-01", time: "15:30", venue: "Park ground", umpire1: "Lee Brook", umpire2: "" });
    expect(whenOf(makeMatch())).toEqual({ day: "", time: "10:00", venue: "", umpire1: "", umpire2: "" });
  });

  it("has nothing to send while nothing is changed", () => {
    expect(moveOf(match, whenOf(match))).toBeNull();
    expect(moveOf(match, { ...whenOf(match), venue: " Park ground ", umpire1: "Lee Brook ", umpire2: " " })).toBeNull();
  });

  it("asks for a day where there is none", () => {
    expect(moveOf(makeMatch(), { ...whenOf(makeMatch()), umpire1: "Lee Brook" })).toBeNull();
    expect(moveOf(makeMatch(), { ...whenOf(makeMatch()), day: "2026-11-02" })).toMatchObject({ scheduledAt: at("2026-11-02T10:00"), venue: null });
  });

  it("keeps the umpires, whom the server would take off", () => {
    expect(moveOf(match, { ...whenOf(match), day: "2026-11-08", time: "09:00", venue: "Hill ground " })).toEqual({
      scheduledAt: at("2026-11-08T09:00"), venue: "Hill ground", umpire1Name: "Lee Brook", umpire2Name: null,
    });
    expect(moveOf(match, { ...whenOf(match), venue: "" })).toMatchObject({ scheduledAt: match.scheduled_at, venue: null, umpire1Name: "Lee Brook" });
  });

  it("saves another umpire alone, and takes one off", () => {
    expect(moveOf(match, { ...whenOf(match), umpire2: "Sam Reed " })).toEqual({
      scheduledAt: match.scheduled_at, venue: "Park ground", umpire1Name: "Lee Brook", umpire2Name: "Sam Reed",
    });
    expect(moveOf(match, { ...whenOf(match), umpire1: "" })).toMatchObject({ umpire1Name: null, umpire2Name: null });
  });
});

describe("the club of a match", () => {
  const clubs = [{ id: "c1", name: "Riverside CC" }, { id: "c2", name: "Hill CC" }];

  it("waits for a club, and for whose players count", () => {
    expect(clubChangeOf(makeMatch(), clubs, "", null)).toMatchObject({ change: null, button: "Choose a club", note: null });
    // Who has played for the club before is still being looked up.
    expect(clubChangeOf(makeMatch(), clubs, "c1", null)).toMatchObject({ change: null, button: "Add to Riverside CC" });
  });

  it("puts a match into a club", () => {
    expect(clubChangeOf(makeMatch(), clubs, "c1", "team1")).toEqual({
      change: { club: "c1", side: "team1" }, button: "Add to Riverside CC", done: "Added to Riverside CC",
      note: "The other team, Coastal Kings, is from outside the club. Its players keep their own stats.",
    });
  });

  it("saves only what is new", () => {
    const match = makeMatch({ club_id: "c1" });
    expect(clubChangeOf(match, clubs, "c1", "both")).toMatchObject({ change: null, button: "Save" });
    expect(clubChangeOf(match, clubs, "c1", "team2")).toMatchObject({ change: { club: "c1", side: "team2" }, done: "Saved" });
    expect(clubChangeOf(match, clubs, "c2", "both")).toMatchObject({ change: { club: "c2", side: "both" }, button: "Add to Hill CC" });
  });

  it("takes a match out of its club", () => {
    expect(clubChangeOf(makeMatch({ club_id: "c1", club_side: "team1" }), clubs, NO_CLUB, null)).toEqual({
      change: { club: null, side: "both" }, button: "Take it out of Riverside CC", done: "Taken out of Riverside CC", note: "The match leaves the figures of Riverside CC.",
    });
  });
});

describe("what goes with a deleted match", () => {
  const bat = (id: string) => ({ id, user_id: id, runs_scored: 20, balls_faced: 20, fours: 1, sixes: 0, is_out: true }) as BattingPerformance;
  const bowl = (id: string) => ({ id, user_id: id, balls_bowled: 60, overs_bowled: 10, runs_conceded: 40, wickets_taken: 1, maidens: 0 }) as BowlingPerformance;
  const played = [
    makeInnings({ total_balls: 120, batting_performances: [bat("a"), bat("b")], bowling_performances: [bowl("x")] }),
    makeInnings({ id: "inn-2", innings_number: 2, team_id: "t2", total_balls: 67, batting_performances: [bat("x")], bowling_performances: [bowl("a")] }),
  ];

  it("names the balls, the players and the tournament's table", () => {
    expect(lostWith(makeMatch({ status: "completed", innings: played, tournament_id: "w1", tournament: { id: "w1", name: "Winter Cup" } }))).toBe(
      "Its scorecard and 187 balls go, and what 3 players did in it leaves their figures. The table of Winter Cup is worked out again without it. This cannot be undone.",
    );
  });

  it("says when it is being played", () => {
    expect(lostWith(makeMatch({ status: "live", innings: [makeInnings({ total_balls: 1, batting_performances: [bat("a")] })] }))).toBe(
      "It is being played now. Its scorecard and 1 ball go, and what 1 player did in it leaves their figures. This cannot be undone.",
    );
  });

  it("makes no more of a match nobody played", () => {
    expect(lostWith(makeMatch({ status: "scheduled", tournament_snapshot: { name: "Winter Cup" } }))).toBe("No ball was bowled in it. It leaves the matches of Winter Cup. This cannot be undone.");
    expect(lostWith(makeMatch({ status: "scheduled" }))).toBe("No ball was bowled in it. This cannot be undone.");
  });
});

it("a deleted match takes all its pages along, also the one for scoring under its own", () => {
  const [home, cup, own, scoring, player] = [{}, { params: { id: "w1" } }, { params: { id: "m1", tab: "scorecard" } }, { params: { id: "m1" } }, { params: { id: "p1" } }];
  expect(pagesOnTop(makeMatch(), [home, own])).toBe(1);
  expect(pagesOnTop(makeMatch(), [home, cup, scoring, own])).toBe(2);
  // Seen before, on the way to a player: that one is further down.
  expect(pagesOnTop(makeMatch(), [home, own, player, own])).toBe(1);
  // Opened alone: there is nothing to go back to.
  expect(pagesOnTop(makeMatch(), [own])).toBe(1);
  expect(pagesOnTop(makeMatch(), [])).toBe(0);
});

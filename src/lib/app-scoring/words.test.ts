import { describe, expect, it } from "vitest";
import type { MatchesRow } from "~/lib/firebase/types";
import type { LiveLastChange } from "~/lib/hooks/useLiveState";
import { endEarlyChange } from "~/lib/match-changes";
import type { Innings, Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";
import { newPlayerWords, nextInningsWords, OTHER, otherScorerWords, refusedWords, standingWords, whyAbandoned } from "../../../mobile/src/scoring/words";

describe("a change the server refused", () => {
  it("names it, says why, and what waits behind it", () => {
    expect(refusedWords("Four, Stone to Field", "Stone bowled the last over.", 4)).toEqual({
      what: "Four, Stone to Field",
      title: '"Four, Stone to Field" was not saved',
      text: "The server refused it: Stone bowled the last over. 3 changes after it wait for this.",
      after: "What you entered after it is sent now.",
    });
    expect(refusedWords("Bowler: Stone", "No such player", 2).text).toBe("The server refused it: No such player. 1 change after it waits for this.");
  });

  it("does without a reason, a name or anything behind it", () => {
    expect(refusedWords(null, null, 1)).toEqual({ what: "This change", title: '"This change" was not saved', text: "The server refused it.", after: null });
  });
});

describe("why a match was abandoned", () => {
  /** The result everybody reads then, in the server's own words. */
  const result = (reason: string, note: string) => {
    const change = endEarlyChange(makeMatch() as unknown as MatchesRow, [], { ...whyAbandoned(reason, note)!, resultType: "no_result" }, "2026-10-17T12:00:00.000Z");
    return "match" in change ? change.match.result_description : change;
  };

  it("goes on with the note, if there is one", () => {
    expect(result("Rain", "")).toBe("Match abandoned: Rain");
    expect(result("Rain", " Stopped after 7.2 overs ")).toBe("Match abandoned: Rain. Stopped after 7.2 overs");
  });

  it("is what was typed where \"Other\" was chosen, which tells nobody anything", () => {
    expect(result(OTHER, "The floodlights went out")).toBe("Match abandoned: The floodlights went out");
    expect(whyAbandoned(OTHER, " ")).toBeNull();
    expect(whyAbandoned(null, "The floodlights went out")).toBeNull();
  });
});

describe("under a new player's name", () => {
  const said = (extra: Partial<Parameters<typeof newPlayerWords>[0]>) => newPlayerWords({ looking: false, twin: null, failed: false, others: false, team: "Lions", ...extra });

  it("says how sure it is that they are new, the most pressing first", () => {
    expect(said({})).toBe("They join Lions");
    expect(said({ others: true })).toBe("Only if none of the people above is them");
    expect(said({ others: true, failed: true })).toBe("Could not look for them. Only if they are new here.");
    expect(said({ others: true, failed: true, twin: "Sandeep Sir" })).toBe("Sandeep Sir is there already. Tap again if this is somebody else.");
    expect(said({ looking: true, failed: true })).toBe("Looking for them first");
  });
});

describe("what another scorer did", () => {
  const at = (minutes: number) => new Date(Date.parse("2026-10-17T12:00:00.000Z") + minutes * 60_000).toISOString();
  const by = (minutes: number, extra: Partial<LiveLastChange> = {}): LiveLastChange => ({ uid: "u2", name: "Asha Stone", at: at(minutes), ...extra });
  const score = (innings_number: number, last_ball_seq: number | null) => ({ innings_number, last_ball_seq });
  const words = (change: LiveLastChange, was: ReturnType<typeof score> | null, is: ReturnType<typeof score>, told: LiveLastChange | null = null) =>
    otherScorerWords({ change, was, is, told, nameOf: (id) => ({ p1: "Ravi", p2: "Noor" })[id] });

  it("says that they took a ball back, the first of an innings too", () => {
    expect(words(by(0), score(1, 14), score(1, 13))).toBe("Asha Stone took back the last ball");
    expect(words(by(0), score(2, 40), score(2, null))).toBe("Asha Stone took back the last ball");
    // Back over the innings break.
    expect(words(by(0, { name: " " }), score(2, null), score(1, 39))).toBe("Another scorer took back the last ball");
  });

  it("says once that they score too, and again after a quiet while", () => {
    expect(words(by(0), null, score(1, 14))).toBe("Asha Stone is scoring this match too");
    expect(words(by(1), score(1, 14), score(1, 15), by(0))).toBeNull();
    expect(words(by(3), score(1, 15), score(1, 16), by(1))).toBe("Asha Stone is scoring this match too");
    expect(words(by(1), score(1, 14), score(2, null), by(0, { uid: "u3" }))).toBe("Asha Stone is scoring this match too");
  });

  it("says what they corrected, whenever they do", () => {
    const correction = { kind: "swap_batters" as const, over: 4, ball: 4, from_id: "p1", to_id: "p2" };
    expect(words(by(1, { correction }), score(1, 15), score(1, 15), by(0))).toBe("Asha Stone swapped Ravi and Noor from 4.4 to the end of the innings");
  });
});

describe("how the side at bat stands, on the board", () => {
  const inn = (more: Partial<Innings> = {}) => makeInnings({ team_id: "t2", innings_number: 2, target_runs: 161, total_runs: 121, total_balls: 90, ...more });
  const match = (more: Partial<Match> = {}) => makeMatch({ status: "live", overs_per_innings: 20, balls_per_over: 6, ...more });
  const owls = { name: "Mill Owls", short_name: "OWL" };

  it("needs so many runs from so many balls, by the name the board has room for", () => {
    expect(standingWords(match(), inn(), owls)).toBe("OWL need 40 runs from 30 balls");
    expect(standingWords(match(), inn(), { name: "Mill Owls", short_name: null })).toBe("Mill Owls need 40 runs from 30 balls");
    expect(standingWords(match(), inn(), null)).toBe("They need 40 runs from 30 balls");
    expect(standingWords(match(), inn({ innings_number: 1, target_runs: null }), owls)).toBeNull();
  });

  it("leads or trails in a match of two innings a side, until the last one is a chase", () => {
    const first = inn({ team_id: "t1", innings_number: 1, target_runs: null, total_runs: 300 });
    const test = match({ innings_per_side: 2, overs_per_innings: null, innings: [first] });
    expect(standingWords(test, inn({ target_runs: null }), owls)).toBe("OWL trail by 179 runs");
    expect(standingWords(test, inn({ target_runs: null, total_runs: 301 }), owls)).toBe("OWL lead by 1 run");
    expect(standingWords(test, first, owls)).toBeNull();
    expect(standingWords(test, inn({ innings_number: 4 }), owls)).toBe("OWL need 40 runs");
  });

  it("has one over in a super over, however long the match was", () => {
    expect(standingWords(match({ overs_per_innings: 3 }), inn({ innings_number: 4, target_runs: 12, total_runs: 4, total_balls: 2 }), owls)).toBe("OWL need 8 runs from 4 balls");
  });

  it("says nothing once the match is over: nobody needs those runs any more", () => {
    expect(standingWords(match({ status: "completed" }), inn(), owls)).toBeNull();
    expect(standingWords(match({ status: "abandoned" }), inn(), owls)).toBeNull();
  });
});

describe("between two innings", () => {
  const words = (more: Partial<Innings>, match: Partial<Match> = {}) =>
    nextInningsWords(makeMatch({ status: "live", overs_per_innings: 3, ...match }), makeInnings({ team_id: "t2", target_runs: null, ...more }), "Mill Owls");

  it("says who comes next, and what they need", () => {
    expect(words({ innings_number: 2, target_runs: 29 })).toEqual({ text: "Mill Owls need 29 to win.", start: "Start the chase" });
    expect(words({ innings_number: 3 }, { innings_per_side: 2 })).toEqual({ text: "Mill Owls bat next.", start: "Start the next innings" });
  });

  it("calls a super over by its name", () => {
    expect(words({ innings_number: 3 })).toEqual({ text: "Mill Owls bat first in the super over.", start: "Start the super over" });
    expect(words({ innings_number: 4, target_runs: 9 })).toEqual({ text: "Mill Owls need 9 to win.", start: "Start the chase" });
  });
});

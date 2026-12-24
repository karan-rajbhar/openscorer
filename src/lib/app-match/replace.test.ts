import { describe, expect, it } from "vitest";
import { changeOf, figuresOf, isReplaced, leftoverWords, sidesOf, waitingWords, whoRows } from "../../../mobile/src/matches/replace";
import type { BattingPerformance, BowlingPerformance, FallOfWicket, Match, TeamPlayer } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

const NAMES: Record<string, string> = { ravi: "Ravi", asif: "Asif", omar: "Omar", dev: "Dev", lee: "Lee", ben: "Ben", kim: "Kim" };
const inSquad = (id: string): TeamPlayer => ({ id: `tp-${id}`, team_id: "", user_id: id, user: { id, full_name: NAMES[id]!, username: id === "asif" ? "asif.k" : null } });
const bat = (id: string, runs: number, balls: number, more: Partial<BattingPerformance> = {}) => ({ id, user_id: id, runs_scored: runs, balls_faced: balls, is_out: false, ...more }) as BattingPerformance;
const bowl = (id: string, wickets: number, runs: number, more: Partial<BowlingPerformance> = {}) => ({ id, user_id: id, balls_bowled: 6, wickets_taken: wickets, runs_conceded: runs, ...more }) as BowlingPerformance;

/** Tigers bat first: Ravi and Omar are in, Lee bowls, and Dev, who plays for the Tigers too, caught one for the Kings. */
const match = (more: Partial<Match> = {}) =>
  makeMatch({
    team1: { id: "t1", name: "Tigers", team_players: ["ravi", "omar", "dev", "asif"].map(inSquad) },
    team2: { id: "t2", name: "Kings", team_players: ["lee", "kim", "ben", "omar"].map(inSquad) },
    innings: [
      makeInnings({
        batting_performances: [bat("ravi", 34, 22, { is_current_batsman: true, is_striker: true }), bat("omar", 0, 0, { is_current_batsman: true })],
        bowling_performances: [bowl("lee", 1, 18, { is_current_bowler: true })],
        fall_of_wickets: [{ id: "w1", batsman_out_id: "x", fielder_id: "ben", dismissal_type: "caught" } as FallOfWicket],
      }),
    ],
    ...more,
  });
const partOf = (id: string, m = match()) => sidesOf(m).flatMap((s) => s.played).find((p) => p.id === id)!;

describe("who may be recorded by mistake", () => {
  it("lists both sides from A to Z, with what each did", () => {
    const [tigers, kings] = sidesOf(match());
    expect([tigers!.team.name, kings!.team.name]).toEqual(["Tigers", "Kings"]);
    expect(tigers!.played.map((p) => [p.name, figuresOf(p)])).toEqual([["Omar", "0* (0)"], ["Ravi", "34* (22)"]]);
    expect(kings!.played.map((p) => [p.name, figuresOf(p)])).toEqual([["Ben", "1 ct"], ["Lee", "1/18"]]);
  });

  it("has a word for who only fielded", () => {
    const m = match();
    m.innings![0]!.fall_of_wickets![0]!.dismissal_type = "hit_wicket";
    expect(figuresOf(partOf("ben", m))).toBe("Fielded");
  });

  it("keeps the rest of each squad apart, and says who played for the other side", () => {
    const [tigers, kings] = sidesOf(match());
    expect(tigers!.others).toEqual([{ id: "asif", name: "Asif", note: "@asif.k" }, { id: "dev", name: "Dev", note: null }]);
    expect(kings!.others).toEqual([{ id: "kim", name: "Kim", note: null }, { id: "omar", name: "Omar", note: "Played for Tigers" }]);
  });
});

describe("who really played", () => {
  it("has the rest of the squad first, and says why the others cannot be it", () => {
    const m = match();
    expect(whoRows(sidesOf(m), "t1", "ravi").map((r) => [r.name, r.disabledReason])).toEqual([
      ["Asif", null],
      ["Dev", null],
      ["Omar", "Already in this match"],
      ["Ravi", "Recorded by mistake"],
    ]);
    // A squad may hold two of one name.
    expect(whoRows(sidesOf(m), "t1", "ravi")[0]).toMatchObject({ id: "asif", username: "asif.k", detail: "@asif.k" });
  });

  // Two people's runs would become one person's.
  it("does not offer somebody of this squad who played for the other side", () => {
    expect(whoRows(sidesOf(match()), "t2", "lee").map((r) => [r.name, r.disabledReason])).toEqual([
      ["Kim", null],
      ["Ben", "Already in this match"],
      ["Lee", "Recorded by mistake"],
      ["Omar", "Already in this match"],
    ]);
  });
});

describe("what a replacement does", () => {
  const said = (m: Match, id: string) => changeOf(m, partOf(id, m), "Asif").map((r) => [r.is, r.title, r.note]);
  const over = (more: Partial<Match> = {}) => match({ status: "completed", ...more });

  it("says what moves, and what stays", () => {
    expect(said(over(), "ravi")).toEqual([
      ["moves", "What Ravi did moves to Asif", "34 runs"],
      ["stays", "The score stays the same", null],
      ["stays", "Ravi stays in the squad", null],
    ]);
  });

  it("names the award that goes over too", () => {
    expect(said(over({ player_of_the_match_id: "ravi" }), "ravi")[0]![2]).toBe("34 runs, and player of the match");
    expect(said(over({ player_of_the_match_id: "lee" }), "ravi")[0]![2]).toBe("34 runs");
  });

  it("says who goes on from here while it is played", () => {
    expect(said(match(), "ravi")[1]).toEqual(["moves", "Asif bats on from here", null]);
    expect(said(match(), "lee")[1]).toEqual(["moves", "Asif bowls on from here", null]);
    // A catch, and nothing now.
    expect(said(match(), "ben").map((r) => r[0])).toEqual(["moves", "stays", "stays"]);
    // Between the innings, the last two are still down as batting.
    const ended = match();
    ended.innings![0]!.is_completed = true;
    expect(said(ended, "ravi").map((r) => r[0])).toEqual(["moves", "stays", "stays"]);
  });

  it("does not speak of no runs for who has just come in", () => {
    expect(said(match(), "omar")[0]).toEqual(["moves", "Asif takes the place of Omar", "Nothing scored yet"]);
    expect(said(match(), "omar")[1]).toEqual(["moves", "Asif bats on from here", null]);
  });
});

it("says that what waits on the phone goes first", () => {
  expect(waitingWords(0)).toBeNull();
  expect(waitingWords(1)).toBe("1 change still waits on this phone. It is sent first.");
  expect(waitingWords(3)).toBe("3 changes still wait on this phone. They are sent first.");
});

// The answer was lost on a weak signal: what is there tells.
it("sees that it was done after all", () => {
  const before = match();
  expect(isReplaced(before, "ravi", "asif")).toBe(false);
  const after = JSON.parse(JSON.stringify(before.innings).replace(/"ravi"/g, '"asif"')) as Match["innings"];
  expect(isReplaced(match({ innings: after }), "ravi", "asif")).toBe(true);
  // The other scorer has brought in the right one as a new batter: both play.
  expect(isReplaced(before, "ravi", "omar")).toBe(false);
  // Undone meanwhile: neither of them plays.
  expect(isReplaced(match({ innings: [] }), "ravi", "asif")).toBe(false);
});

describe("what is left of who was recorded by mistake", () => {
  const ask = (otherMatches: number) => leftoverWords("Ravi", "Asif", "Tigers", otherMatches);

  it("asks to take them off the squad when this was their only match", () => {
    expect(ask(0)).toEqual({ title: "Take Ravi off the squad?", note: "Ravi has no other match and has never signed in. Left in the squad, they may be picked by mistake again." });
  });

  it("asks whether they are one person when there are more matches", () => {
    expect(ask(1)).toEqual({ title: "Are Ravi and Asif one person?", note: "Ravi has 1 other match and has never signed in. If they are one, put them together in the squad of Tigers, and it counts for Asif too." });
    expect(ask(4).note).toBe("Ravi has 4 other matches and has never signed in. If they are one, put them together in the squad of Tigers, and they count for Asif too.");
  });
});

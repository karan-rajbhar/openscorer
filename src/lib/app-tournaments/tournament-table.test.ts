import { describe, expect, it } from "vitest";
import type { CupMatch, Entry, Standing, TournamentPage } from "../../../mobile/src/data/tournament";
import { fieldsOf, formOfTournament, newForm, problemOf } from "../../../mobile/src/tournaments/form";
import { chancesOf, changesOf, columnsOf, fits, formOf, nameIn, nrrText, placesToAsk, playedOf, resultFor, sayRow, tablesOf } from "../../../mobile/src/tournaments/table";
import { tournamentRulesFrom, tournamentShapeFrom } from "~/app/tournaments/rules";
import { makeInnings, makeMatch } from "~/test/factories";

const row = (team: string, points = 0, more: Partial<Standing> = {}): Standing => ({
  id: team, team_id: team, matches_played: 2, wins: points / 2, losses: 2 - points / 2, ties: 0, no_results: 0, points, net_run_rate: 0,
  team: { id: team, name: `Team ${team}`, short_name: team, logo_url: null }, ...more,
});
const match = (home: string, away: string, more: Partial<CupMatch> = {}): CupMatch => ({ ...makeMatch({ id: `${home}${away}`, team1_id: home, team2_id: away, status: "scheduled" }), ...more });
const won = (home: string, away: string, more: Partial<CupMatch> = {}) => match(home, away, { status: "completed", result_type: "win", winning_team_id: home, ...more });
const inGroup = (group_name: string) => ({ stage: "group", round: 1, group_name });
const entry = (team_id: string, status = "confirmed"): Entry => ({ id: `e-${team_id}`, team_id, status, registered_at: null, team: null });
/** The tables of a tournament of these teams. */
const tables = (tournament_format: string, table: Standing[], matches: CupMatch[], entries = table.map((r) => entry(r.team_id))) =>
  tablesOf({ tournament: { tournament_format } as TournamentPage["tournament"], entries, table, matches });

describe("the points table", () => {
  it("has a column for ties and matches without a result only once there is one", () => {
    expect(columnsOf([row("a")]).map((c) => c.label)).toEqual(["P", "W", "L"]);
    expect(columnsOf([row("a", 1, { ties: 1 }), row("b", 1, { no_results: 1 })]).map((c) => c.label)).toEqual(["P", "W", "L", "T", "NR"]);
  });

  it("says whose points were changed and why, and a row in one sentence", () => {
    expect(changesOf([row("a", 4, { points_adjustment: -1, adjustment_reason: " Late start " }), row("b"), row("c", 2, { points_adjustment: 2 })])).toEqual([
      "Team a: 1 point taken (Late start)", "Team c: 2 points added",
    ]);
    expect(sayRow(row("a", 2, { net_run_rate: 1.256, qualification_status: "qualified" }), 1)).toBe("1. Team a, 2 points from 2 matches, 1 won, 1 lost, net run rate +1.26, qualified");
    expect([nrrText(null), nrrText(0), nrrText(-0.5), nrrText(9.99), nrrText(11.25), nrrText(-12.04)]).toEqual(["–", "0.00", "-0.50", "+9.99", "+11.3", "-12.0"]);
  });

  it("has whole names where they can be read, and room for a short one on the narrowest phone", () => {
    const at = (phone: number, columns: number) => nameIn(phone - 58, columns);
    const whole = (phone: number, columns: number) => ["Harbour Town", "Northfield Strikers", "St Anne's Old Boys Association"].map((name) => fits(name, at(phone, columns).room));
    expect([whole(320, 3), whole(360, 4), whole(412, 3)]).toEqual([[true, false, false], [true, true, false], [true, true, true]]);
    // The crest goes before the name does.
    expect([at(320, 3).crest, at(320, 4).crest, at(320, 5).crest, at(360, 5).crest]).toEqual([true, false, false, true]);
    for (const phone of [320, 360, 393, 412]) for (const columns of [3, 4, 5]) expect(at(phone, columns).room).toBeGreaterThan(40);
    // Large letters take the crest's place first, and then the short name is whole.
    expect([nameIn(320 - 58, 3, 1.4), nameIn(412 - 58, 3, 1.4)].map(({ crest, room }) => [crest, fits("Strikers", room)])).toEqual([[false, true], [true, true]]);
  });

  it("remembers a team's last five, the latest last", () => {
    const played = [won("a", "x"), won("a", "b"), won("c", "a"), match("a", "d", { status: "completed", result_type: "tie" }), match("e", "a", { status: "abandoned", result_type: "abandoned" }), won("b", "c"), won("a", "f"), match("a", "g")];
    expect(formOf("a", played)).toEqual(["W", "L", "T", "NR", "W"]);
    expect(formOf("nobody", played)).toEqual([]);
  });

  it("lists what is over with the latest first, a result given ahead of its day under the day it was given", () => {
    const awarded = match("a", "d", { status: "abandoned", winning_team_id: "a", scheduled_at: "2026-07-30T04:30:00.000Z", actual_end_time: "2026-07-25T09:00:00.000Z" });
    const matches = [won("a", "b", { scheduled_at: "2026-07-24T04:30:00.000Z" }), won("b", "c", { scheduled_at: "2026-07-26T04:30:00.000Z" }), match("c", "d", { status: "live" }), awarded, match("b", "d")];
    expect(playedOf(matches).map((m) => m.id)).toEqual(["bc", "ad", "ab"]);
  });

  it("tells a result from one team's side", () => {
    const by = (result_description: string) => won("a", "b", { result_description });
    const told = (m: CupMatch) => [resultFor("a", m), resultFor("b", m)];
    expect(told(by("Team a won by 12 runs"))).toEqual(["Won by 12 runs", "Lost by 12 runs"]);
    expect(told(by("Won by an innings and 3 runs"))).toEqual(["Won by an innings and 3 runs", "Lost by an innings and 3 runs"]);
    expect(told(by("Match tied. Team a won (Super Over)"))).toEqual(["Won in a Super Over", "Lost in a Super Over"]);
    expect(told(by("Team a awarded the match"))).toEqual(["Won", "Lost"]);
    const even = (result_type: string, status = "completed") => resultFor("a", match("a", "b", { status, result_type }));
    expect([even("tie"), even("draw"), even("no_result"), even("abandoned", "abandoned")]).toEqual(["Tied", "Drawn", "No result", "No result"]);
    // Nobody won, and the organisers said who goes on.
    const on = (team_ids: string[], cup = false) => told(match("a", "b", { status: "completed", result_type: "tie", through: { team_ids, cup } }));
    expect(on(["b"])).toEqual(["Tied", "Tied, went through"]);
    expect([on(["a"], true), on(["a", "b"], true)]).toEqual([["Tied, got the cup", "Tied"], ["Tied, shared the cup", "Tied, shared the cup"]]);
  });

  it("is one for each group, without what was won in the knockout", () => {
    const innings = [makeInnings({ team_id: "a", total_runs: 100, total_balls: 120 }), makeInnings({ team_id: "b", innings_number: 2, total_runs: 80, total_balls: 120, target_runs: 101 })];
    const matches = [won("a", "b", { ...inGroup("A"), innings }), won("c", "d", inGroup("B")), won("a", "c", { stage: "knockout", round: 1 })];
    const table = [row("a", 5, { points_adjustment: 1 }), row("c", 2), row("b", 0), row("d", 0)];
    const groups = tables("mixed", table, matches);
    expect(groups.map((g) => [g.name, g.rows.map((r) => `${r.team_id} ${r.points}`)])).toEqual([["Group A", ["a 3", "b 0"]], ["Group B", ["c 2", "d 0"]]]);
    expect(groups[0]!.rows[0]!.net_run_rate).toBe(1);
    expect(tables("league", table, [won("a", "b")])).toMatchObject([{ name: null, rows: table }]);
  });

  it("counts a match made again by hand for its group, and has a table for who is in none", () => {
    const at = (created_at: string) => ({ created_at });
    const matches = [
      won("a", "b", inGroup("A")), won("c", "a", inGroup("A")), won("x", "y", inGroup("B")),
      // Deleted and made again with New match; a team that came late; two of one group after the knockout was made.
      won("c", "b", at("2026-07-01T10:00:00Z")), won("late", "a", at("2026-07-02T10:00:00Z")),
      won("a", "x", { stage: "knockout", round: 1, ...at("2026-07-03T10:00:00Z") }), { ...won("a", "c", at("2026-07-04T10:00:00Z")), id: "third" },
    ];
    const stored = ["a", "b", "c", "x", "y"].map((t) => row(t)).concat(row("late", 2));
    expect(tables("mixed", stored, matches).map((g) => [g.name, g.rows.map((r) => `${r.team_id} ${r.matches_played} ${r.points}`)])).toEqual([
      ["Group A", ["c 2 4", "a 2 2", "b 2 0"]], ["Group B", ["x 1 2", "y 1 0"]], ["No group", ["late 2 2"]],
    ]);
  });

  it("has a drawn Test once, as a draw", () => {
    const [group] = tables("mixed", [row("a", 1, { draws: 1 }), row("b", 1, { draws: 1 })], [match("a", "b", { ...inGroup("A"), status: "completed", result_type: "draw", innings_per_side: 2 })]);
    expect(columnsOf(group!.rows).map((c) => [c.label, group!.rows[0]![c.key]])).toEqual([["P", 1], ["W", 0], ["L", 0], ["D", 1]]);
  });
});

it("a group's table has teams level on everything in the order in which the server takes them", () => {
  const washedOut = (home: string, away: string, id: string) => match(home, away, { ...inGroup("A"), id, status: "abandoned", result_type: "abandoned" });
  const order = (matches: CupMatch[]) => tables("mixed", ["a", "b", "c"].map((t) => row(t, 2)), matches)[0]!.rows.map((r) => r.team_id);
  // It reads them by their ids, the app the first played first.
  const played = [washedOut("a", "b", "3"), washedOut("c", "a", "1"), washedOut("b", "c", "2")];
  expect([order(played), order([...played].reverse())]).toEqual([["c", "a", "b"], ["c", "a", "b"]]);
});

describe("who can still qualify", () => {
  const words = (rows: Standing[], left: Record<string, number>, spots: number) =>
    chancesOf({ name: null, rows, left: new Map(Object.entries(left)) }, spots).map((c) => `${c.row.team_id} ${c.state}: ${c.words}`);

  it("says who is in, who is out and what the others need at least", () => {
    const rows = [row("a", 8), row("b", 4), row("c", 2), row("d", 0)];
    expect(words(rows, { b: 1, c: 2, d: 1 }, 2)).toEqual([
      "a in: Certain of a place", "b open: In for now, 1 match left", "c open: Needs at least 2 points from 2 matches, and others still play", "d out: Cannot get there any more",
    ]);
  });

  it("does not leave it to net run rate while somebody can still pass", () => {
    const rows = [row("a", 6), row("b", 2), row("c", 2), row("d", 0)];
    expect(words(rows, { c: 1, d: 1 }, 2)[1]).toBe("b open: No matches left: level on points, and others still play");
    // The only one that plays on cannot reach them.
    expect(words([row("a", 4), row("b", 4), row("c", 1), row("d", 0)], { d: 1 }, 1).slice(0, 2)).toEqual([
      "a open: No matches left and level on points: net run rate decides", "b open: No matches left and level on points: net run rate decides",
    ]);
    expect(words([row("a", 4), row("b", 2)], { b: 1 }, 1)).toEqual(["a open: No matches left: in, unless others catch up", "b open: Needs at least 2 points from 1 match"]);
  });

  it("does not tell the last round of six that one win is enough", () => {
    const rows = [row("a", 6), row("b", 6), row("c", 4), row("d", 4), row("e", 2), row("f", 0)];
    expect(words(rows, { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1 }, 1).slice(2)).toEqual([
      "c open: Needs at least 2 points from 1 match, and others still play", "d open: Needs at least 2 points from 1 match, and others still play",
      "e out: Cannot get there any more", "f out: Cannot get there any more",
    ]);
  });

  it("says what the organisers set, and is sure of nobody else by it", () => {
    const put = (team: string, points: number) => row(team, points, { qualification_status: "qualified" });
    expect(words([row("b", 8, { qualification_status: "eliminated" }), row("c", 2), put("a", 0)], {}, 1).slice(0, 2)).toEqual(["b out: Set by the organiser", "c open: No matches left"]);
    // Two of the four who will go on are named: that says nothing yet of the first two places.
    const rows = [put("a", 8), put("b", 6), row("c", 6), row("d", 0)];
    expect(words(rows, { a: 1, b: 1, c: 1, d: 1 }, 2)).toEqual(["a in: Set by the organiser", "b in: Set by the organiser", "c open: 1 match left", "d out: Cannot get there any more"]);
    // One place is given: c and d play for the other.
    expect(words([put("b", 2), row("c", 6), row("d", 4)], { b: 1, c: 1, d: 1 }, 2).slice(1)).toEqual(["c open: In for now, 1 match left", "d open: Needs at least 2 points from 1 match, and others still play"]);
  });

  it("counts the matches nobody has made yet", () => {
    // Everyone meets everyone twice; the first half is nearly over, the second not made.
    const table = [row("a", 6), row("b", 2), row("d", 2), row("c", 0)];
    const first = [won("a", "b"), won("a", "c"), won("a", "d"), won("b", "c"), won("d", "b"), match("c", "d")];
    const states = (format: string, matches: CupMatch[], entries?: Entry[], rows = table) => {
      const [all] = tables(format, rows, matches, entries);
      return all!.left && chancesOf(all!, 1).map((c) => c.state);
    };
    expect(states("round_robin", first)).toEqual(["open", "open", "open", "open"]);
    expect(states("league", first)).toEqual(["in", "out", "out", "out"]);
    // Entered week by week: after the first, nobody is out.
    expect(states("league", [won("a", "b"), won("c", "d")], undefined, [row("a", 2), row("c", 2), row("b"), row("d")])).toEqual(["open", "open", "open", "open"]);
    // A team that has left plays no more.
    expect(states("league", first.filter((m) => m.status !== "scheduled"), ["a", "b", "d"].map((t) => entry(t)))).toEqual(["in", "out", "out", "out"]);
  });

  it("is not asked when nobody can tell how many matches will come", () => {
    const table = [row("a", 6), row("b", 2), row("c", 2)];
    const once = [won("a", "b"), won("a", "c"), won("b", "c")];
    const asked = (format: string, matches: CupMatch[]) => tables(format, table, matches).map((t) => t.left && Object.fromEntries(t.left));
    // A final was added, or a second half by hand.
    expect(asked("league", [...once, match("a", "b")])).toEqual([null]);
    // One without a result is played again: that is no second half.
    expect(asked("league", [match("b", "a", { status: "abandoned", result_type: "abandoned" }), ...once.slice(1), match("a", "b")])).toEqual([{ a: 1, b: 1, c: 0 }]);
    // Points do not decide there, or the groups are not made.
    expect([asked("knockout", once), asked("mixed", once)]).toEqual([[null], [null]]);
    const groups = [won("a", "b", inGroup("A")), match("b", "c", inGroup("A"))];
    expect(asked("mixed", groups)).toEqual([{ a: 1, b: 1, c: 2 }]);
    // Who went through is known once the knockout is made.
    expect(asked("mixed", [...groups, match("a", "c", { stage: "knockout", round: 1 })])).toEqual([null]);
    expect(asked("league", [...once.slice(1), match("a", "b", { stage: "knockout", round: 1 })])).toEqual([null]);
  });

  it("asks only about fewer places than teams", () => {
    expect([placesToAsk([row("a")]), placesToAsk([row("a"), row("b"), row("c")]), placesToAsk("abcdef".split("").map((t) => row(t)))]).toEqual([[], [1, 2], [1, 2, 4]]);
  });
});

describe("the form of a tournament", () => {
  const form = { ...newForm("2026-12-23"), name: " Valley Cup " };
  const sent = (f: typeof form) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fieldsOf(f))) data.set(k, v);
    return { ...tournamentRulesFrom(data), ...tournamentShapeFrom(data), name: data.get("name") };
  };

  it("needs a name, and nothing else to begin", () => {
    expect(problemOf(newForm("2026-12-23"))).toEqual({ at: "name", words: "Give it a name" });
    expect(problemOf(form)).toBeNull();
    expect(sent(form)).toEqual({ name: "Valley Cup", match_format: "T20", overs_per_innings: 20, wickets_per_innings: 10, match_days: null, tournament_format: "league", start_date: "2026-12-23", end_date: null });
  });

  it("sends what the server takes: eight overs, a Test", () => {
    expect(sent({ ...form, overs: "8", wickets: "7", format: "mixed" })).toMatchObject({ match_format: "Custom", overs_per_innings: 8, wickets_per_innings: 7, tournament_format: "mixed" });
    expect(sent({ ...form, test: true, days: "3", overs: "" })).toMatchObject({ match_format: "Test", overs_per_innings: null, match_days: 3 });
  });

  it("says what is wrong before it is sent", () => {
    expect([{ overs: "0" }, { overs: "" }, { overs: "51" }, { overs: "0", test: true }, { wickets: "16" }, { end: "2026-12-22" }, { start: "", end: "2026-12-22" }].map((x) => problemOf({ ...form, ...x })?.at)).toEqual(
      ["overs", "overs", "overs", undefined, "wickets", "end", undefined],
    );
  });

  it("asks whether the last batter bats on alone, and sends it either way", () => {
    expect(fieldsOf(form)).toMatchObject({ last_man_stands: "false" });
    expect(fieldsOf({ ...form, alone: true })).toMatchObject({ last_man_stands: "true" });
  });

  it("opens with what the tournament has, and changes nothing by saving it", () => {
    const t = {
      id: "cup", name: "Valley Cup", status: "ongoing", start_date: "2026-07-15", end_date: null, venue: null, match_format: "T20", tournament_format: "round_robin", overs_per_innings: null, custom_overs: null,
      description: "Sundays", club_id: "club", season_id: "s1", wickets_per_innings: null, club: null,
    };
    expect(fieldsOf(formOfTournament({ ...t, last_man_stands: true }))).toMatchObject({ last_man_stands: "true" });
    expect(fieldsOf(formOfTournament(t))).toMatchObject({ name: "Valley Cup", last_man_stands: "false", tournament_format: "round_robin", match_format: "T20", overs_per_innings: "20", start_date: "2026-07-15", end_date: "", description: "Sundays", season_id: "s1" });
  });
});

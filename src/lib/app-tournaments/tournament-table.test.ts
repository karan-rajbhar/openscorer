import { describe, expect, it } from "vitest";
import type { CupMatch, Standing } from "../../../mobile/src/data/tournament";
import { fieldsOf, formOfTournament, newForm, problemOf } from "../../../mobile/src/tournaments/form";
import { chancesOf, changesOf, columnsOf, fits, formOf, inTableOrder, nameIn, nrrText, placesToAsk, resultFor, sayRow, tablesOf } from "../../../mobile/src/tournaments/table";
import { tournamentRulesFrom, tournamentShapeFrom } from "~/app/tournaments/rules";
import { makeInnings, makeMatch } from "~/test/factories";

const row = (team: string, points = 0, more: Partial<Standing> = {}): Standing => ({
  id: team, team_id: team, matches_played: 2, wins: points / 2, losses: 2 - points / 2, ties: 0, no_results: 0, points, net_run_rate: 0,
  team: { id: team, name: `Team ${team}`, short_name: team, logo_url: null }, ...more,
});
const match = (home: string, away: string, more: Partial<CupMatch> = {}): CupMatch => ({ ...makeMatch({ id: `${home}${away}`, team1_id: home, team2_id: away, status: "scheduled" }), ...more });
const won = (home: string, away: string, more: Partial<CupMatch> = {}) => match(home, away, { status: "completed", result_type: "win", winning_team_id: home, ...more });

describe("the points table", () => {
  it("is in the order of points, net run rate, wins", () => {
    const rows = [row("a", 2, { net_run_rate: -1 }), row("b", 2, { net_run_rate: 0.5 }), row("c", 4), row("d", 0, { net_run_rate: null })];
    expect(inTableOrder(rows).map((r) => r.team_id)).toEqual(["c", "b", "a", "d"]);
  });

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
  });

  it("remembers a team's last five, the latest last", () => {
    const played = [won("a", "x"), won("a", "b"), won("c", "a"), match("a", "d", { status: "completed", result_type: "tie" }), match("e", "a", { status: "abandoned", result_type: "abandoned" }), won("b", "c"), won("a", "f"), match("a", "g")];
    expect(formOf("a", played)).toEqual(["W", "L", "T", "NR", "W"]);
    expect(formOf("nobody", played)).toEqual([]);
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
  });

  it("is one for each group, without what was won in the knockout", () => {
    const inGroup = (group_name: string) => ({ stage: "group", round: 1, group_name });
    const innings = [makeInnings({ team_id: "a", total_runs: 100, total_balls: 120 }), makeInnings({ team_id: "b", innings_number: 2, total_runs: 80, total_balls: 120, target_runs: 101 })];
    const matches = [won("a", "b", { ...inGroup("A"), innings }), won("c", "d", inGroup("B")), won("a", "c", { stage: "knockout", round: 1 })];
    const table = [row("a", 5, { points_adjustment: 1 }), row("c", 2), row("b", 0), row("d", 0)];
    const groups = tablesOf({ table, matches });
    expect(groups.map((g) => [g.name, g.rows.map((r) => `${r.team_id} ${r.points}`), g.matches.length])).toEqual([["Group A", ["a 3", "b 0"], 1], ["Group B", ["c 2", "d 0"], 1]]);
    expect(groups[0]!.rows[0]!.net_run_rate).toBe(1);
    expect(tablesOf({ table, matches: [won("a", "b")] })).toEqual([{ name: null, rows: table, matches: [won("a", "b")] }]);
  });
});

describe("who can still qualify", () => {
  const words = (rows: Standing[], matches: CupMatch[], spots: number) => chancesOf({ name: null, rows, matches }, spots).map((c) => `${c.row.team_id} ${c.state}: ${c.words}`);

  it("says who is in, who is out and what the others need", () => {
    const rows = [row("a", 8), row("b", 4), row("c", 2), row("d", 0)];
    expect(words(rows, [match("b", "c"), match("c", "d")], 2)).toEqual([
      "a in: Certain of a place", "b open: In for now, 1 match left", "c open: Needs 1 win from 2 matches", "d out: Cannot get there any more",
    ]);
  });

  it("never asks for wins from a team with no match left", () => {
    expect(words([row("a", 4), row("b", 4), row("c", 2)], [match("c", "d")], 1)).toEqual([
      "a open: No matches left and level on points: net run rate decides", "b open: No matches left and level on points: net run rate decides", "c open: Needs 1 win from 1 match",
    ]);
  });

  it("takes the organisers' word over the sums", () => {
    expect(words([row("a", 0, { qualification_status: "qualified" }), row("b", 8, { qualification_status: "eliminated" }), row("c", 2)], [], 1).slice(0, 2)).toEqual(["a in: Certain of a place", "b out: Cannot get there any more"]);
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

  it("opens with what the tournament has, and changes nothing by saving it", () => {
    const t = {
      id: "cup", name: "Valley Cup", status: "ongoing", start_date: "2026-07-15", end_date: null, venue: null, match_format: "T20", tournament_format: "round_robin", overs_per_innings: null, custom_overs: null,
      description: "Sundays", club_id: "club", season_id: "s1", wickets_per_innings: null, club: null,
    };
    expect(fieldsOf(formOfTournament(t))).toMatchObject({ name: "Valley Cup", tournament_format: "round_robin", match_format: "T20", overs_per_innings: "20", start_date: "2026-07-15", end_date: "", description: "Sundays", season_id: "s1" });
  });
});

import { describe, expect, it } from "vitest";
import {
  detailWords,
  extrasWords,
  firstOf,
  inningsOf,
  lastTeams,
  lengthOfTournament,
  lengthWords,
  matchToMake,
  NOTHING_SET,
  sidesToChoose,
  squadWords,
  startsAt,
  teamsToList,
  valuesOf,
  withLength,
  withTournament,
  type Details,
  type Rules,
} from "../../../mobile/src/new-match/setup";
import {
  DEFAULT_SETUP,
  setupBlocker,
  type EligibilityInput,
  type SetupTeam,
} from "~/app/matches/create/match-setup";

const { recentTeamIds: _recent, lastTeam1Id: _last, ...LAST } = DEFAULT_SETUP;
void _recent;
void _last;
const rules = (more: Partial<Rules> = {}): Rules => ({ ...LAST, ...more });
const details = (more: Partial<Details> = {}): Details => ({ ...NOTHING_SET, ...more });
const team = (id: string, more: Partial<SetupTeam> = {}): SetupTeam => ({ id, name: id.toUpperCase(), ...more });
const both = new Set(["a", "b"]);
const missing = (r: Rules, d = details()) => setupBlocker(valuesOf(r, d, team("a"), team("b")), both, both);

describe("the length of a match", () => {
  it("names the format by the overs, and keeps the overs of last time under a Test", () => {
    const eight = withLength(rules(), "one", 8, 5);
    expect(eight).toMatchObject({ matchFormat: "Custom", inningsPerSide: 1, oversPerInnings: 8 });
    expect(withLength(eight, "one", 20, 5).matchFormat).toBe("T20");
    const test = withLength(eight, "test", 8, 3);
    expect(test).toMatchObject({ matchFormat: "Test", days: 3, oversPerInnings: 8 });
    expect(inningsOf(test)).toBe("test");
    // Twenty overs in each of two innings is no T20.
    const two = withLength(test, "two", 20, 2);
    expect(two).toMatchObject({ matchFormat: "Custom", inningsPerSide: 2, days: 2 });
    expect(inningsOf(two)).toBe("two");
    expect(inningsOf(withLength(two, "one", 12, 2))).toBe("one");
  });

  it("is said as every page says a format", () => {
    expect(lengthWords(rules())).toBe("T20 · 20 overs a side");
    expect(lengthWords(withLength(rules(), "one", 7, 5))).toBe("7 overs a side");
    expect(lengthWords(withLength(rules(), "one", 1, 5))).toBe("1 over a side");
    expect(lengthWords(withLength(rules(), "test", 20, 4))).toBe("Test · 4 days");
    expect(lengthWords(withLength(rules(), "two", 40, 1))).toBe("Two innings · 1 day · 40 overs an innings");
    expect(lengthWords(withLength(rules(), "two", 1, 1))).toBe("Two innings · 1 day · 1 over an innings");
  });

  it("comes from the tournament, and says so when it was changed", () => {
    const cup = { match_format: "Custom", overs_per_innings: 12, wickets_per_innings: 8 };
    const own = withTournament(withLength(rules(), "test", 20, 5), cup);
    expect(own).toMatchObject({ matchFormat: "Custom", inningsPerSide: 1, oversPerInnings: 12, wicketsPerInnings: 8 });
    expect(lengthOfTournament(own, cup)).toBe("From the tournament");
    expect(lengthOfTournament(withLength(own, "one", 10, 5), cup)).toBe("The tournament plays 12 overs a side");
    const tests = withTournament(rules(), { match_format: "Test", match_days: 3 });
    expect(lengthWords(tests)).toBe("Test · 3 days");
    // One that leaves the overs open changes nothing.
    expect(withTournament(rules({ wicketsPerInnings: 7 }), { match_format: "Custom" })).toEqual(rules({ wicketsPerInnings: 7 }));
    expect(lengthOfTournament(rules(), { match_format: "Custom" })).toBeNull();
  });
});

describe("what is missing", () => {
  it("is nothing for each kind of match with its two teams", () => {
    expect(missing(rules())).toBeNull();
    expect(missing(withLength(rules(), "test", 20, 5))).toBeNull();
    expect(missing(withLength(rules(), "two", 80, 2))).toBeNull();
    expect(setupBlocker(valuesOf(rules(), details(), team("a")), both, both)).toBe("Choose the opponent");
  });

  it("is the day and the time of a match for later, both of them", () => {
    expect(missing(rules(), details({ later: true }))).toBe("Pick a date and time");
    expect(missing(rules(), details({ later: true, day: "2026-12-27" }))).toBe("Pick a date and time");
    expect(missing(rules(), details({ later: true, time: "09:30" }))).toBe("Pick a date and time");
    expect(missing(rules(), details({ later: true, day: "2026-12-27", time: "09:30" }))).toBeNull();
  });
});

describe("when it begins", () => {
  it("is now, or the day and time as the phone's clock has them", () => {
    const now = new Date(2026, 11, 23, 14, 5);
    expect(startsAt(details(), now)).toBe(now.toISOString());
    // A day chosen and then left for "now" does not count.
    expect(startsAt(details({ day: "2026-12-27", time: "09:30" }), now)).toBe(now.toISOString());
    expect(startsAt(details({ later: true, day: "2026-12-27", time: "09:30" }), now)).toBe(new Date(2026, 11, 27, 9, 30).toISOString());
    expect(startsAt(details({ later: true, day: "2026-12-27", time: "00:00" }), now)).toBe(new Date(2026, 11, 27).toISOString());
  });
});

describe("what is sent", () => {
  const lions = team("a", { name: "Lions" });
  const tigers = team("b", { name: "Tigers" });
  const nowhere = { tournamentId: "", clubId: "", clubSide: "both" as const };

  it("is two teams and the overs when nothing else was opened", () => {
    const sent = matchToMake(rules(), details(), lions, tigers, nowhere);
    expect(sent).toMatchObject({ title: "Lions vs Tigers", matchFormat: "T20", oversPerInnings: 20, inningsPerSide: 1, wicketsPerInnings: 10, ballsPerOver: 6, team1Id: "a", team2Id: "b" });
    for (const left of ["days", "venue", "umpire1Name", "umpire2Name", "tournamentId", "clubId", "clubSide"] as const) expect(sent[left]).toBeUndefined();
  });

  it("has the last batter bat on alone where the switch is on, and as the tournament has it in one of its matches", () => {
    const box = rules({ wicketsPerInnings: 7, lastManStands: true });
    expect(matchToMake(box, details(), lions, tigers, nowhere)).toMatchObject({ wicketsPerInnings: 7, lastManStands: true });
    expect(detailWords(box, details()).title).toBe("Now · 7 wickets, the last batter bats on");
    expect(withTournament(box, { match_format: "T20" }).lastManStands).toBe(false);
    expect(withTournament(rules(), { match_format: "T20", last_man_stands: true }).lastManStands).toBe(true);
  });

  it("is a Test without overs, over its days", () => {
    expect(matchToMake(withLength(rules(), "test", 20, 3), details(), lions, tigers, nowhere)).toMatchObject({ matchFormat: "Test", oversPerInnings: null, inningsPerSide: 2, days: 3 });
    expect(matchToMake(withLength(rules(), "two", 40, 2), details(), lions, tigers, nowhere)).toMatchObject({ matchFormat: "Custom", oversPerInnings: 40, inningsPerSide: 2, days: 2 });
  });

  it("holds what was typed, and whose figures count in a club's match", () => {
    const typed = details({ title: " Final ", venue: " Green Park ", umpire2: "Asha " });
    const sent = matchToMake(rules({ noballExtrasToBatsman: true }), typed, lions, tigers, { tournamentId: "", clubId: "c1", clubSide: "team1" });
    expect(sent).toMatchObject({ title: "Final", venue: "Green Park", umpire2Name: "Asha", noballExtrasToBatsman: true, clubId: "c1", clubSide: "team1" });
    expect(sent.umpire1Name).toBeUndefined();
    // In a tournament its own club counts, whatever was chosen before.
    const cup = matchToMake(rules(), typed, lions, tigers, { tournamentId: "t1", clubId: "c1", clubSide: "team1" });
    expect(cup.tournamentId).toBe("t1");
    expect(cup.clubId).toBeUndefined();
  });
});

describe("the quiet row", () => {
  it("says what holds if nobody opens it", () => {
    expect(detailWords(rules(), details())).toEqual({ title: "Now · 10 wickets", note: "No ground, no umpires" });
  });

  it("says what was set, and rules that are not the usual ones", () => {
    const set = details({ later: true, day: "2030-12-28", time: "09:30", venue: "Green Park", umpire1: "Asha" });
    expect(detailWords(rules({ wicketsPerInnings: 1, ballsPerOver: 8, wideRunsToBatsman: true }), set)).toEqual({
      title: "Sat 28 Dec 2030, 09:30 · 1 wicket · 8-ball overs · own rules for extras",
      note: "Green Park, 1 umpire",
    });
    expect(detailWords(rules(), details({ later: true, title: "Final", umpire1: "Asha", umpire2: "Ravi" }))).toEqual({ title: "Later · 10 wickets", note: "Final, No ground, 2 umpires" });
    expect(extrasWords(rules())).toBe("6 balls an over, extras as usual");
  });

  it("is there to its end, on a small phone and in large letters too, where the last batter bats on", () => {
    expect(detailWords(rules({ lastManStands: true }), details())).toEqual({ title: "Now · 10 wickets, the last batter bats on", titleLines: 0, note: "No ground, no umpires" });
  });
});

describe("the teams to choose from", () => {
  const mine = team("mine", { created_by: "me", club_id: "c1" });
  const plays = team("plays", { club_id: "c2" });
  const inClub = team("in-club", { club_id: "c1" });
  const far = team("far", { created_by: "me" });
  const input = (more: Partial<EligibilityInput> = {}): EligibilityInput => ({
    teams: [mine, plays, inClub, far], userId: "me", playerTeamIds: ["plays"], clubAdminIds: new Set(), tournamentId: "", clubId: "", tournamentTeamIds: new Set(), isTournamentOrganizer: false, ...more,
  });
  const idsOf = (groups: { teams: SetupTeam[] }[]) => groups.flatMap((g) => g.teams).map((t) => t.id).sort();

  it("are your own in a friendly", () => {
    const sides = sidesToChoose(input());
    expect(idsOf(sides[1])).toEqual(["far", "mine", "plays"]);
    expect(idsOf(sides[2])).toEqual(["far", "mine", "plays"]);
  });

  it("are the club's and those you lead in a club's match, not one you only play in", () => {
    const sides = sidesToChoose(input({ clubId: "c1" }));
    expect(idsOf(sides[2])).toEqual(["far", "in-club", "mine"]);
  });

  it("are only a tournament's own in a tournament, for its organiser too", () => {
    const cup = { tournamentId: "t1", tournamentTeamIds: new Set(["plays", "in-club"]) };
    expect(idsOf(sidesToChoose(input(cup))[1])).toEqual(["plays"]);
    const organiser = sidesToChoose(input({ ...cup, isTournamentOrganizer: true, clubId: "c1" }));
    expect(idsOf(organiser[1])).toEqual(["in-club", "plays"]);
    expect(idsOf(organiser[2])).toEqual(["in-club", "plays"]);
  });

  it("offers those of last time for the empty places, never one team twice", () => {
    const choices = sidesToChoose(input());
    const recent = ["gone", "mine", "far", "plays"];
    const last = (chosen: { 1?: string; 2?: string }) => {
      const { 1: one, 2: two } = lastTeams(recent, choices, chosen);
      return [one?.id, two?.id];
    };
    expect(last({})).toEqual(["mine", "far"]);
    expect(last({ 1: "mine" })).toEqual([undefined, "far"]);
    expect(last({ 1: "far" })).toEqual([undefined, "mine"]);
    expect(last({ 2: "mine" })).toEqual(["far", undefined]);
    expect(last({ 1: "far", 2: "mine" })).toEqual([undefined, undefined]);
    const { 1: none } = lastTeams([], choices, {});
    expect(none).toBeUndefined();
  });
});

describe("the list", () => {
  const groups = [
    { label: "My teams", teams: [team("z"), team("a"), team("m")] },
    { label: "Club teams", teams: [team("k"), team("b", { short_name: "BEE" })] },
  ];
  const lines = (list: { label: string; teams: SetupTeam[] }[]) => list.map((g) => [g.label, g.teams.map((t) => t.id)]);

  it("has the last ones on top, each team once", () => {
    expect(lines(teamsToList(groups, ["b", "z", "gone"], ""))).toEqual([
      ["Recent", ["b", "z"]],
      ["My teams", ["a", "m"]],
      ["Club teams", ["k"]],
    ]);
    expect(lines(teamsToList(groups, [], ""))).toEqual([
      ["My teams", ["a", "m", "z"]],
      ["Club teams", ["b", "k"]],
    ]);
  });

  it("has what was typed, in capitals or not, by the short name too", () => {
    expect(lines(teamsToList(groups, ["b"], "Be"))).toEqual([["Club teams", ["b"]]]);
    expect(lines(teamsToList(groups, ["b"], "x"))).toEqual([]);
  });

  it("says how many more there are", () => {
    const { shown, left } = firstOf(groups, 4);
    expect(lines(shown)).toEqual([["My teams", ["z", "a", "m"]], ["Club teams", ["k"]]]);
    expect(left).toBe(1);
    expect(lines(firstOf(groups, 3).shown)).toEqual([["My teams", ["z", "a", "m"]]]);
    expect(firstOf(groups, 5).left).toBe(0);
  });

  it("says who is in a team before it is chosen", () => {
    const names = ["Asha Verma", "K L Ravi", "John", "Mia"].map((name) => ({ id: name, name }));
    expect(squadWords(team("a", { player_count: 12, players: names }))).toBe("12 players: Asha, Ravi, John");
    expect(squadWords(team("a", { player_count: 1, players: names.slice(0, 1) }))).toBe("1 player: Asha");
    expect(squadWords(team("a", { player_count: 2 }))).toBe("2 players");
    expect(squadWords(team("a", { player_count: 0 }))).toBe("No players yet");
    // Not known is not "none".
    expect(squadWords(team("a", { player_count: null }))).toBeNull();
  });
});

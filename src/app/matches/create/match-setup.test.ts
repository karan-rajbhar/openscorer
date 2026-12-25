import { afterEach, describe, expect, it, vi } from "vitest";
import {
  beforeWords,
  DEFAULT_SETUP,
  formatForOvers,
  loadSetup,
  matchesTeamQuery,
  mayMeetInClub,
  mayPlayForClub,
  onlyTeamOf,
  saveSetup,
  SETUP_STORAGE_KEY,
  setupAfter,
  setupBlocker,
  sidesAfter,
  sortByRecent,
  type MatchBefore,
  type SetupTeam,
  type SetupValues,
} from "./match-setup";

const valid: SetupValues = {
  team1Id: "a",
  team2Id: "b",
  oversPerInnings: 20,
  wicketsPerInnings: 10,
  ballsPerOver: 6,
  when: "now",
  scheduledAt: "",
};
const both = new Set(["a", "b"]);

describe("formatForOvers", () => {
  it("maps preset overs to their format and anything else to Custom", () => {
    expect(formatForOvers(20)).toBe("T20");
    expect(formatForOvers(10)).toBe("T10");
    expect(formatForOvers(50)).toBe("ODI");
    expect(formatForOvers(16)).toBe("Custom");
  });
});

describe("setupBlocker", () => {
  it("is null for a complete setup", () => {
    expect(setupBlocker(valid, both, both)).toBeNull();
  });

  it("names the first missing step in plain words", () => {
    expect(setupBlocker({ ...valid, team1Id: "" }, both, both)).toBe(
      "Choose your team",
    );
    expect(setupBlocker({ ...valid, team2Id: "" }, both, both)).toBe(
      "Choose the opponent",
    );
    expect(setupBlocker({ ...valid, team2Id: "a" }, both, both)).toBe(
      "Pick two different teams",
    );
    expect(setupBlocker({ ...valid, oversPerInnings: 0 }, both, both)).toBe(
      "Overs must be between 1 and 50",
    );
    expect(setupBlocker({ ...valid, ballsPerOver: 1 }, both, both)).toBe(
      "Balls per over must be between 2 and 12",
    );
    expect(setupBlocker({ ...valid, when: "later" }, both, both)).toBe(
      "Pick a date and time",
    );
    expect(setupBlocker(valid, both, new Set(["a"]))).toMatch(/opponent/);
  });

  it("calls neither team yours in an organiser's fixture", () => {
    expect(setupBlocker({ ...valid, team1Id: "" }, both, both, true)).toBe(
      "Choose the first team",
    );
    expect(setupBlocker({ ...valid, team2Id: "" }, both, both, true)).toBe(
      "Choose the second team",
    );
  });

  it("takes a Test with no overs, and checks its days", () => {
    const test = { ...valid, oversPerInnings: null, inningsPerSide: 2 as const, days: 5 };
    expect(setupBlocker(test, both, both)).toBeNull();
    expect(setupBlocker({ ...test, days: 6 }, both, both)).toBe(
      "Days must be between 1 and 5",
    );
    // Two innings with a limit per innings may go past a one-day match's 50.
    expect(setupBlocker({ ...test, oversPerInnings: 80 }, both, both)).toBeNull();
    // A limited-overs match needs its overs.
    expect(setupBlocker({ ...valid, oversPerInnings: null }, both, both)).toBe(
      "Set the overs per side",
    );
  });
});

describe("team search and order", () => {
  const teams = [
    { id: "1", name: "Zebras" },
    { id: "2", name: "Ants", short_name: "ANT" },
    { id: "3", name: "Mumbaí Lions", short_name: "MUL" },
  ];

  it("puts recent teams first, then the rest by name", () => {
    expect(sortByRecent(teams, ["3"]).map((t) => t.id)).toEqual([
      "3",
      "2",
      "1",
    ]);
  });

  it("matches name or short name, ignoring case and accents", () => {
    expect(matchesTeamQuery(teams[2]!, "mumbai")).toBe(true);
    expect(matchesTeamQuery(teams[2]!, "mul")).toBe(true);
    expect(matchesTeamQuery(teams[1]!, "zeb")).toBe(false);
    expect(matchesTeamQuery(teams[1]!, "  ")).toBe(true);
  });
});

describe("last-used setup", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("round-trips the setup and keeps recent teams newest first", () => {
    const rules = { ...DEFAULT_SETUP, matchFormat: "T10" as const, oversPerInnings: 10, lastManStands: true };
    saveSetup(rules, "a", "b");
    saveSetup(rules, "c", "a");
    const loaded = loadSetup();
    expect(loaded).toMatchObject({
      matchFormat: "T10",
      oversPerInnings: 10,
      lastManStands: true,
      lastTeam1Id: "c",
      recentTeamIds: ["c", "a", "b"],
    });
  });

  it("falls back to defaults on bad data or blocked storage", () => {
    window.localStorage.setItem(SETUP_STORAGE_KEY, "{not json");
    expect(loadSetup()).toEqual(DEFAULT_SETUP);

    window.localStorage.setItem(
      SETUP_STORAGE_KEY,
      JSON.stringify({ matchFormat: "Hundred", oversPerInnings: 500, days: 9 }),
    );
    expect(loadSetup()).toMatchObject({
      matchFormat: "T20",
      oversPerInnings: 20,
      inningsPerSide: 1,
      days: 5,
    });

    // A Test, and a two-innings Custom match, come back as they were.
    window.localStorage.setItem(
      SETUP_STORAGE_KEY,
      JSON.stringify({ matchFormat: "Test", days: 2 }),
    );
    expect(loadSetup()).toMatchObject({ matchFormat: "Test", days: 2 });
    window.localStorage.setItem(
      SETUP_STORAGE_KEY,
      JSON.stringify({ matchFormat: "Custom", inningsPerSide: 2, oversPerInnings: 80 }),
    );
    expect(loadSetup()).toMatchObject({
      matchFormat: "Custom",
      inningsPerSide: 2,
      oversPerInnings: 80,
    });

    const spy = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    expect(loadSetup()).toEqual(DEFAULT_SETUP);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveSetup(DEFAULT_SETUP, "a", "b")).not.toThrow();
    spy.mockRestore();
  });
});

describe("tournamentRules", () => {
  it("uses the tournament's overs, then its format's, then the legacy field", async () => {
    const { tournamentRules } = await import("./match-setup");
    expect(
      tournamentRules({ match_format: "Custom", overs_per_innings: 16, wickets_per_innings: 8 }),
    ).toEqual({ format: "Custom", overs: 16, wickets: 8 });
    expect(tournamentRules({ match_format: "ODI" })).toEqual({
      format: "ODI",
      overs: 50,
    });
    expect(tournamentRules({ match_format: "T10", overs_per_innings: 10 })).toEqual({
      format: "T10",
      overs: 10,
    });
    expect(tournamentRules({ match_format: "Custom", custom_overs: 12 })).toEqual({
      format: "Custom",
      overs: 12,
    });
    // A Test: no overs, its days (five when it sets none).
    expect(tournamentRules({ match_format: "Test", match_days: 2 })).toEqual({
      format: "Test",
      days: 2,
    });
    expect(tournamentRules({ match_format: "Test" })).toEqual({
      format: "Test",
      days: 5,
    });
    expect(tournamentRules({ match_format: "Custom", overs_per_innings: 90 })).toEqual(
      {},
    );
  });
});

describe("tournamentFormatLabel", () => {
  it("words a tournament's format as matches do", async () => {
    const { tournamentFormatLabel } = await import("./match-setup");
    expect(tournamentFormatLabel({ match_format: "Custom", overs_per_innings: 8 })).toBe("8 overs");
    expect(tournamentFormatLabel({ match_format: "T20", overs_per_innings: 20 })).toBe("T20 · 20 overs");
    // Older tournaments keep their overs in custom_overs.
    expect(tournamentFormatLabel({ match_format: "Custom", custom_overs: 12 })).toBe("12 overs");
    expect(tournamentFormatLabel({ match_format: "Custom" })).toBeNull();
  });
});

describe("your team in a first match", () => {
  const lions = { id: "a", name: "Lions", created_by: "u1" };
  const playedIn = { id: "b", name: "Tigers", created_by: "u2" };
  const of = (
    teams: SetupTeam[],
    more: Partial<Parameters<typeof onlyTeamOf>[0]> = {},
  ) =>
    onlyTeamOf({
      teams,
      userId: "u1",
      clubAdminIds: new Set(),
      clubId: "",
      isTournamentOrganizer: false,
      ...more,
    });

  it("is the one team somebody runs, whoever else they play for", () => {
    expect(of([playedIn, lions])).toBe("a");
    expect(of([{ ...playedIn, vice_captain_id: "u1" }])).toBe("b");
    expect(of([{ ...playedIn, club_id: "c1" }], { clubAdminIds: new Set(["c1"]) })).toBe("b");
  });

  it("is left to them where they run none, or several", () => {
    expect(of([])).toBe("");
    expect(of([playedIn])).toBe("");
    expect(of([lions, { ...playedIn, captain_id: "u1" }])).toBe("");
  });

  it("is left to them for a club it is not in, and for a tournament they organise", () => {
    expect(of([lions], { clubId: "c1" })).toBe("");
    expect(of([{ ...lions, club_id: "c1" }], { clubId: "c1" })).toBe("a");
    expect(of([lions], { isTournamentOrganizer: true })).toBe("");
  });
});

describe("a club's match, as createMatch takes it", () => {
  const inClub = { id: "a", name: "Lions", club_id: "c1" };
  const mine = { id: "b", name: "Tigers", club_id: "c2", captain_id: "u1" };
  const playedIn = { id: "c", name: "Hawks", club_id: "c2" };

  it("is hosted by a team of the club, or by whoever runs it", () => {
    expect(mayPlayForClub("c1", inClub, new Set())).toBe(true);
    expect(mayPlayForClub("c1", mine, new Set(["c2"]))).toBe(false);
    expect(mayPlayForClub("c1", mine, new Set(["c1"]))).toBe(true);
    expect(mayPlayForClub("c1", undefined, new Set())).toBe(false);
  });

  it("is against a team of the club, or one the user leads", () => {
    expect(mayMeetInClub("c1", inClub, "u1")).toBe(true);
    expect(mayMeetInClub("c1", mine, "u1")).toBe(true);
    expect(mayMeetInClub("c1", playedIn, "u1")).toBe(false);
  });
});

/** Eight overs between two teams, as the next match reads it. */
const before = (more: Partial<MatchBefore> = {}): MatchBefore => ({
  id: "m1",
  match_format: "Custom",
  overs_per_innings: 8,
  innings_per_side: null,
  days: null,
  wickets_per_innings: 7,
  balls_per_over: 6,
  max_balls_per_over: null,
  wide_counts_as_ball_faced: false,
  wide_runs_to_batsman: false,
  noball_extras_to_batsman: false,
  last_man_stands: false,
  golden_ball: false,
  team1_id: "a",
  team2_id: "b",
  team1_snapshot: { id: "a", name: "Lions", short_name: null, logo_url: null },
  team2_snapshot: { id: "b", name: "Tigers", short_name: null, logo_url: null },
  venue: null,
  club_id: null,
  club_side: null,
  ...more,
});

describe("the setup after a match there is", () => {
  const last = { ...DEFAULT_SETUP, lastTeam1Id: "z", recentTeamIds: ["z"], days: 3 };

  it("is the last one of this device without such a match", () => {
    expect(setupAfter(null, last)).toEqual(last);
    expect(setupAfter(undefined, last)).toEqual(last);
  });

  it("has that match's rules and its first team", () => {
    expect(
      setupAfter(before({ balls_per_over: 5, wide_runs_to_batsman: true }), last),
    ).toMatchObject({
      matchFormat: "Custom",
      inningsPerSide: 1,
      oversPerInnings: 8,
      wicketsPerInnings: 7,
      ballsPerOver: 5,
      wideRunsToBatsman: true,
      wideCountsAsBallFaced: false,
      lastTeam1Id: "a",
      recentTeamIds: ["z"],
    });
    // Named by its overs, whatever it was called.
    expect(setupAfter(before({ match_format: "T20", overs_per_innings: 10 }), last).matchFormat).toBe("T10");
  });

  it("has those too that were set in the match's settings", () => {
    expect(
      setupAfter(
        before({ last_man_stands: true, golden_ball: true, max_balls_per_over: 8, free_hit: false, noball_counts_as_ball_faced: false }),
        last,
      ),
    ).toMatchObject({ lastManStands: true, goldenBall: true, maxBallsPerOver: 8, freeHit: false, noBallCountsAsBallFaced: false });
    // An older match has no word on these two: they are on.
    expect(setupAfter(before(), last)).toMatchObject({ lastManStands: false, maxBallsPerOver: null, freeHit: true, noBallCountsAsBallFaced: true });
  });

  it("is a Test over its days, or two innings each", () => {
    const test = setupAfter(before({ match_format: "Test", overs_per_innings: null, innings_per_side: 2, days: 2 }), last);
    // The overs of last time stay for the match after it.
    expect(test).toMatchObject({ matchFormat: "Test", days: 2, oversPerInnings: 20, inningsPerSide: 1 });
    expect(
      setupAfter(before({ overs_per_innings: 80, innings_per_side: 2, days: 1 }), last),
    ).toMatchObject({ matchFormat: "Custom", inningsPerSide: 2, oversPerInnings: 80, days: 1 });
  });

  it("keeps what that match leaves open, or has as no form takes it", () => {
    expect(
      setupAfter(before({ overs_per_innings: null, wickets_per_innings: null, balls_per_over: 0 }), last),
    ).toMatchObject({ matchFormat: "T20", oversPerInnings: 20, wicketsPerInnings: 10, ballsPerOver: 6, days: 3 });
    expect(setupAfter(before({ overs_per_innings: 90 }), last).oversPerInnings).toBe(20);
  });
});

describe("the sides after a match there is", () => {
  const none = new Set<string>();

  it("are the same two", () => {
    expect(sidesAfter(before(), both, both)).toEqual({ team1Id: "a", team2Id: "b", clubSide: "both" });
    expect(sidesAfter(before({ club_side: "team1" }), both, both).clubSide).toBe("team1");
  });

  it("change places when only the second may be your team, and the club's side with them", () => {
    const mine = new Set(["b"]);
    expect(sidesAfter(before({ club_side: "team1" }), mine, both)).toEqual({ team1Id: "b", team2Id: "a", clubSide: "team2" });
    expect(sidesAfter(before(), mine, both).clubSide).toBe("both");
  });

  it("leave out a team that may not be chosen any more", () => {
    expect(sidesAfter(before(), new Set(["a"]), new Set(["a"]))).toMatchObject({ team1Id: "a", team2Id: "" });
    expect(sidesAfter(before(), new Set(["b"]), new Set(["b"]))).toMatchObject({ team1Id: "b", team2Id: "" });
    expect(sidesAfter(before(), none, new Set(["b"]))).toMatchObject({ team1Id: "", team2Id: "b" });
    expect(sidesAfter(before(), none, none)).toMatchObject({ team1Id: "", team2Id: "" });
  });
});

describe("what is said above a match that goes by another", () => {
  it("names the match, and a team that was left out", () => {
    expect(beforeWords(before(), ["a", "b"])).toBe("Filled in from Lions v Tigers.");
    expect(beforeWords(before(), ["a", ""])).toBe(
      "Filled in from Lions v Tigers. Tigers is not one of your teams, so it is left out.",
    );
    expect(beforeWords(before(), ["", undefined])).toBe(
      "Filled in from Lions v Tigers. They are not your teams, so they are left out.",
    );
    // Another opponent was chosen: that is said.
    expect(beforeWords(before(), ["a", "c"])).toBe("Filled in from Lions v Tigers.");
  });

  it("does without a name that an old match does not hold", () => {
    expect(beforeWords(before({ team2_snapshot: null }), ["a", ""])).toBe("Filled in from the match before.");
  });
});

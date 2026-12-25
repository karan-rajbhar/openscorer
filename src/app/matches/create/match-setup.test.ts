import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETUP,
  formatForOvers,
  loadSetup,
  matchesTeamQuery,
  mayMeetInClub,
  mayPlayForClub,
  onlyTeamOf,
  saveSetup,
  SETUP_STORAGE_KEY,
  setupBlocker,
  sortByRecent,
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
    const rules = { ...DEFAULT_SETUP, matchFormat: "T10" as const, oversPerInnings: 10 };
    saveSetup(rules, "a", "b");
    saveSetup(rules, "c", "a");
    const loaded = loadSetup();
    expect(loaded).toMatchObject({
      matchFormat: "T10",
      oversPerInnings: 10,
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

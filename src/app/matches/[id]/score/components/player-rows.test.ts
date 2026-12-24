import { describe, expect, it } from "vitest";
import type { BattingPerformance, BowlingPerformance } from "~/lib/match-types";
import {
  bowlerQuota,
  buildBatterRows,
  buildBowlerRows,
  buildFielderRows,
} from "./player-rows";

const p = (id: string, extra: Record<string, unknown> = {}) => ({
  user_id: id,
  user: { full_name: id.toUpperCase() },
  ...extra,
});

const bat = (
  id: string,
  extra: Partial<BattingPerformance> = {},
): BattingPerformance => ({
  id: `bp-${id}`,
  match_id: "m",
  innings_id: "i",
  user_id: id,
  runs_scored: 0,
  balls_faced: 0,
  fours: 0,
  sixes: 0,
  is_out: false,
  ...extra,
});

const bowl = (
  id: string,
  extra: Partial<BowlingPerformance> = {},
): BowlingPerformance => ({
  id: `bw-${id}`,
  match_id: "m",
  innings_id: "i",
  user_id: id,
  overs_bowled: 0,
  balls_bowled: 0,
  runs_conceded: 0,
  wickets_taken: 0,
  maidens: 0,
  wides: 0,
  no_balls: 0,
  ...extra,
});

describe("buildBatterRows", () => {
  it("orders yet-to-bat by batting order, then retired hurt, the crease, and the dismissed", () => {
    const { rows } = buildBatterRows({
      players: [
        p("a"),
        p("b", { batting_order: 5 }),
        p("c", { batting_order: 3, role_in_team: "wicket_keeper" }),
        p("d"),
        p("e"),
        p("f"),
        p("opp"),
      ],
      performances: [
        bat("d", {
          runs_scored: 30,
          balls_faced: 20,
          is_out: true,
          batting_position: 1,
        }),
        bat("e", {
          runs_scored: 8,
          balls_faced: 5,
          dismissal_type: "retired_hurt",
        }),
        bat("f", { runs_scored: 4, balls_faced: 2 }),
        bat("a", {
          is_out: true,
          dismissal_type: "retired_out",
          batting_position: 2,
        }),
      ],
      excludeIds: new Set(["opp"]),
      strikerId: "f",
      nonStrikerId: null,
    });
    expect(rows.map((r) => r.id)).toEqual(["c", "b", "e", "f", "d", "a"]);
    // In batting order; nobody is marked or picked for the scorer.
    expect(rows[0]).toMatchObject({ role: "(wk)" });
    expect(rows[0]?.tag).toBeUndefined();
    expect(rows.find((r) => r.id === "e")).toMatchObject({
      note: "Retired hurt",
      detail: "8 (5)",
    });
    expect(rows.find((r) => r.id === "f")?.tag).toBe("Striker");
    expect(rows.find((r) => r.id === "d")?.disabledReason).toBe("Out");
    expect(rows.find((r) => r.id === "a")?.disabledReason).toBe("Retired out");
  });

  it("dedupes players and leaves out the current bowler", () => {
    const { rows } = buildBatterRows({
      players: [p("a"), p("a"), p("bowler")],
      bowlerId: "bowler",
    });
    expect(rows.map((r) => r.id)).toEqual(["a"]);
  });
});

describe("buildBowlerRows", () => {
  it("lists the attack, then fresh bowlers, then quota used, then last over's bowler, A to Z inside each", () => {
    const { rows, onlyEligibleId } = buildBowlerRows({
      players: [
        p("fresh"),
        p("one"),
        p("three"),
        p("last"),
        p("capped"),
        p("bat"),
      ],
      performances: [
        bowl("one", { overs_bowled: 1, runs_conceded: 6 }),
        bowl("three", {
          overs_bowled: 3,
          maidens: 1,
          runs_conceded: 12,
          wickets_taken: 2,
        }),
        bowl("last", { overs_bowled: 2 }),
        bowl("capped", { overs_bowled: 4 }),
      ],
      batterIds: ["bat"],
      lastOverBowlerIds: ["last"],
      oversPerInnings: 20,
    });
    // The attack A to Z, not by overs: a bowler keeps their place.
    expect(rows.map((r) => r.id)).toEqual([
      "one",
      "three",
      "fresh",
      "capped",
      "last",
    ]);
    expect(rows[1]?.detail).toBe("3-1-12-2 · 1 left");
    expect(rows.find((r) => r.id === "capped")?.note).toBe("Quota used");
    expect(rows.find((r) => r.id === "last")?.disabledReason).toBe(
      "Bowled last over",
    );
    expect(onlyEligibleId).toBeNull();
  });

  it("reports the only eligible bowler", () => {
    const { onlyEligibleId } = buildBowlerRows({
      players: [p("x"), p("y")],
      lastOverBowlerIds: ["x"],
    });
    expect(onlyEligibleId).toBe("y");
  });

  it("marks both who shared the last over", () => {
    const { rows } = buildBowlerRows({
      players: [p("hurt"), p("other"), p("then")],
      lastOverBowlerIds: ["then", "hurt"],
    });
    expect(rows.map((r) => [r.id, r.disabledReason])).toEqual([
      ["other", undefined],
      ["hurt", "Bowled last over"],
      ["then", "Bowled last over"],
    ]);
  });

  it("has no quota for short games", () => {
    expect(bowlerQuota(4)).toBeNull();
    expect(bowlerQuota(10)).toBe(2);
    expect(bowlerQuota(50)).toBe(10);
  });
});

describe("buildFielderRows", () => {
  it("lists fielders A to Z, the keeper marked but not moved up, and tags the bowler", () => {
    const rows = buildFielderRows({
      players: [p("bw"), p("k", { role_in_team: "wicket_keeper" }), p("a")],
      bowlerId: "bw",
    });
    expect(rows.map((r) => r.id)).toEqual(["a", "bw", "k"]);
    expect(rows[2]?.role).toBe("(wk)");
    expect(rows[1]?.tag).toBe("Bowler");
  });
});

describe("names A to Z within each group, whatever the squad's stored order", () => {
  // The squad as stored (document ids' order): names shuffled.
  const named = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
    user_id: id,
    user: { full_name: name },
    ...extra,
  });
  const squad = [
    named("5", "Kumar", { role_in_team: "wicket_keeper" }),
    named("1", "Tatya"),
    named("4", "Dnyaneshwar"),
    named("2", "akashy"),
    named("3", "Mahesh"),
    named("6", "Bade Sir"),
  ];

  it("batters: yet to bat A to Z; the crease and the out keep their cricket order", () => {
    const { rows } = buildBatterRows({
      players: squad,
      performances: [
        bat("6", { is_out: true, batting_position: 2 }),
        bat("1", { is_out: true, batting_position: 1 }),
        bat("3"),
        bat("4", { dismissal_type: "retired_hurt" }),
      ],
      strikerId: "3",
      nonStrikerId: null,
    });
    expect(rows.map((r) => r.name)).toEqual([
      "akashy",
      "Kumar",
      "Dnyaneshwar", // retired hurt
      "Mahesh", // at the crease
      "Tatya", // out first
      "Bade Sir", // out second
    ]);
  });

  it("bowlers: the attack A to Z, then the rest A to Z", () => {
    const { rows } = buildBowlerRows({
      players: squad,
      performances: [
        bowl("3", { overs_bowled: 1 }),
        bowl("1", { overs_bowled: 3 }), // more overs: still after Mahesh
        bowl("6", { overs_bowled: 2 }),
      ],
      lastOverBowlerIds: ["6"],
      oversPerInnings: 20,
    });
    expect(rows.map((r) => r.name)).toEqual([
      "Mahesh",
      "Tatya",
      "akashy",
      "Dnyaneshwar",
      "Kumar",
      "Bade Sir", // bowled the last over: disabled, last
    ]);
  });

  it("fielders: A to Z, the marked keeper in place", () => {
    const rows = buildFielderRows({ players: squad });
    expect(rows.map((r) => r.name)).toEqual([
      "akashy",
      "Bade Sir",
      "Dnyaneshwar",
      "Kumar",
      "Mahesh",
      "Tatya",
    ]);
  });
});

describe("players in both squads (S1)", () => {
  const squad = [
    { user_id: "a", user: { full_name: "Asha" } },
    { user_id: "b", user: { full_name: "Bela" } },
    { user_id: "c", user: { full_name: "Chen" } },
  ];
  const side = {
    unavailable: (id: string) => (id === "c" ? "Played for Lions" : null),
    alsoIn: new Map([
      ["b", "Lions"],
      ["c", "Lions"],
    ]),
  };

  it("offers a bowler in both squads, notes it, and keeps the one who played for the other side visible but disabled", () => {
    const { rows } = buildBowlerRows({ players: squad, side });
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(rows[1]!.note).toBe("Also in Lions' squad");
    expect(rows[1]!.disabledReason).toBeUndefined();
    expect(rows[2]!.disabledReason).toBe("Played for Lions");
  });

  it("does the same for batters and fielders", () => {
    const { rows } = buildBatterRows({ players: squad, side });
    expect(rows.at(-1)).toMatchObject({ id: "c", disabledReason: "Played for Lions" });
    const fielders = buildFielderRows({ players: squad, side });
    expect(fielders.map((r) => [r.id, r.disabledReason ?? null])).toEqual([
      ["a", null],
      ["b", null],
      ["c", "Played for Lions"],
    ]);
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "./firebase/datasource";
import { recalculateTournamentStandings } from "./firebase/rpc/standings";
import { hasMissedResult, resultsOf } from "./table-check";

const match = (id: string, fields: Record<string, unknown>) => ({
  id,
  tournament_id: "T",
  team1_id: "A",
  team2_id: "B",
  innings_summary: [],
  ...fields,
});

const MATCHES = [
  match("m1", { status: "completed", result_type: "win", winning_team_id: "A" }),
  match("m2", { status: "completed", result_type: "tie" }),
  match("m3", { status: "completed", result_type: "draw" }),
  match("m4", { status: "abandoned", result_type: "no_result" }),
  match("m5", { status: "abandoned", result_type: "win", winning_team_id: "B" }),
  match("m6", { status: "live" }),
];
const REGISTRATIONS = [
  { id: "r1", tournament_id: "T", team_id: "A", status: "confirmed" },
  { id: "r2", tournament_id: "T", team_id: "B", status: "confirmed" },
  { id: "r3", tournament_id: "T", team_id: "C", status: "confirmed" },
  { id: "r4", tournament_id: "T", team_id: "D", status: "pending" },
];

const store = (matches: { id: string }[], rows: { id: string }[] = []) =>
  new MemoryDataSource({
    matches: matches as never,
    tournament_registrations: REGISTRATIONS as never,
    tournament_standings: rows as never,
  });

const missed = (ds: MemoryDataSource, matches: object[]) =>
  hasMissedResult(
    ds.all("tournament_standings") as { team_id?: string }[],
    matches,
  );

/** `matches`, each ending a minute after the one before, from `start`. */
const ending = (start: number, matches: typeof MATCHES) =>
  matches.map((m, i) => ({
    ...m,
    actual_end_time: new Date(start + i * 60_000).toISOString(),
  }));

describe("the points", () => {
  it("are 2 for a win, 1 for a tie, a draw or no result, none for a loss", () => {
    const both = { played: 5, wins: 1, losses: 1, ties: 1, draws: 1 };
    // The match still being played counts for nobody.
    expect(resultsOf("A", MATCHES)).toEqual({ ...both, noResults: 1, points: 5 });
    expect(resultsOf("B", MATCHES)).toEqual({ ...both, noResults: 1, points: 5 });
    expect(resultsOf("A", [MATCHES[0]!]).points).toBe(2);
    expect(resultsOf("B", [MATCHES[0]!]).points).toBe(0);
    expect(resultsOf("C", MATCHES)).toMatchObject({ played: 0, points: 0 });
  });

  it("keep what the organisers added or took off", async () => {
    const adjusted = (team_id: string, points_adjustment: number) => ({
      id: `row-${team_id}`,
      tournament_id: "T",
      team_id,
      points_adjustment,
      adjustment_reason: "Slow over rate",
    });
    const ds = store(MATCHES, [adjusted("A", -1), adjusted("B", 0.5)]);
    await recalculateTournamentStandings(ds, "T");
    const points = Object.fromEntries(
      ds.all("tournament_standings").map((r) => [r.team_id, r.points]),
    );
    expect(points).toEqual({ A: 4, B: 5.5, C: 0 });
  });
});

describe("hasMissedResult", () => {
  const now = Date.now();
  const finished = ending(now + 60_000, MATCHES.slice(0, 5));

  it("tells each result the table missed, and is quiet once it has it", async () => {
    for (let n = 1; n <= finished.length; n += 1) {
      const ds = store(finished.slice(0, n - 1));
      await recalculateTournamentStandings(ds, "T");
      expect(missed(ds, finished.slice(0, n - 1))).toBe(false);
      expect(missed(ds, finished.slice(0, n))).toBe(true);
    }
    const ds = store([...finished, MATCHES[5]!]);
    await recalculateTournamentStandings(ds, "T");
    expect(missed(ds, [...finished, MATCHES[5]!])).toBe(false);
  });

  it("leaves alone a table that differs for any other reason", () => {
    const old = ending(now - 86_400_000, MATCHES.slice(0, 5));
    const row = (team_id: string, matches_played: number) => ({
      id: team_id,
      team_id,
      matches_played,
      updated_at: new Date(now).toISOString(),
    });
    // Holds matches never scored here, and fewer than were.
    expect(missed(store([], [row("A", 9), row("B", 9)]), old)).toBe(false);
    expect(missed(store([], [row("A", 1), row("B", 1)]), old)).toBe(false);
    // A team not in it, though the table changed after its matches.
    expect(missed(store([], [row("A", 5)]), old)).toBe(false);
    // Results with no time, from before the app kept one.
    expect(missed(store([], [row("A", 0)]), MATCHES)).toBe(false);
    // More in the table than here, and a match that ended just now.
    expect(missed(store([], [row("A", 9), row("B", 9)]), finished)).toBe(false);
  });

  it("tells the first result of a tournament with no table yet", () => {
    expect(missed(store([]), finished.slice(0, 1))).toBe(true);
    expect(missed(store([]), [MATCHES[5]!])).toBe(false);
  });
});

describe("the table worked out twice at once", () => {
  it("has one row a team", async () => {
    const ds = store(MATCHES);
    await Promise.all([
      recalculateTournamentStandings(ds, "T"),
      recalculateTournamentStandings(ds, "T"),
    ]);
    const teams = ds.all("tournament_standings").map((r) => r.team_id);
    expect([...teams].sort()).toEqual(["A", "B", "C"]);
  });
});

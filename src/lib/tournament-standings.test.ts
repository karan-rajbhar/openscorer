import { describe, it, expect } from "vitest";
import { evaluateQualification, inTableOrder } from "./tournament-standings";
import { generateRoundRobinFixtures } from "./tournament-scheduler";

describe("tournament-standings", () => {
  it("puts a table in the order of points, net run rate, wins, the same whichever way its rows come", () => {
    const row = (team_id: string, points: number, net_run_rate: number | null, wins = 0) => ({ team_id, points, net_run_rate, wins });
    const rows = [
      row("washed-out", 2, null),
      row("given", 2, null, 1),
      row("behind", 2, -1, 1),
      row("ahead", 2, 0.5),
      row("top", 4, 0),
      row("also-washed-out", 2, 0),
    ];
    const order = ["top", "ahead", "given", "also-washed-out", "washed-out", "behind"];
    expect(inTableOrder(rows).map((r) => r.team_id)).toEqual(order);
    expect(inTableOrder([...rows].reverse()).map((r) => r.team_id)).toEqual(order);
  });

  describe("evaluateQualification", () => {
    it("correctly identifies qualified and eliminated teams", () => {
      const teams = [
        { teamId: "team-1", points: 8, remainingMatches: 0 },
        { teamId: "team-2", points: 6, remainingMatches: 1 },
        { teamId: "team-3", points: 4, remainingMatches: 1 },
        { teamId: "team-4", points: 0, remainingMatches: 1 }, // Max 2 pts, cannot reach cutoff 6
      ];

      const status = evaluateQualification(teams, 2);
      expect(status.get("team-1")).toBe("qualified");
      expect(status.get("team-4")).toBe("eliminated");
      expect(status.get("team-2")).toBe("in_contention");
      expect(status.get("team-3")).toBe("in_contention");
    });
  });

  describe("generateRoundRobinFixtures", () => {
    it("generates correct number of fixtures for 4 teams (N*(N-1)/2 = 6)", () => {
      const fixtures = generateRoundRobinFixtures(["A", "B", "C", "D"]);
      expect(fixtures.length).toBe(6);

      // Verify each pair meets exactly once
      const pairs = new Set<string>();
      fixtures.forEach((f) => {
        const key = [f.homeTeamId, f.awayTeamId].sort().join("-");
        pairs.add(key);
      });
      expect(pairs.size).toBe(6);
    });

    it("handles odd number of teams with byes", () => {
      // 5 teams -> 5*(4)/2 = 10 fixtures
      const fixtures = generateRoundRobinFixtures(["A", "B", "C", "D", "E"]);
      expect(fixtures.length).toBe(10);
    });
  });
});

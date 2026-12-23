import { describe, expect, it } from "vitest";
import type { TeamPlayer } from "~/lib/match-types";
import { roleTakes, squadCount, squadRows } from "../../../mobile/src/scoring/squad";

const player = (id: string, role?: string): TeamPlayer => ({ id, team_id: "t1", user_id: id, role_in_team: role, user: { id, full_name: id[0]!.toUpperCase() + id.slice(1) } as TeamPlayer["user"] });
const squad = [player("ravi", "wicket_keeper"), player("asha", "captain"), player("noor"), player("mina")];

describe("a squad while it plays", () => {
  const rows = (batting: boolean) => squadRows({ players: squad, batting, active: new Set(["asha"]), used: new Set(["asha", "ravi"]), out: new Set(["ravi"]) });

  it("names who bats, who is out and who has played, A to Z", () => {
    expect(rows(true).map((r) => [r.name, r.role, r.tag])).toEqual([["Asha", "(c)", "Batting"], ["Mina", null, null], ["Noor", null, null], ["Ravi", "(wk)", "Out"]]);
    // Out is said of the side that bats now: this one was out in its own innings.
    expect(rows(false).map((r) => r.tag)).toEqual(["Bowling", null, null, "Has played"]);
  });

  it("lets go only of those who have not played for this side", () => {
    expect(rows(true).filter((r) => r.removable).map((r) => r.id)).toEqual(["mina", "noor"]);
    const [other] = squadRows({ players: [player("sam")], batting: true, active: new Set(), used: undefined, out: new Set(), rules: { unavailable: () => "Played for Kings" } });
    expect(other).toMatchObject({ removable: true, note: "Played for Kings" });
  });

  it("counts them", () => {
    expect([0, 1, 9, 11, 13].map(squadCount)).toEqual(["Nobody yet", "1 player, 10 short of eleven", "9 players, 2 short of eleven", "11 players", "13 players"]);
  });
});

describe("what a role takes away", () => {
  it("says who has it now, and what the player no longer is", () => {
    expect(roleTakes("captain", "noor", squad)).toBe("Instead of Asha");
    expect(roleTakes("captain", "ravi", squad)).toBe("Instead of Asha, no longer wicket-keeper");
    expect(roleTakes("wicket_keeper", "noor", squad)).toBe("As well as Ravi");
    expect(roleTakes("vice_captain", "asha", squad)).toBe("No longer captain then");
    expect(roleTakes("vice_captain", "noor", squad)).toBeNull();
    expect(roleTakes("captain", "asha", squad)).toBeNull();
  });
});

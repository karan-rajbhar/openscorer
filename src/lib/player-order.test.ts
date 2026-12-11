import { describe, expect, it } from "vitest";
import {
  byName,
  compareNames,
  compareSquadRows,
  inSquadOrder,
} from "./player-order";

const row = (
  user_id: string,
  full_name: string | null,
  batting_order: number | null = null,
) => ({ user_id, batting_order, user: { full_name } });

describe("player order", () => {
  it("puts names A to Z the way people read them", () => {
    const names = ["sandeep sir", "Akashy", "Ábhi", "Player 10", "Player 2", "kumar"];
    expect([...names].sort(compareNames)).toEqual([
      "Ábhi",
      "Akashy",
      "kumar",
      "Player 2",
      "Player 10",
      "sandeep sir",
    ]);
    // A missing name goes last, never first.
    expect(compareNames(null, "Zed")).toBeGreaterThan(0);
    expect(compareNames("Zed", "")).toBeLessThan(0);
  });

  it("orders a squad by a set batting order, then by name, then by id", () => {
    // The stored order was the document ids' order: shuffled names.
    const squad = [
      row("z9", "Akashy"),
      row("a1", "Tatya"),
      row("m5", "Kumar", 1),
      row("c3", "Akashy"),
      row("b2", null),
    ];
    expect(inSquadOrder(squad).map((r) => `${r.user.full_name}:${r.user_id}`)).toEqual([
      "Kumar:m5",
      "Akashy:c3",
      "Akashy:z9",
      "Tatya:a1",
      "null:b2",
    ]);
    // A copy: the squad as given is left alone.
    expect(squad[0]!.user_id).toBe("z9");
    expect(compareSquadRows(squad[1]!, squad[1]!)).toBe(0);
  });

  it("keeps equal names in the order given", () => {
    const rows = [
      { id: "2", name: "Mahesh" },
      { id: "1", name: "Abhi" },
      { id: "3", name: "mahesh" },
    ];
    expect(byName(rows, (r) => r.name).map((r) => r.id)).toEqual(["1", "2", "3"]);
  });
});

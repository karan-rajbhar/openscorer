import { beforeEach, describe, expect, it } from "vitest";
import {
  clearMyPlayers,
  keepMyPlayers,
  keptMyPlayers,
  matchMyPlayers,
  myPlayerHint,
  myPlayersOf,
} from "./my-players";

const entry = (id: string, name: string, username: string | null = null) => ({
  user_id: id,
  user: { full_name: name, username },
});
const team = (
  name: string,
  day: number,
  roster: ReturnType<typeof entry>[],
) => ({
  name,
  created_at: `2026-12-${String(day).padStart(2, "0")}T02:00:00.000Z`,
  roster,
});

const TEAMS = [
  team("Vinayak 11", 5, [
    entry("u1", "Rahul Patil", "rahul"),
    entry("u2", "Sagar More"),
  ]),
  team("Dhananjay 11", 5, [
    entry("u3", "Amit Kale"),
    entry("u4", "Nilesh Jadhav"),
  ]),
  team("Vinayak 11", 12, [
    entry("u1", "Rahul Patil", "rahul"),
    entry("u3", "Amit Kale"),
  ]),
  team("Dhananjay 11", 12, [
    entry("u2", "Sagar More"),
    entry("u5", "Guest Player"),
  ]),
  team("Sunday A", 13, [entry("u1", "Rahul Patil", "rahul")]),
];

describe("the people a scorer's teams are made of", () => {
  it("lists each once, the regulars first, then the latest teams' players", () => {
    const players = myPlayersOf(TEAMS);
    expect(players.map((p) => `${p.name} ${p.teams}`)).toEqual([
      "Rahul Patil 3",
      "Amit Kale 2",
      "Sagar More 2",
      "Guest Player 1",
      "Nilesh Jadhav 1",
    ]);
    expect(players[0]).toEqual({
      id: "u1",
      name: "Rahul Patil",
      username: "rahul",
      teams: 3,
      latest: ["Sunday A", "Vinayak 11"],
    });
  });

  it("leaves out whoever is asked for (the scorer themselves), and rosters without a name", () => {
    const players = myPlayersOf(
      [
        team("A", 1, [
          entry("me", "Karan"),
          entry("u9", "  "),
          entry("u1", "Rahul Patil"),
        ]),
      ],
      { skip: ["me"] },
    );
    expect(players.map((p) => p.id)).toEqual(["u1"]);
  });

  it("says where a player is known from", () => {
    const [regular, , , guest] = myPlayersOf(TEAMS);
    expect(myPlayerHint(regular!)).toBe("In 3 of your teams");
    expect(myPlayerHint(guest!)).toBe("Plays for Dhananjay 11");
  });

  it("finds them as a name or a username is typed, with no request", () => {
    const players = myPlayersOf(TEAMS);
    expect(matchMyPlayers(players, "sag").map((p) => p.name)).toEqual([
      "Sagar More",
    ]);
    expect(matchMyPlayers(players, "@rah").map((p) => p.name)).toEqual([
      "Rahul Patil",
    ]);
    expect(matchMyPlayers(players, "patil rahul").map((p) => p.name)).toEqual([
      "Rahul Patil",
    ]);
    expect(matchMyPlayers(players, "zz")).toEqual([]);
    expect(matchMyPlayers(players, "")).toHaveLength(5);
  });
});

describe("kept on the device", () => {
  const NOW = 1_800_000_000_000;
  beforeEach(() => localStorage.clear());

  it("is there for the same user, with when it was read", () => {
    const players = myPlayersOf(TEAMS);
    keepMyPlayers("karan", players, NOW);
    expect(keptMyPlayers("karan")).toEqual({ players, at: NOW });
  });

  it("is nobody else's, and goes on sign-out", () => {
    keepMyPlayers("karan", myPlayersOf(TEAMS), NOW);
    expect(keptMyPlayers("someone-else")).toBeNull();
    clearMyPlayers();
    expect(keptMyPlayers("karan")).toBeNull();
  });

  it("starts afresh from a record it cannot read", () => {
    localStorage.setItem("cric-my-players", "{not json");
    expect(keptMyPlayers("karan")).toBeNull();
    localStorage.setItem("cric-my-players", JSON.stringify({ uid: "karan" }));
    expect(keptMyPlayers("karan")).toBeNull();
  });
});

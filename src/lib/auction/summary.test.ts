// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultRules } from "./rules";
import {
  affordText,
  outbidBy,
  setupSteps,
  playerFigures,
  ruleLines,
  shortSquads,
  squadMix,
  statsLine,
  summarise,
} from "./summary";
import type {
  AuctionRules,
  AuctionTeam,
  LiveDoc,
  PoolPlayer,
  PoolStats,
  Sale,
} from "./types";

const rules: AuctionRules = {
  ...defaultRules(),
  purse: 10_000,
  base_price: 200,
  min_squad: 3,
  max_squad: 5,
};

function team(id: string, name: string): AuctionTeam {
  return {
    id,
    name,
    short_name: null,
    logo_url: null,
    primary_color: null,
    owners: [],
  };
}

function player(id: string, name: string): PoolPlayer {
  return {
    id,
    name,
    username: null,
    avatar_url: null,
    role: null,
    batting_hand: null,
    bowling_style: null,
    category_id: null,
    base_price: null,
    stats: null,
  };
}

function sale(
  player_id: string,
  name: string,
  team_id: string,
  price: number,
): Sale {
  return {
    player_id,
    name,
    team_id,
    price,
    lot: 1,
    kind: "bid",
    category_id: null,
    at: "2026-12-16T10:00:00.000Z",
  };
}

const auction = { rules, teams: [team("a", "Lions"), team("b", "Tigers")] };
const pool = {
  players: [
    player("p1", "Zoya"),
    player("p2", "Asha"),
    player("p3", "Meera"),
    player("p4", "Bala"),
    player("p5", "Dev"),
  ],
};

describe("summarise", () => {
  it("lists each squad dearest first, with what the team has left", () => {
    const s = summarise(
      auction,
      pool,
      {
        sales: [
          sale("p1", "Zoya", "a", 400),
          sale("p2", "Asha", "a", 900),
          sale("p3", "Meera", "b", 400),
        ],
        unsold: [],
        adjustments: { a: 100, b: -100 },
      },
      null,
    );
    expect(s.teams[0]!.players.map((p) => [p.name, p.price])).toEqual([
      ["Asha", 900],
      ["Zoya", 400],
    ]);
    expect(s.teams[0]!.standing).toMatchObject({
      spent: 1_400,
      left: 8_600,
      count: 2,
      needed: 1,
      max_bid: 8_600,
    });
    expect(s.teams[1]!.standing).toMatchObject({ spent: 300, count: 1 });
    expect(s.sold).toBe(3);
    expect(s.total_spent).toBe(1_700);
    expect(s.top_buys.map((b) => [b.name, b.team.name])).toEqual([
      ["Asha", "Lions"],
      ["Meera", "Tigers"],
      ["Zoya", "Lions"],
    ]);
  });

  it("splits the rest into waiting, unsold and the player on the block", () => {
    const live = { lot: { player_id: "p5", name: "Dev" } } as LiveDoc;
    const s = summarise(
      auction,
      pool,
      {
        sales: [sale("p1", "Zoya", "a", 400)],
        unsold: [
          { player_id: "p3", name: "Meera", lot: 2, rounds: 1, at: "" },
          // Brought back and on the block again.
          { player_id: "p5", name: "Dev", lot: 3, rounds: 1, at: "" },
        ],
        adjustments: {},
      },
      live,
    );
    expect(s.waiting.map((p) => p.name)).toEqual(["Asha", "Bala"]);
    expect(s.unsold.map((u) => u.player.name)).toEqual(["Meera"]);
    expect(s.on_block?.name).toBe("Dev");
  });

  it("still names a player who has left the pool", () => {
    const s = summarise(
      auction,
      { players: [] },
      {
        sales: [sale("gone", "Old Hand", "b", 250)],
        unsold: [{ player_id: "x", name: "Passed", lot: 1, rounds: 2, at: "" }],
        adjustments: {},
      },
      null,
    );
    expect(s.teams[1]!.players[0]).toMatchObject({
      name: "Old Hand",
      player: null,
    });
    expect(s.unsold[0]!.player.name).toBe("Passed");
  });

  it("works before anything is stored", () => {
    const s = summarise(auction, null, null, null);
    expect(s.teams.map((t) => t.standing.left)).toEqual([10_000, 10_000]);
    expect(s.waiting).toEqual([]);
    expect(s.top_buys).toEqual([]);
  });

  it("leaves free placements out of the biggest buys", () => {
    const s = summarise(
      auction,
      pool,
      { sales: [sale("p1", "Zoya", "a", 0)], unsold: [], adjustments: {} },
      null,
    );
    expect(s.top_buys).toEqual([]);
  });
});

describe("statsLine", () => {
  it("says what a player has done on OpenScorer", () => {
    expect(statsLine({ stats: null })).toBe("No matches on OpenScorer yet");
    expect(
      statsLine({
        stats: {
          matches: 1,
          runs: 0,
          wickets: 1,
          strike_rate: null,
          economy: 6,
        },
      }),
    ).toBe("1 match · 1 wicket");
    expect(
      statsLine({
        stats: {
          matches: 12,
          runs: 340,
          wickets: 9,
          strike_rate: 131,
          economy: 7.4,
        },
      }),
    ).toBe("12 matches · 340 runs · 9 wickets");
    expect(
      statsLine({ stats: { matches: 1, runs: 1, wickets: 0, strike_rate: 50, economy: null } }),
    ).toBe("1 match · 1 run");
  });
});

describe("a player's figures", () => {
  const full: PoolStats = {
    matches: 12,
    runs: 340,
    wickets: 9,
    strike_rate: 131.25,
    economy: 7.4,
    innings: 11,
    not_outs: 2,
    highest: 72,
    highest_not_out: true,
    average: 37.78,
    fours: 30,
    sixes: 12,
    fifties: 2,
    hundreds: 0,
    bowling_innings: 8,
    overs: 24.3,
    best: "3/18",
    bowling_average: 19.1,
    five_fors: 0,
    catches: 5,
    stumpings: 0,
    run_outs: 1,
  };
  const labels = (figures: Array<[string, string]>) => figures.map(([l]) => l);

  it("leads with what a batter is picked for", () => {
    expect(playerFigures({ role: "batter", stats: full })!.key).toEqual([
      ["Matches", "12"],
      ["Runs", "340"],
      ["Average", "37.78"],
      ["Strike rate", "131.25"],
    ]);
  });

  it("leads with what a bowler is picked for", () => {
    expect(playerFigures({ role: "bowler", stats: full })!.key).toEqual([
      ["Matches", "12"],
      ["Wickets", "9"],
      ["Economy", "7.4"],
      ["Best", "3/18"],
    ]);
  });

  it("leads with runs and wickets for an all-rounder or a player of no role", () => {
    for (const role of ["all_rounder", null]) {
      expect(labels(playerFigures({ role, stats: full })!.key)).toEqual([
        "Matches",
        "Runs",
        "Wickets",
        "Strike rate",
      ]);
    }
  });

  it("gives the rest by discipline, each figure once", () => {
    const figures = playerFigures({ role: "batter", stats: full })!;
    expect(figures.groups.map((g) => g.title)).toEqual([
      "Batting",
      "Bowling",
      "Fielding",
    ]);
    const [batting, bowling, fielding] = figures.groups;
    // Runs, the average and the strike rate are already on top.
    expect(batting!.figures).toEqual([
      ["Innings", "11"],
      ["Not outs", "2"],
      ["Highest", "72*"],
      ["4s", "30"],
      ["6s", "12"],
      ["50s", "2"],
    ]);
    expect(labels(bowling!.figures)).toEqual([
      "Wickets",
      "Overs",
      "Best",
      "Average",
      "Economy",
    ]);
    expect(fielding!.figures).toEqual([
      ["Catches", "5"],
      ["Stumpings", "0"],
      ["Run outs", "1"],
    ]);
  });

  it("leaves out a discipline the player has not taken part in", () => {
    const batter = playerFigures({
      role: "batter",
      stats: {
        ...full,
        wickets: 0,
        economy: null,
        bowling_innings: 0,
        overs: 0,
        best: null,
        bowling_average: null,
        catches: 0,
        run_outs: 0,
      },
    })!;
    expect(batter.groups.map((g) => g.title)).toEqual(["Batting"]);
  });

  it("writes a figure that cannot be worked out as a dash", () => {
    const outEveryTime = playerFigures({
      role: "batter",
      stats: { ...full, average: null, strike_rate: null },
    })!;
    expect(outEveryTime.key).toContainEqual(["Average", "–"]);
    expect(outEveryTime.key).toContainEqual(["Strike rate", "–"]);
  });

  it("shows what a player put in the pool before has", () => {
    // Only the first five figures were kept then.
    const old = playerFigures({
      role: "batter",
      stats: {
        matches: 4,
        runs: 98,
        wickets: 1,
        strike_rate: 144.12,
        economy: 8,
      },
    })!;
    expect(old.key).toEqual([
      ["Matches", "4"],
      ["Runs", "98"],
      ["Strike rate", "144.12"],
      ["Wickets", "1"],
    ]);
    expect(old.groups.map((g) => g.title)).toEqual(["Bowling"]);
    expect(old.groups[0]!.figures).toEqual([["Economy", "8"]]);
  });

  it("has none for a player who has not played", () => {
    expect(playerFigures({ role: "batter", stats: null })).toBeNull();
    expect(
      playerFigures({
        role: "batter",
        stats: {
          matches: 0,
          runs: 0,
          wickets: 0,
          strike_rate: null,
          economy: null,
        },
      }),
    ).toBeNull();
  });
});

describe("a squad's make-up", () => {
  it("counts the roles, the most common first", () => {
    const of = (role: string | null) => ({
      player: { ...player("x", "X"), role },
    });
    expect(
      squadMix([
        of("bowler"),
        of("batter"),
        of("batter"),
        of("wicket_keeper"),
        of(null),
        { player: null },
      ]),
    ).toBe("2 batters · 1 bowler · 1 wicket-keeper · 2 others");
    expect(squadMix([of("all_rounder"), of("all_rounder")])).toBe(
      "2 all-rounders",
    );
    expect(squadMix([])).toBe("");
    // Nobody's role is known, as after a pasted list of names.
    expect(squadMix([of(null)])).toBe("1 player");
    expect(squadMix([of(null), { player: null }])).toBe("2 players");
  });
});

describe("shortSquads", () => {
  const squads = (...sizes: number[]) =>
    sizes.map((size, i) => ({
      team: team(`t${i}`, ["Lions", "Tigers", "Bears", "Wolves", "Hawks"][i]!),
      players: Array.from({ length: size }),
    }));

  it("names the teams that are not full enough to finish", () => {
    expect(shortSquads(squads(3, 4), rules)).toBeNull();
    expect(shortSquads(squads(3, 2), rules)).toBe(
      "Tigers has fewer than 3 players.",
    );
    expect(shortSquads(squads(0, 2, 3), rules)).toBe(
      "Lions and Tigers have fewer than 3 players.",
    );
    expect(shortSquads(squads(0, 2, 1, 5), rules)).toBe(
      "Lions, Tigers and Bears have fewer than 3 players.",
    );
    // More names than one reads.
    expect(shortSquads(squads(0, 2, 1, 1, 3), rules)).toBe(
      "4 teams have fewer than 3 players.",
    );
  });

  it("speaks of no player where one is enough", () => {
    expect(shortSquads(squads(0, 1), { ...rules, min_squad: 1 })).toBe(
      "Lions has no player yet.",
    );
    expect(shortSquads(squads(0, 0), { ...rules, min_squad: 1 })).toBe(
      "Lions and Tigers have no player yet.",
    );
  });
});

describe("ruleLines", () => {
  it("speaks of one other player where a squad needs two", () => {
    expect(ruleLines({ ...rules, min_squad: 2 })[2]).toBe(
      "A team may bid up to 9,800 pts for its first player: it keeps the lowest base price for the other one it still needs",
    );
  });

  it("says one size where every squad has it, as the setup does", () => {
    const twelve = { ...rules, purse: 20_000, min_squad: 12, max_squad: 12 };
    expect(ruleLines(twelve)[0]).toBe(
      "Each team has 20,000 pts for a squad of 12",
    );
    const { items } = setupSteps({ rules: twelve, teams: [] }, null);
    expect(items[0]!.detail).toBe("20,000 pts a team, squads of 12");
  });

  it("says the rules in the organiser's own figures", () => {
    expect(
      ruleLines({
        ...rules,
        increments: [
          { from: 0, step: 100 },
          { from: 1_000, step: 250 },
        ],
        categories: [
          { id: "m", name: "Marquee", base_price: 1_000, max_per_team: 2 },
          { id: "s", name: "Standard", base_price: 300, max_per_team: null },
        ],
        reoffer_percent: 50,
      }),
    ).toEqual([
      "Each team has 10,000 pts for a squad of 3 to 5",
      "Bidding starts at 200 pts. Each bid adds 100 pts below 1,000 pts, and 250 pts from 1,000 pts",
      "A team may bid up to 9,600 pts for its first player: it keeps the lowest base price for each of the 2 others it still needs",
      "Marquee: from 1,000 pts, at most 2 a team",
      "Standard: from 300 pts",
      "Unsold players can come back at 50 percent of their base price",
      "The auctioneer takes every bid",
    ]);
  });

  it("follows money, the clock and a no-return rule", () => {
    const lines = ruleLines({
      ...rules,
      unit: "money",
      currency: "₹",
      purse: 100_000,
      increments: [{ from: 0, step: 100 }],
      reoffer_unsold: false,
      owner_bidding: true,
      timer_seconds: 20,
    });
    expect(lines[0]).toBe("Each team has ₹1\u00a0L for a squad of 3 to 5");
    expect(lines[1]).toBe("Bidding starts at ₹200. Each bid adds ₹100");
    expect(lines).toContain("Unsold players do not come back");
    expect(lines).toContain(
      "Owners bid from their own phones, 20 seconds a bid",
    );
  });
});

describe("affordText", () => {
  it("says what the purse means for a team's first player", () => {
    expect(affordText(rules)).toBe(
      "Each team has 10,000 pts for 3 to 5 players. The most it can bid for its first player is 9,600 pts: it keeps 200 pts for each of the 2 others it still needs.",
    );
    expect(affordText({ ...rules, min_squad: 2, max_squad: 2 })).toBe(
      "Each team has 10,000 pts for 2 players. The most it can bid for its first player is 9,800 pts: it keeps 200 pts for the other one it still needs.",
    );
    expect(affordText({ ...rules, min_squad: 1 })).toBe(
      "Each team has 10,000 pts for 1 to 5 players. It can spend all of it on one player.",
    );
    expect(affordText({ ...rules, min_squad: 1, max_squad: 1 })).toBe(
      "Each team has 10,000 pts for 1 player. It can spend all of it on one player.",
    );
  });
});

describe("an owner outbid", () => {
  const lot = (seq: number, team_id: string | null, amount: number | null) => ({
    seq,
    team_id,
    amount,
  });

  it("is told who went past them on the same player", () => {
    expect(outbidBy(lot(4, "a", 300), lot(4, "b", 400), ["a"])).toBe("b");
  });

  it("is not told when they still hold it, or nobody held it", () => {
    expect(outbidBy(lot(4, "a", 300), lot(4, "a", 300), ["a"])).toBeNull();
    expect(outbidBy(lot(4, null, null), lot(4, "b", 200), ["a"])).toBeNull();
    // Another owner's team going past a third team is not their news.
    expect(outbidBy(lot(4, "c", 300), lot(4, "b", 400), ["a"])).toBeNull();
  });

  it("is not told across players, or when their bid was taken back", () => {
    expect(outbidBy(lot(4, "a", 300), lot(5, "b", 200), ["a"])).toBeNull();
    // Undo: the bid before theirs stands again, lower.
    expect(outbidBy(lot(4, "a", 300), lot(4, "b", 200), ["a"])).toBeNull();
    expect(outbidBy(null, lot(4, "b", 200), ["a"])).toBeNull();
  });
});

describe("getting an auction ready", () => {
  const teams = [team("a", "Lions"), team("b", "Tigers")];
  const owned = (t: AuctionTeam): AuctionTeam => ({
    ...t,
    owners: [{ id: "o", name: "Owner" }],
  });

  it("says each step and leads to the first one missing", () => {
    const steps = setupSteps(
      { rules: { ...rules, owner_bidding: true }, teams },
      { players: [] },
    );
    expect(steps.items.map((i) => [i.key, i.done])).toEqual([
      ["rules", true],
      ["teams", true],
      ["players", false],
      ["owners", false],
    ]);
    expect(steps.next).toEqual({ key: "players", label: "Next: add players" });
    expect(steps.items.find((i) => i.key === "players")!.detail).toBe(
      "None yet: 6 fill every team's smallest squad",
    );
  });

  it("is ready once there are teams, players and, where they bid, owners", () => {
    const players = ["p1", "p2", "p3", "p4", "p5", "p6"].map((id) =>
      player(id, id),
    );
    const steps = setupSteps(
      { rules: { ...rules, owner_bidding: true }, teams: teams.map(owned) },
      { players },
    );
    expect(steps.items.every((i) => i.done)).toBe(true);
    expect(steps.next).toBeNull();
    // Too few players to fill every smallest squad is said, not blocked.
    expect(steps.items.find((i) => i.key === "players")!.detail).toBe(
      "6 players: enough for every team's smallest squad",
    );
    expect(steps.items.some((i) => i.short)).toBe(false);
  });

  it("points out a pool too small for the squads without holding up the start", () => {
    const steps = setupSteps(
      { rules: { ...rules, owner_bidding: false }, teams },
      { players: [player("p1", "p1")] },
    );
    const players = steps.items.find((i) => i.key === "players")!;
    expect(players).toMatchObject({
      done: true,
      short: true,
      detail: "1 player: 6 fill every team's smallest squad",
    });
    expect(steps.next).toBeNull();
  });

  it("asks for teams first, and leaves owners out where the auctioneer bids", () => {
    const steps = setupSteps(
      { rules: { ...rules, owner_bidding: false }, teams: [] },
      null,
    );
    expect(steps.items.map((i) => i.key)).toEqual([
      "rules",
      "teams",
      "players",
    ]);
    expect(steps.next).toEqual({ key: "teams", label: "Next: choose teams" });
  });

  it("does not say how many players it takes before there are two teams", () => {
    const said = (n: number, among: AuctionTeam[]) =>
      setupSteps(
        { rules, teams: among },
        { players: Array.from({ length: n }, (_, i) => player(`p${i}`, "P")) },
      ).items.find((i) => i.key === "players")!;
    expect(said(0, []).detail).toBe("None yet");
    expect(said(5, [])).toMatchObject({ detail: "5 players", short: false });
    expect(said(1, teams.slice(0, 1)).detail).toBe("1 player");
  });
});

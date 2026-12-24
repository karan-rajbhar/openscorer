// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  emptyResults,
  needsOf,
  step,
  type Loaded,
  type StepResult,
} from "./engine";
import { defaultRules, teamTotals } from "./rules";
import {
  AuctionRefusal,
  type Actor,
  type AuctionAction,
  type AuctionDoc,
  type AuctionRules,
  type AuctionTeam,
  type LiveDoc,
  type LotDoc,
  type PoolDoc,
  type PoolPlayer,
  type ResultsDoc,
} from "./types";

const ORGANISER: Actor = { uid: "org", organiser: true };
const OWNER_A: Actor = { uid: "owner-a", organiser: false };
const OWNER_B: Actor = { uid: "owner-b", organiser: false };
const STRANGER: Actor = { uid: "nobody", organiser: false };
const T0 = Date.parse("2026-12-16T10:00:00.000Z");

function team(id: string, owner?: string): AuctionTeam {
  return {
    id,
    name: `Team ${id.toUpperCase()}`,
    short_name: id.toUpperCase(),
    logo_url: null,
    primary_color: null,
    owners: owner ? [{ id: owner, name: owner }] : [],
  };
}

function player(id: string, over: Partial<PoolPlayer> = {}): PoolPlayer {
  return {
    id,
    name: `Player ${id}`,
    username: null,
    avatar_url: null,
    role: null,
    batting_hand: null,
    bowling_style: null,
    category_id: null,
    base_price: null,
    stats: null,
    ...over,
  };
}

interface SimOptions {
  rules?: Partial<AuctionRules>;
  teams?: AuctionTeam[];
  players?: PoolPlayer[];
  results?: Partial<ResultsDoc>;
  random?: () => number;
}

/**
 * The auction's documents held in memory and fed to the engine the way the
 * server does: only what `needsOf` asks for is loaded.
 */
function sim(options: SimOptions = {}) {
  const rules: AuctionRules = {
    ...defaultRules(),
    purse: 10_000,
    base_price: 200,
    increments: [
      { from: 0, step: 100 },
      { from: 1_000, step: 250 },
    ],
    min_squad: 3,
    max_squad: 5,
    order: "manual",
    ...options.rules,
  };
  const state: {
    auction: AuctionDoc;
    pool: PoolDoc;
    results: ResultsDoc;
    live: LiveDoc | null;
    lots: Map<number, LotDoc>;
  } = {
    auction: {
      id: "a1",
      tournament_id: "a1",
      name: "Summer League",
      status: "setup",
      rules,
      teams: options.teams ?? [team("a", "owner-a"), team("b", "owner-b")],
      registration_open: false,
      squads_synced_at: null,
      run: 1,
      created_by: "org",
      created_at: null,
      updated_at: null,
      version: 1,
    },
    pool: {
      id: "a1",
      players:
        options.players ?? ["p1", "p2", "p3", "p4", "p5"].map((p) => player(p)),
      version: 1,
      updated_at: null,
    },
    results: { ...emptyResults("a1"), ...options.results },
    live: null,
    lots: new Map(),
  };
  let n = 0;
  let clock = T0;

  function send(
    action: AuctionAction,
    actor: Actor = ORGANISER,
    over: { id?: string; rev?: number } = {},
  ): StepResult {
    const needs = needsOf(action, state.live);
    const loaded: Loaded = {
      auction: state.auction,
      live: state.live,
      results: needs.results ? state.results : null,
      pool: needs.pool ? state.pool : null,
      lot: needs.lot === null ? null : (state.lots.get(needs.lot) ?? null),
    };
    const before = JSON.stringify(loaded);
    n += 1;
    const result = step(
      loaded,
      {
        ...action,
        id: over.id ?? `c${n}`,
        rev: over.rev ?? state.live?.rev ?? 0,
      },
      actor,
      {
        now: new Date(clock).toISOString(),
        random: options.random ?? (() => 0),
      },
    );
    // The engine works on copies: a retried transaction reads afresh.
    expect(JSON.stringify(loaded)).toBe(before);
    if (result.status === "applied") {
      const w = result.writes;
      state.live = w.live;
      if (w.auction) state.auction = w.auction;
      if (w.results) state.results = w.results;
      if (w.lot) state.lots.set(w.lot.seq, w.lot);
    }
    return result;
  }

  return {
    state,
    send,
    /** Moves the clock on. */
    wait(seconds: number) {
      clock += seconds * 1_000;
    },
    /** The refusal code of an action, or null when it was applied. */
    refusal(action: AuctionAction, actor: Actor = ORGANISER): string | null {
      try {
        send(action, actor);
        return null;
      } catch (err) {
        if (err instanceof AuctionRefusal) return err.code;
        throw err;
      }
    },
    live(): LiveDoc {
      if (!state.live) throw new Error("not started");
      return state.live;
    },
    teamOf(id: string) {
      const found = state.live?.teams.find((t) => t.id === id);
      if (!found) throw new Error(`no team ${id}`);
      return found;
    },
  };
}

function started(options: SimOptions = {}) {
  const s = sim(options);
  s.send({ type: "start" });
  return s;
}

describe("starting", () => {
  it("needs two teams and a player", () => {
    expect(sim({ teams: [team("a")] }).refusal({ type: "start" })).toBe(
      "need_teams",
    );
    expect(sim({ players: [] }).refusal({ type: "start" })).toBe(
      "need_players",
    );
  });

  it("opens the auction with every team's purse counted", () => {
    const s = sim({
      results: {
        sales: [
          {
            player_id: "p1",
            name: "Player p1",
            team_id: "a",
            price: 500,
            lot: null,
            kind: "pre",
            category_id: null,
            at: "2026-12-15T10:00:00.000Z",
          },
        ],
      },
    });
    s.send({ type: "start" });
    expect(s.state.auction.status).toBe("live");
    expect(s.live()).toMatchObject({
      status: "live",
      lot: null,
      lots: 0,
      rev: 1,
      screen: "auto",
    });
    expect(s.live().teams).toEqual([
      { id: "a", spent: 500, count: 1, cats: {} },
      { id: "b", spent: 0, count: 0, cats: {} },
    ]);
  });

  it("happens once", () => {
    const s = started();
    expect(s.refusal({ type: "start" })).toBe("already_started");
  });
});

describe("bringing a player up", () => {
  it("takes the player the auctioneer names, at their base price", () => {
    const s = started({
      players: [player("p1", { base_price: 700 }), player("p2")],
    });
    s.send({ type: "next", player_id: "p1" });
    expect(s.live().lot).toMatchObject({
      seq: 1,
      player_id: "p1",
      name: "Player p1",
      base: 700,
      bids: 0,
      amount: null,
      team_id: null,
      deadline: null,
    });
    expect(s.state.lots.get(1)).toMatchObject({
      id: "a1_1",
      player_id: "p1",
      outcome: null,
    });
  });

  it("asks for a name when the order is the auctioneer's own", () => {
    const s = started();
    expect(s.refusal({ type: "next" })).toBe("pick_player");
  });

  it("draws at random among the players not yet brought up", () => {
    const picks = [0.99, 0, 0.5];
    const s = started({
      rules: { order: "random" },
      random: () => picks.shift() ?? 0,
    });
    s.send({ type: "next" });
    expect(s.live().lot!.player_id).toBe("p5");
    s.send({ type: "unsold" });
    s.send({ type: "next" });
    expect(s.live().lot!.player_id).toBe("p1");
  });

  it("goes category by category, in the rules' order", () => {
    const s = started({
      rules: {
        order: "category",
        categories: [
          { id: "m", name: "Marquee", base_price: 1_000, max_per_team: null },
          { id: "s", name: "Standard", base_price: 300, max_per_team: null },
        ],
      },
      players: [
        player("p1"),
        player("p2", { category_id: "s" }),
        player("p3", { category_id: "m" }),
      ],
    });
    s.send({ type: "next" });
    expect(s.live().lot).toMatchObject({ player_id: "p3", base: 1_000 });
    s.send({ type: "unsold" });
    s.send({ type: "next" });
    expect(s.live().lot!.player_id).toBe("p2");
    s.send({ type: "unsold" });
    s.send({ type: "next" });
    // Players in no category come last.
    expect(s.live().lot!.player_id).toBe("p1");
  });

  it("draws from the category the auctioneer chose, whatever the order", () => {
    const categories = [
      { id: "m", name: "Marquee", base_price: 1_000, max_per_team: null },
      { id: "s", name: "Standard", base_price: 300, max_per_team: null },
    ];
    for (const order of ["category", "random", "manual"] as const) {
      const s = started({
        rules: { order, categories },
        players: [
          player("p1"),
          player("p2", { category_id: "m" }),
          player("p3", { category_id: "s" }),
        ],
      });
      s.send({ type: "next", from: "s" });
      expect(s.live()).toMatchObject({
        draw_from: "s",
        lot: { player_id: "p3", base: 300 },
      });
      s.send({ type: "unsold" });
      // Nobody is left in it: refused, never somebody from another one.
      expect(s.refusal({ type: "next", from: "s" })).toBe("group_empty");
      // A player named by hand leaves the choice as it was.
      s.send({ type: "next", player_id: "p1" });
      expect(s.live().draw_from).toBe("s");
    }
  });

  it("refuses a second player while one is on the block", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    expect(s.refusal({ type: "next", player_id: "p2" })).toBe("lot_open");
  });

  it("refuses a player who is sold or not in the pool", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 });
    s.send({ type: "sell" });
    expect(s.refusal({ type: "next", player_id: "p1" })).toBe("already_sold");
    expect(s.refusal({ type: "next", player_id: "px" })).toBe("unknown_player");
  });

  it("says so when nobody is left", () => {
    const s = started({
      rules: { order: "random", reoffer_unsold: false },
      players: [player("p1")],
    });
    s.send({ type: "next" });
    s.send({ type: "unsold" });
    expect(s.refusal({ type: "next" })).toBe("no_players_left");
  });
});

describe("bidding", () => {
  it("opens at the base price and rises by the step", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    expect(s.refusal({ type: "bid", team_id: "a", amount: 100 })).toBe(
      "bid_too_low",
    );
    s.send({ type: "bid", team_id: "a", amount: 200 });
    expect(s.refusal({ type: "bid", team_id: "b", amount: 250 })).toBe(
      "bid_too_low",
    );
    s.send({ type: "bid", team_id: "b", amount: 300 });
    expect(s.live().lot).toMatchObject({
      bids: 2,
      amount: 300,
      team_id: "b",
      recent: [
        { team_id: "a", amount: 200 },
        { team_id: "b", amount: 300 },
      ],
    });
    expect(s.state.lots.get(1)!.bids.map((b) => [b.team_id, b.amount])).toEqual(
      [
        ["a", 200],
        ["b", 300],
      ],
    );
  });

  it("is refused without a player, from the holder, or an unknown team", () => {
    const s = started();
    expect(s.refusal({ type: "bid", team_id: "a", amount: 200 })).toBe(
      "no_lot",
    );
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 });
    expect(s.refusal({ type: "bid", team_id: "a", amount: 300 })).toBe(
      "already_leading",
    );
    expect(s.refusal({ type: "bid", team_id: "zz", amount: 300 })).toBe(
      "unknown_team",
    );
  });

  it("keeps enough in hand for the players a team still needs", () => {
    // Purse 10,000, squad of 3 at a floor of 200: 400 stays in hand.
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    expect(s.refusal({ type: "bid", team_id: "a", amount: 9_700 })).toBe(
      "reserve_needed",
    );
    expect(s.refusal({ type: "bid", team_id: "a", amount: 10_100 })).toBe(
      "purse_exceeded",
    );
    expect(s.refusal({ type: "bid", team_id: "a", amount: 9_600 })).toBeNull();
  });

  it("stops at a category's limit", () => {
    const s = started({
      rules: {
        categories: [
          { id: "m", name: "Marquee", base_price: 500, max_per_team: 1 },
        ],
      },
      players: [
        player("p1", { category_id: "m" }),
        player("p2", { category_id: "m" }),
      ],
    });
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 500 });
    s.send({ type: "sell" });
    expect(s.teamOf("a").cats).toEqual({ m: 1 });
    s.send({ type: "next", player_id: "p2" });
    expect(s.refusal({ type: "bid", team_id: "a", amount: 500 })).toBe(
      "category_full",
    );
    expect(s.refusal({ type: "bid", team_id: "b", amount: 500 })).toBeNull();
  });

  it("waits while the auction is paused", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "pause" });
    expect(s.state.auction.status).toBe("paused");
    expect(s.refusal({ type: "bid", team_id: "a", amount: 200 })).toBe(
      "not_live",
    );
    s.send({ type: "resume" });
    expect(s.refusal({ type: "bid", team_id: "a", amount: 200 })).toBeNull();
  });
});

describe("sold and unsold", () => {
  it("sells to the standing bid and counts the purse again", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 });
    s.send({ type: "bid", team_id: "b", amount: 300 });
    s.send({ type: "sell" });
    expect(s.state.results.sales).toEqual([
      expect.objectContaining({
        player_id: "p1",
        team_id: "b",
        price: 300,
        lot: 1,
        kind: "bid",
      }),
    ]);
    expect(s.teamOf("b")).toMatchObject({ spent: 300, count: 1 });
    expect(s.live()).toMatchObject({
      lot: null,
      undo: 1,
      last: { outcome: "sold", player_id: "p1", team_id: "b", price: 300 },
    });
    expect(s.state.lots.get(1)!.outcome).toMatchObject({
      type: "sold",
      team_id: "b",
      price: 300,
    });
  });

  it("cannot sell without a bid, nor pass a player who has one", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    expect(s.refusal({ type: "sell" })).toBe("no_bid");
    s.send({ type: "bid", team_id: "a", amount: 200 });
    expect(s.refusal({ type: "unsold" })).toBe("has_bids");
  });

  it("brings an unsold player back at a lower base, then sells them", () => {
    const s = started({ rules: { reoffer_percent: 50 } });
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "unsold" });
    expect(s.state.results.unsold).toEqual([
      expect.objectContaining({ player_id: "p1", lot: 1, rounds: 1 }),
    ]);
    expect(s.live().last).toMatchObject({ outcome: "unsold", team_id: null });

    s.send({ type: "next", player_id: "p1" });
    expect(s.live().lot).toMatchObject({ seq: 2, base: 100, reoffer: true });
    s.send({ type: "unsold" });
    expect(s.state.results.unsold[0]).toMatchObject({ lot: 2, rounds: 2 });

    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 100 });
    s.send({ type: "sell" });
    expect(s.state.results.unsold).toEqual([]);
    expect(s.state.results.sales).toHaveLength(1);
  });

  it("keeps unsold players out when the rules do not bring them back", () => {
    const s = started({ rules: { reoffer_unsold: false } });
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "unsold" });
    expect(s.refusal({ type: "next", player_id: "p1" })).toBe("reoffer_off");
  });
});

describe("undo", () => {
  it("takes back the last bid", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 });
    s.send({ type: "bid", team_id: "b", amount: 300 });
    s.send({ type: "undo" });
    expect(s.live().lot).toMatchObject({
      bids: 1,
      amount: 200,
      team_id: "a",
      recent: [{ team_id: "a", amount: 200 }],
    });
    const lot = s.state.lots.get(1)!;
    expect(lot.bids).toHaveLength(1);
    expect(lot.removed.map((b) => b.amount)).toEqual([300]);
    s.send({ type: "undo" });
    expect(s.live().lot).toMatchObject({
      bids: 0,
      amount: null,
      team_id: null,
    });
  });

  it("takes a player with no bid back off the block", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "undo" });
    expect(s.live().lot).toBeNull();
    expect(s.state.lots.get(1)!.outcome).toMatchObject({ type: "withdrawn" });
    // The player is still to come, and the lot number is not used twice.
    s.send({ type: "next", player_id: "p1" });
    expect(s.live().lot).toMatchObject({ seq: 2, reoffer: false });
  });

  it("reopens a sale with its bids as they stood", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 });
    s.send({ type: "bid", team_id: "b", amount: 300 });
    s.send({ type: "sell" });
    s.send({ type: "undo" });
    expect(s.state.results.sales).toEqual([]);
    expect(s.teamOf("b")).toMatchObject({ spent: 0, count: 0 });
    expect(s.live()).toMatchObject({
      last: null,
      undo: null,
      lot: { seq: 1, bids: 2, amount: 300, team_id: "b" },
    });
    expect(s.state.lots.get(1)!.outcome).toBeNull();
    // And it can be sold again, to someone else.
    s.send({ type: "bid", team_id: "a", amount: 400 });
    s.send({ type: "sell" });
    expect(s.state.results.sales[0]).toMatchObject({
      team_id: "a",
      price: 400,
    });
  });

  it("reopens an unsold player, and a brought-back one as they were", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "unsold" });
    s.send({ type: "undo" });
    expect(s.state.results.unsold).toEqual([]);
    expect(s.live().lot).toMatchObject({ seq: 1, bids: 0 });

    s.send({ type: "unsold" });
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 100 });
    s.send({ type: "sell" });
    s.send({ type: "undo" });
    expect(s.state.results.sales).toEqual([]);
    expect(s.state.results.unsold).toEqual([
      expect.objectContaining({ player_id: "p1", lot: 1, rounds: 1 }),
    ]);
  });

  it("does not sell past rules made tighter since the bid", () => {
    // Team A held on to its bid while B went higher and got the player. The
    // rules change, B's sale is taken back and then its bid: A's stands again.
    const again = (first: number, rules: Partial<AuctionRules>) => {
      const s = started({
        rules: {
          min_squad: 1,
          auto_close: true,
          owner_bidding: true,
          timer_seconds: 5,
          categories: [
            { id: "m", name: "Marquee", base_price: 200, max_per_team: 2 },
          ],
        },
        players: ["p1", "p2"].map((p) => player(p, { category_id: "m" })),
      });
      s.send({ type: "next", player_id: "p1" });
      s.send({ type: "bid", team_id: "a", amount: first });
      s.send({ type: "sell" });
      s.send({ type: "next", player_id: "p2" });
      s.send({ type: "bid", team_id: "a", amount: 5_000 });
      s.send({ type: "bid", team_id: "b", amount: 6_000 });
      s.send({ type: "sell" });
      s.state.auction.rules = { ...s.state.auction.rules, ...rules };
      s.send({ type: "undo" });
      s.send({ type: "undo" });
      expect(s.live().lot).toMatchObject({ team_id: "a", amount: 5_000 });
      return s;
    };
    const poorer = again(4_000, { purse: 7_000 });
    expect(poorer.refusal({ type: "sell" })).toBe("purse_exceeded");
    // Nor by the clock: the player stays up until the bid is taken back.
    poorer.wait(6);
    expect(poorer.refusal({ type: "close" })).toBe("purse_exceeded");
    expect(poorer.teamOf("a")).toMatchObject({ spent: 4_000, count: 1 });
    expect(poorer.refusal({ type: "undo" })).toBeNull();
    expect(poorer.refusal({ type: "unsold" })).toBeNull();

    expect(again(200, { max_squad: 1 }).refusal({ type: "sell" })).toBe(
      "squad_full",
    );
    const one = [{ id: "m", name: "Marquee", base_price: 200, max_per_team: 1 }];
    expect(again(200, { categories: one }).refusal({ type: "sell" })).toBe(
      "category_full",
    );
    // What still fits is sold.
    expect(again(200, { purse: 7_000 }).refusal({ type: "sell" })).toBeNull();
  });

  it("has nothing to take back twice", () => {
    const s = started();
    expect(s.refusal({ type: "undo" })).toBe("nothing_to_undo");
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "undo" });
    expect(s.refusal({ type: "undo" })).toBe("nothing_to_undo");
  });
});

describe("a command sent twice or too late", () => {
  it("is applied once", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    const rev = s.live().rev;
    const first = s.send(
      { type: "bid", team_id: "a", amount: 200 },
      ORGANISER,
      { id: "tap-1", rev },
    );
    const again = s.send(
      { type: "bid", team_id: "a", amount: 200 },
      ORGANISER,
      { id: "tap-1", rev },
    );
    expect(first.status).toBe("applied");
    expect(again.status).toBe("duplicate");
    expect(s.live().lot!.bids).toBe(1);
    expect(s.state.lots.get(1)!.bids).toHaveLength(1);
  });

  it("is refused when the auction has moved on since", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    const seen = s.live().rev;
    s.send({ type: "bid", team_id: "a", amount: 200 });
    // Team B's bid of 200 was entered before team A's landed.
    expect(() =>
      s.send({ type: "bid", team_id: "b", amount: 200 }, ORGANISER, {
        rev: seen,
      }),
    ).toThrow(expect.objectContaining({ code: "stale" }));
    // A sale tapped against the earlier bid does not sell at the new one.
    expect(() => s.send({ type: "sell" }, ORGANISER, { rev: seen })).toThrow(
      expect.objectContaining({ code: "stale" }),
    );
  });

  it("does not undo two things for two taps on one screen", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 });
    s.send({ type: "sell" });
    s.send({ type: "next", player_id: "p2" });
    s.send({ type: "bid", team_id: "b", amount: 200 });
    s.send({ type: "sell" });
    const seen = s.live().rev;
    s.send({ type: "undo" }, ORGANISER, { rev: seen });
    expect(() => s.send({ type: "undo" }, ORGANISER, { rev: seen })).toThrow(
      expect.objectContaining({ code: "stale" }),
    );
    expect(s.state.results.sales).toHaveLength(1);
  });
});

describe("who may do what", () => {
  it("lets only organisers run the auction", () => {
    const s = sim();
    expect(s.refusal({ type: "start" }, OWNER_A)).toBe("not_allowed");
    s.send({ type: "start" });
    expect(s.refusal({ type: "next", player_id: "p1" }, OWNER_A)).toBe(
      "not_allowed",
    );
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 });
    expect(s.refusal({ type: "sell" }, OWNER_A)).toBe("not_allowed");
    expect(s.refusal({ type: "undo" }, OWNER_A)).toBe("not_allowed");
    expect(
      s.refusal({ type: "bid", team_id: "b", amount: 300 }, STRANGER),
    ).toBe("not_allowed");
  });

  it("lets an owner bid for their own team once owners may bid", () => {
    const off = started();
    off.send({ type: "next", player_id: "p1" });
    expect(
      off.refusal({ type: "bid", team_id: "a", amount: 200 }, OWNER_A),
    ).toBe("owner_bidding_off");

    const s = started({ rules: { owner_bidding: true } });
    s.send({ type: "next", player_id: "p1" });
    expect(s.refusal({ type: "bid", team_id: "b", amount: 200 }, OWNER_A)).toBe(
      "not_your_team",
    );
    expect(
      s.refusal({ type: "bid", team_id: "a", amount: 200 }, OWNER_A),
    ).toBeNull();
    expect(s.state.lots.get(1)!.bids[0]).toMatchObject({
      team_id: "a",
      by: "owner-a",
    });
  });
});

describe("the clock", () => {
  const clocked = {
    rules: { owner_bidding: true, timer_seconds: 20, auto_close: true },
  };

  it("starts with the player and again with each bid", () => {
    const s = started(clocked);
    s.send({ type: "next", player_id: "p1" });
    expect(s.live().lot!.deadline).toBe("2026-12-16T10:00:20.000Z");
    s.wait(15);
    s.send({ type: "bid", team_id: "a", amount: 200 }, OWNER_A);
    expect(s.live().lot!.deadline).toBe("2026-12-16T10:00:35.000Z");
  });

  it("closes owners' bidding when it runs out, never the auctioneer's", () => {
    const s = started(clocked);
    s.send({ type: "next", player_id: "p1" });
    s.wait(21);
    expect(s.refusal({ type: "bid", team_id: "a", amount: 200 }, OWNER_A)).toBe(
      "bidding_closed",
    );
    expect(s.refusal({ type: "bid", team_id: "a", amount: 200 })).toBeNull();
  });

  it("sells to the standing bid by itself, for whoever notices first", () => {
    const s = started(clocked);
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 }, OWNER_A);
    s.wait(10);
    expect(s.refusal({ type: "close" }, OWNER_B)).toBe("clock_running");
    s.wait(11);
    expect(s.refusal({ type: "close" }, STRANGER)).toBe("not_allowed");
    expect(s.refusal({ type: "close" }, OWNER_B)).toBeNull();
    expect(s.state.results.sales[0]).toMatchObject({
      player_id: "p1",
      team_id: "a",
      price: 200,
    });
  });

  it("passes a player nobody bid for", () => {
    const s = started(clocked);
    s.send({ type: "next", player_id: "p1" });
    s.wait(21);
    s.send({ type: "close" });
    expect(s.state.results.unsold[0]).toMatchObject({ player_id: "p1" });
  });

  it("only closes by itself when the rules say so", () => {
    const s = started({
      rules: { owner_bidding: true, timer_seconds: 20, auto_close: false },
    });
    s.send({ type: "next", player_id: "p1" });
    s.wait(30);
    expect(s.refusal({ type: "close" })).toBe("clock_running");
  });

  it("stops for a pause and starts afresh after it", () => {
    const s = started(clocked);
    s.send({ type: "next", player_id: "p1" });
    s.wait(5);
    s.send({ type: "pause" });
    expect(s.live().lot!.deadline).toBeNull();
    s.wait(60);
    s.send({ type: "resume" });
    expect(s.live().lot!.deadline).toBe("2026-12-16T10:01:25.000Z");
  });
});

describe("placing and releasing by hand", () => {
  it("gives a player to a team at a price, within the same limits", () => {
    const s = started();
    s.send({ type: "assign", player_id: "p1", team_id: "a", price: 0 });
    expect(s.state.results.sales[0]).toMatchObject({
      player_id: "p1",
      team_id: "a",
      price: 0,
      kind: "direct",
      lot: null,
    });
    expect(s.teamOf("a").count).toBe(1);
    expect(
      s.refusal({ type: "assign", player_id: "p1", team_id: "b", price: 0 }),
    ).toBe("already_sold");
    expect(
      s.refusal({
        type: "assign",
        player_id: "p2",
        team_id: "a",
        price: 9_900,
      }),
    ).toBe("reserve_needed");
    expect(
      s.refusal({ type: "assign", player_id: "p2", team_id: "a", price: -5 }),
    ).toBe("bad_amount");
  });

  it("takes an unsold player straight into a squad", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "unsold" });
    s.send({ type: "assign", player_id: "p1", team_id: "b", price: 200 });
    expect(s.state.results.unsold).toEqual([]);
    expect(s.teamOf("b")).toMatchObject({ spent: 200, count: 1 });
    expect(s.live().undo).toBeNull();
  });

  it("puts a sold or unsold player back in the pool", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    s.send({ type: "bid", team_id: "a", amount: 200 });
    s.send({ type: "sell" });
    s.send({ type: "release", player_id: "p1" });
    expect(s.state.results.sales).toEqual([]);
    expect(s.teamOf("a")).toMatchObject({ spent: 0, count: 0 });
    expect(s.live()).toMatchObject({ last: null, undo: null });
    expect(s.refusal({ type: "release", player_id: "p1" })).toBe("not_placed");
    s.send({ type: "next", player_id: "p1" });
    expect(s.live().lot).toMatchObject({ reoffer: false, base: 200 });
  });

  it("waits until the block is clear", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    expect(
      s.refusal({ type: "assign", player_id: "p2", team_id: "a", price: 0 }),
    ).toBe("lot_open");
  });
});

describe("finishing", () => {
  it("ends the auction once the block is clear, and can reopen it", () => {
    const s = started();
    s.send({ type: "next", player_id: "p1" });
    expect(s.refusal({ type: "finish" })).toBe("lot_open");
    s.send({ type: "unsold" });
    s.send({ type: "finish" });
    expect(s.state.auction.status).toBe("finished");
    expect(s.live().status).toBe("finished");
    expect(s.refusal({ type: "next", player_id: "p2" })).toBe("not_live");
    expect(s.refusal({ type: "undo" })).toBe("not_live");
    s.send({ type: "reopen" });
    expect(s.state.auction.status).toBe("paused");
    s.send({ type: "resume" });
    expect(s.refusal({ type: "next", player_id: "p2" })).toBeNull();
  });
});

describe("the big screen's view", () => {
  it("changes without touching the auction's state", () => {
    const s = started();
    const { rev, version } = s.live();
    s.send({ type: "screen", screen: "purses" });
    expect(s.live()).toMatchObject({ screen: "purses", rev });
    expect(s.live().version).toBe(version + 1);
    // A bid entered before the view changed still stands.
    s.send({ type: "next", player_id: "p1" }, ORGANISER, { rev });
    expect(s.live().lot!.player_id).toBe("p1");
    expect(s.refusal({ type: "screen", screen: "squads" }, OWNER_A)).toBe(
      "not_allowed",
    );
  });
});

describe("whatever is tapped", () => {
  /** A small seeded generator, so a failure can be run again. */
  function seeded(seed: number): () => number {
    let x = seed;
    return () => {
      x = (x * 1_664_525 + 1_013_904_223) % 4_294_967_296;
      return x / 4_294_967_296;
    };
  }

  it("the purses always match the results, within every limit", () => {
    for (const seed of [1, 7, 42, 2026]) {
      const rand = seeded(seed);
      const players = Array.from({ length: 14 }, (_, i) =>
        player(`p${i + 1}`, { category_id: i % 3 === 0 ? "m" : null }),
      );
      const s = started({
        rules: {
          order: "random",
          categories: [
            { id: "m", name: "Marquee", base_price: 600, max_per_team: 2 },
          ],
        },
        teams: [team("a"), team("b"), team("c")],
        players,
        random: rand,
      });
      const teams = ["a", "b", "c"];
      const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)]!;

      for (let i = 0; i < 400; i += 1) {
        const lot = s.live().lot;
        const actions: AuctionAction[] = [
          { type: "next" },
          {
            type: "bid",
            team_id: pick(teams),
            amount:
              (lot?.amount ?? lot?.base ?? 200) + pick([0, 100, 250, 900]),
          },
          { type: "sell" },
          { type: "unsold" },
          { type: "undo" },
          {
            type: "assign",
            player_id: pick(players).id,
            team_id: pick(teams),
            price: pick([0, 200, 3_000]),
          },
          { type: "release", player_id: pick(players).id },
          { type: "pause" },
          { type: "resume" },
        ];
        s.refusal(pick(actions));

        const { results, auction } = s.state;
        const live = s.live();
        expect(live.teams).toEqual(
          teamTotals(
            results,
            auction.teams.map((t) => t.id),
          ),
        );
        const sold = results.sales.map((sale) => sale.player_id);
        expect(new Set(sold).size).toBe(sold.length);
        for (const entry of results.unsold) {
          expect(sold).not.toContain(entry.player_id);
        }
        for (const t of live.teams) {
          expect(t.spent).toBeLessThanOrEqual(auction.rules.purse);
          expect(t.count).toBeLessThanOrEqual(auction.rules.max_squad);
          expect(t.cats.m ?? 0).toBeLessThanOrEqual(2);
        }
        if (live.lot) expect(sold).not.toContain(live.lot.player_id);
      }
    }
  });
});

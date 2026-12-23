import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuctionCommands } from "~/components/auction/use-auction";
import { emptyResults, needsOf, RECENT_BIDS, step } from "~/lib/auction/engine";
import { defaultRules } from "~/lib/auction/rules";
import { AuctionRefusal, type Actor, type AuctionAction, type AuctionCommand, type AuctionDoc, type AuctionRules, type LiveDoc, type LotDoc, type ResultsDoc } from "~/lib/auction/types";

// The app has its own copy of React: its hooks run in the one that draws here.
vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({ watchDoc: () => () => undefined }));

import { add, answered, emptyHand, KEEP_MS, missing, MOST, useTaps, type Hand, type PadAction } from "../../../mobile/src/auction/taps";

const ORGANISER: Actor = { uid: "org", organiser: true };
const NAMES = { lions: "Lions", tigers: "Tigers", bears: "Bears", hawks: "Hawks" };
type Team = keyof typeof NAMES;
const bid = (team_id: Team, amount: number): PadAction => ({ type: "bid", team_id, amount });
const [UNDO, SELL, UNSOLD]: PadAction[] = [{ type: "undo" }, { type: "sell" }, { type: "unsold" }];

/** The server: the site's own engine, its documents in memory. Bids open at 200 and go up by 100. */
function server(rules: Partial<AuctionRules>) {
  const player = (id: string) => ({ id, name: `Player ${id}`, username: null, avatar_url: null, role: null, batting_hand: null, bowling_style: null, category_id: null, base_price: null, stats: null });
  let auction: AuctionDoc = {
    id: "t1", tournament_id: "t1", name: "Harvest Cup", status: "setup",
    rules: { ...defaultRules(), purse: 10_000, base_price: 200, increments: [{ from: 0, step: 100 }], min_squad: 1, max_squad: 5, order: "manual", owner_bidding: true, ...rules },
    teams: Object.entries(NAMES).map(([id, name]) => ({ id, name, short_name: null, logo_url: null, primary_color: null, owners: [{ id: `owner of ${id}`, name: "Asha" }] })),
    registration_open: false, squads_synced_at: null, run: 1, created_by: "org", created_at: null, updated_at: null, version: 1,
  };
  const pool = { id: "t1", players: ["p1", "p2", "p3"].map(player), version: 1, updated_at: null };
  let results: ResultsDoc = emptyResults("t1");
  let live: LiveDoc | null = null;
  const lots = new Map<number, LotDoc>();
  let n = 0;
  const run = (command: AuctionCommand, actor = ORGANISER) => {
    const needs = needsOf(command, live);
    const done = step(
      { auction, live, results: needs.results ? results : null, pool: needs.pool ? pool : null, lot: needs.lot === null ? null : (lots.get(needs.lot) ?? null) },
      command, actor, { now: new Date().toISOString(), random: () => 0 },
    );
    if (done.status !== "applied") return;
    live = done.writes.live;
    auction = done.writes.auction ?? auction;
    results = done.writes.results ?? results;
    if (done.writes.lot) lots.set(done.writes.lot.seq, done.writes.lot);
  };
  /** Somebody else, on another screen. */
  const other = (action: AuctionAction, actor?: Actor) => run({ ...action, id: `other-${++n}`, rev: live?.rev ?? 0 }, actor);
  other({ type: "start" });
  other({ type: "next", player_id: "p1" });
  return { auction, run, other, live: () => live! };
}

/** The pad's taps on a phone. The network answers when the test says so. */
function phone(rules: Partial<AuctionRules> = {}) {
  const hall = server(rules);
  let line: "good" | "none" = "good";
  const asked: { at: number; command: AuctionCommand; reply: (status: number, body: unknown) => void; lose: () => void }[] = [];
  /** Every command that left the phone, in order. */
  const out: string[] = [];
  const page = renderHook(({ live, line }) => {
    const commands = useAuctionCommands("t1", live, undefined, { inline: true });
    return { ...useTaps({ auction: hall.auction, live, line, ...commands }), send: commands.send };
  }, { initialProps: { live: hall.live(), line: line as "good" | "none" } });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** What the server has by now reaches the page. */
  const hear = async () => {
    page.rerender({ live: hall.live(), line });
    await pass(50);
  };
  /** The server does what was asked first. Its answer, and then the change, reach the phone. */
  const answer = async ({ lost = false } = {}) => {
    const { command, reply, lose } = asked.shift()!;
    let [status, body]: [number, unknown] = [200, { ok: true, status: "applied" }];
    try {
      hall.run(command);
    } catch (err) {
      [status, body] = [409, { error: { code: (err as AuctionRefusal).code, message: "" } }];
    }
    if (lost) lose();
    else reply(status, body);
    await pass(50);
    await hear();
  };
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    const { command } = JSON.parse(init.body as string) as { command: AuctionCommand };
    out.push([command.type, "team_id" in command && command.team_id, "amount" in command && command.amount].filter(Boolean).join(" "));
    return new Promise((ok, no) => {
      asked.push({ at: Date.now(), command, reply: (status, body) => ok({ status, json: () => Promise.resolve(body) }), lose: () => no(new Error("Network request failed")) });
    });
  });
  /** Time goes by, and each command is answered once it has taken so long. */
  const meanwhile = async (ms: number, takes: number) => {
    for (const end = Date.now() + ms; Date.now() < end; ) {
      if (asked[0] && Date.now() - asked[0].at >= takes) await answer();
      else await pass(50);
    }
  };
  const now = () => page.result.current;
  const tap = async (...actions: PadAction[]) => {
    const took = actions.map((action) => { let ok = false; act(() => { ok = now().tap(action); }); return ok; });
    await pass(0);
    return took.every(Boolean);
  };
  return {
    now, tap, answer, hear, pass, meanwhile, out, asked,
    raise: (amount: number | null) => act(() => now().raise(amount)),
    /** Somebody else does something, and the page hears of it. */
    other: async (action: AuctionAction, actor?: Actor) => { hall.other(action, actor); await hear(); },
    /** The same, but the news is still on its way. */
    behind: (action: AuctionAction, actor?: Actor) => hall.other(action, actor),
    owner: (team: Team): Actor => ({ uid: `owner of ${team}`, organiser: false }),
    signal: async (to: "good" | "none") => { line = to; await hear(); },
    /** What the page shows: who holds the bid, at what, and how many taps are not through. */
    shows: () => { const { stand, taps } = now(); return [stand.up ? stand.team_id : "gone", stand.amount, taps.length]; },
    /** What the server has. */
    has: () => { const { lot } = hall.live(); return lot ? [lot.team_id, lot.amount] : "gone"; },
    lost: () => { const { lost, stand } = now(); return lost && [lost.why, ...missing(stand, lost.taps).map(({ action, on }) => (action.type === "bid" ? `${action.team_id} ${action.amount}` : `${action.type} ${on.team_id} ${on.amount}`))]; },
    felt: () => now().cue?.feel ?? null,
  };
}

let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T18:00:00Z"));
  hidden = false;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (hidden ? "hidden" : "visible"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const leaveApp = (is: boolean) => act(() => { hidden = is; document.dispatchEvent(new Event("visibilitychange")); });

describe("bids called faster than the server answers", () => {
  it("shows each at once, and sends them in order, each against the state the last one left", async () => {
    const p = phone();
    expect(await p.tap(bid("lions", 200), bid("tigers", 300), bid("bears", 400))).toBe(true);
    expect(p.shows()).toEqual(["bears", 400, 3]);
    expect(p.has()).toEqual([null, null]);
    expect(p.out).toEqual(["bid lions 200"]);
    await p.answer();
    expect(p.shows()).toEqual(["bears", 400, 2]);
    expect(p.out).toEqual(["bid lions 200", "bid tigers 300"]);
    await p.answer();
    await p.answer();
    expect(p.shows()).toEqual(["bears", 400, 0]);
    expect(p.has()).toEqual(["bears", 400]);
    expect(p.out).toHaveLength(3);
    expect([p.lost(), p.felt()]).toEqual([null, null]);
  });

  it("gets ten right that are called a second apart, on a line that takes most of a second", async () => {
    const p = phone();
    const teams: Team[] = ["lions", "tigers", "bears", "hawks"];
    for (let i = 0; i < 10; i++) {
      expect(p.now().asks).toBe(200 + i * 100);
      expect(await p.tap(bid(teams[i % 4]!, p.now().asks!))).toBe(true);
      await p.meanwhile(1_000, 900);
    }
    await p.meanwhile(4_000, 900);
    expect(p.has()).toEqual(["tigers", 1_100]);
    expect(p.shows()).toEqual(["tigers", 1_100, 0]);
    expect(p.out).toHaveLength(10);
  });

  it("does nothing on a second tap for the same team", async () => {
    const p = phone();
    await p.tap(bid("lions", 200));
    expect(await p.tap(bid("lions", 200))).toBe(false);
    expect(await p.tap(bid("lions", 300))).toBe(false);
    await p.answer();
    expect(p.out).toEqual(["bid lions 200"]);
    expect(p.shows()).toEqual(["lions", 200, 0]);
  });

  it("takes two that come before anything is drawn, and not the second at the price of the first", async () => {
    const p = phone();
    const took: boolean[] = [];
    act(() => {
      const { tap } = p.now();
      took.push(tap(bid("lions", 200)), tap(bid("tigers", 200)), tap(bid("tigers", 300)));
    });
    expect(took).toEqual([true, false, true]);
    expect(p.shows()).toEqual(["tigers", 300, 2]);
  });

  it("lets no more than three wait, and says no to the next", async () => {
    const p = phone();
    expect(await p.tap(bid("lions", 200), bid("tigers", 300), bid("lions", 400), bid("tigers", 500))).toBe(true);
    expect(p.now().full).toBe(true);
    expect(await p.tap(bid("lions", 600))).toBe(false);
    expect(p.shows()).toEqual(["tigers", 500, 4]);
    await p.answer();
    expect(p.now().full).toBe(false);
    // An Undo of each of them still finds the bid before it.
    expect(RECENT_BIDS).toBeGreaterThan(MOST + 1);
  });
});

describe("something came between", () => {
  it("drops what waits when an owner's bid from a phone has passed it, and names it", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300), bid("lions", 400));
    p.behind(bid("bears", 200), p.owner("bears"));
    await p.answer();
    expect(p.lost()).toEqual(["stale", "lions 200", "tigers 300", "lions 400"]);
    expect(p.shows()).toEqual(["bears", 200, 0]);
    expect(p.out).toEqual(["bid lions 200"]);
  });

  it("drops only what is behind when the first has counted", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300));
    // The first counts, and a bid from a phone is on top before the page hears of either.
    const { command, reply } = p.asked.shift()!;
    p.behind({ type: "bid", team_id: "lions", amount: 200 });
    p.behind(bid("bears", 300), p.owner("bears"));
    expect(command.type).toBe("bid");
    reply(200, { ok: true, status: "applied" });
    await p.hear();
    expect(p.lost()).toEqual(["moved", "tigers 300"]);
    expect(p.shows()).toEqual(["bears", 300, 0]);
    expect(p.felt()).toBe("refused");
    expect(p.out).toEqual(["bid lions 200"]);
  });

  it("still sends a jump that beats the bid that came between, at the price it named", async () => {
    const p = phone();
    await p.tap(bid("lions", 200));
    p.raise(900);
    expect(p.now().asks).toBe(900);
    await p.tap(bid("tigers", 900));
    const { reply } = p.asked.shift()!;
    p.behind({ type: "bid", team_id: "lions", amount: 200 });
    p.behind(bid("bears", 300), p.owner("bears"));
    reply(200, { ok: true, status: "applied" });
    await p.hear();
    expect(p.out).toEqual(["bid lions 200", "bid tigers 900"]);
    await p.answer();
    expect(p.has()).toEqual(["tigers", 900]);
    expect(p.lost()).toBeNull();
  });

  it("sends nothing on when somebody took a bid back, though the rules would let it", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300));
    const { reply } = p.asked.shift()!;
    p.behind({ type: "bid", team_id: "lions", amount: 200 });
    p.behind({ type: "undo" });
    reply(200, { ok: true, status: "applied" });
    await p.hear();
    expect(p.out).toEqual(["bid lions 200"]);
    expect(p.lost()).toEqual(["moved", "tigers 300"]);
    expect(p.shows()).toEqual([null, null, 0]);
  });

  it("drops what waits when the player was sold on another screen, and when it is paused", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300));
    const { reply } = p.asked.shift()!;
    p.behind({ type: "bid", team_id: "lions", amount: 200 });
    p.behind({ type: "sell" });
    reply(200, { ok: true, status: "applied" });
    await p.hear();
    expect(p.lost()).toEqual(["moved", "tigers 300"]);
    expect(p.shows()).toEqual(["gone", 200, 0]);

    const q = phone();
    await q.tap(bid("lions", 200), bid("tigers", 300));
    const held = q.asked.shift()!;
    q.behind({ type: "bid", team_id: "lions", amount: 200 });
    q.behind({ type: "pause" });
    held.reply(200, { ok: true, status: "applied" });
    await q.hear();
    expect(q.lost()).toEqual(["moved", "tigers 300"]);
    expect(q.shows()).toEqual(["lions", 200, 0]);
  });

  it("names nothing that another screen did just the same", async () => {
    const p = phone();
    await p.tap(bid("lions", 200));
    p.behind({ type: "bid", team_id: "lions", amount: 200 });
    await p.answer();
    expect(p.shows()).toEqual(["lions", 200, 0]);
    expect(p.lost()).toEqual(["stale"]);
  });

  it("forgets what was lost with the next tap, and once somebody else is up", async () => {
    const p = phone();
    await p.tap(bid("lions", 200));
    p.behind(bid("bears", 200), p.owner("bears"));
    await p.answer();
    expect(p.lost()).toEqual(["stale", "lions 200"]);
    await p.tap(bid("lions", 300));
    expect(p.lost()).toBeNull();
    p.behind(bid("hawks", 300), p.owner("hawks"));
    await p.answer();
    await p.other({ type: "sell" });
    expect(p.lost()).toEqual(["stale", "lions 300"]);
    await p.other({ type: "next", player_id: "p2" });
    expect(p.lost()).toBeNull();
  });
});

describe("Sold and Unsold", () => {
  it("wait for the bids before them, and sell to the team and at the price they named", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300), SELL!);
    expect(p.shows()).toEqual(["gone", 300, 3]);
    // Nobody can bid for who is being sold.
    expect(await p.tap(bid("bears", 400))).toBe(false);
    await p.answer();
    await p.answer();
    await p.answer();
    expect(p.out).toEqual(["bid lions 200", "bid tigers 300", "sell"]);
    expect(p.has()).toBe("gone");
    expect(p.now().stand).toEqual({ up: false, seq: 1, team_id: "tigers", amount: 300 });
    expect(p.felt()).toBeNull();
  });

  it("sell to nobody else: a bid that came between stops it", async () => {
    const p = phone();
    await p.tap(bid("lions", 200));
    await p.answer();
    await p.tap(SELL!);
    p.behind(bid("bears", 300), p.owner("bears"));
    await p.answer();
    expect(p.has()).toEqual(["bears", 300]);
    expect(p.lost()).toEqual(["stale", "sell lions 200"]);

    const q = phone();
    await q.tap(bid("lions", 200), SELL!);
    const { reply } = q.asked.shift()!;
    q.behind({ type: "bid", team_id: "lions", amount: 200 });
    q.behind(bid("bears", 300), q.owner("bears"));
    reply(200, { ok: true, status: "applied" });
    await q.hear();
    expect(q.out).toEqual(["bid lions 200"]);
    expect(q.lost()).toEqual(["moved", "sell lions 200"]);
  });

  it("only one of the two can be, and a bid puts an end to Unsold", async () => {
    const p = phone();
    expect(await p.tap(SELL!)).toBe(false);
    await p.tap(bid("lions", 200));
    expect(await p.tap(UNSOLD!)).toBe(false);
    await p.tap(UNDO!);

    const q = phone();
    await q.tap(UNSOLD!);
    q.behind(bid("bears", 200), q.owner("bears"));
    await q.answer();
    expect(q.has()).toEqual(["bears", 200]);
    expect(q.lost()).toEqual(["stale", "unsold null null"]);
  });

  it("are not lost where the clock sold at that very moment", async () => {
    const p = phone({ auto_close: true, timer_seconds: 5 });
    await p.tap(bid("lions", 200));
    await p.answer();
    await p.tap(SELL!);
    p.behind({ type: "sell" });
    await p.answer();
    expect(p.has()).toBe("gone");
    expect(p.lost()).toEqual(["stale"]);
  });
});

describe("Undo", () => {
  it("takes a tap off that has not gone out, and the server never hears of it", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300), UNDO!);
    expect(p.shows()).toEqual(["lions", 200, 1]);
    await p.answer();
    expect(p.out).toEqual(["bid lions 200"]);
    expect(p.shows()).toEqual(["lions", 200, 0]);
  });

  it("waits for one that is on its way, and takes back that one", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), UNDO!);
    expect(p.shows()).toEqual([null, null, 2]);
    await p.answer();
    expect(p.out).toEqual(["bid lions 200", "undo"]);
    await p.answer();
    expect(p.has()).toEqual([null, null]);
    expect(p.shows()).toEqual([null, null, 0]);
  });

  it("three times takes back three bids, also before the first is through", async () => {
    const p = phone();
    for (const [team, amount] of [["lions", 200], ["tigers", 300], ["bears", 400]] as const) {
      await p.tap(bid(team, amount));
      await p.answer();
    }
    await p.tap(UNDO!, UNDO!, UNDO!);
    expect(p.shows()).toEqual([null, null, 3]);
    await p.answer();
    expect(p.has()).toEqual(["tigers", 300]);
    await p.answer();
    await p.answer();
    expect(p.has()).toEqual([null, null]);
  });

  it("never takes back a bid it did not name", async () => {
    const p = phone();
    await p.tap(bid("lions", 200));
    await p.answer();
    await p.tap(UNDO!);
    p.behind(bid("bears", 300), p.owner("bears"));
    await p.answer();
    expect(p.has()).toEqual(["bears", 300]);
    expect(p.lost()).toEqual(["stale", "undo lions 200"]);
  });

  it("of a bid that was refused has nothing left to do, and nothing is named", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), UNDO!);
    p.behind(bid("bears", 200), p.owner("bears"));
    await p.answer();
    expect(p.out).toEqual(["bid lions 200"]);
    expect(p.lost()).toEqual(["stale"]);
    expect(p.felt()).not.toBe("refused");
  });

  it("takes a sale back, also one that is still on its way", async () => {
    const p = phone();
    await p.tap(bid("lions", 200));
    await p.answer();
    await p.tap(SELL!, UNDO!);
    expect(p.shows()).toEqual(["lions", 200, 2]);
    await p.answer();
    expect(p.out).toEqual(["bid lions 200", "sell", "undo"]);
    await p.answer();
    expect(p.has()).toEqual(["lions", 200]);
    expect([p.lost(), p.felt()]).toEqual([null, null]);
  });

  it("with no bid puts the player back on the list, and then there is nothing more", async () => {
    const p = phone();
    await p.tap(UNDO!);
    expect(p.now().ends).toBe("undo");
    expect(await p.tap(UNDO!)).toBe(false);
    await p.answer();
    expect(p.has()).toBe("gone");
    expect(p.felt()).toBeNull();
    expect(await p.tap(UNDO!)).toBe(false);
  });
});

describe("the jump somebody called", () => {
  it("is for the next bid alone: back at the next step after a bid, an Undo, a sale and a new player", async () => {
    const p = phone();
    const jump = (amount: number) => { p.raise(amount); expect(p.now().asks).toBe(amount); };
    jump(500);
    await p.tap(bid("lions", 500));
    expect(p.now().asks).toBe(600);
    // The server's yes changes nothing under the finger.
    jump(1_000);
    await p.answer();
    expect(p.now().asks).toBe(1_000);
    await p.tap(UNDO!);
    expect(p.now().asks).toBe(200);
    await p.answer();
    // Also where it is as it was when somebody called it.
    expect([p.now().raised, p.now().asks]).toEqual([null, 200]);
    jump(700);
    await p.tap(bid("tigers", 700));
    await p.answer();
    jump(2_000);
    await p.tap(SELL!);
    await p.answer();
    expect(p.now().asks).toBeNull();
    await p.tap({ type: "next", player_id: "p2" });
    await p.answer();
    expect(p.now().asks).toBe(200);
  });

  it("goes when a phone has bid: the next one is not to pay it by mistake", async () => {
    const p = phone();
    p.raise(900);
    await p.other(bid("bears", 200), p.owner("bears"));
    expect(p.now().asks).toBe(300);
    expect(p.now().own).toBe(false);
  });
});

describe("a phone that is put away, or has no line", () => {
  it("does not send what had not gone out when the app was left, and names it on return", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300), bid("bears", 400));
    leaveApp(true);
    expect(p.lost()).toEqual(["away", "tigers 300", "bears 400"]);
    leaveApp(false);
    await p.answer();
    expect(p.has()).toEqual(["lions", 200]);
    expect(p.shows()).toEqual(["lions", 200, 0]);
    expect(p.out).toHaveLength(1);
    expect(p.lost()).toEqual(["away", "tigers 300", "bears 400"]);
  });

  it("names all of them in order when the one on its way is refused as well", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300));
    leaveApp(true);
    p.behind(bid("bears", 200), p.owner("bears"));
    await p.answer();
    expect(p.lost()).toEqual(["stale", "lions 200", "tigers 300"]);
  });

  it("keeps what waits while the line is gone for a moment, and lets it go after a minute", async () => {
    const p = phone();
    await p.signal("none");
    await p.tap(bid("lions", 200));
    expect(p.out).toEqual([]);
    await p.signal("good");
    expect(p.out).toEqual(["bid lions 200"]);
    await p.answer();
    await p.signal("none");
    await p.tap(bid("tigers", 300));
    await p.pass(KEEP_MS + 1);
    await p.signal("good");
    expect(p.out).toEqual(["bid lions 200"]);
    expect(p.lost()).toEqual(["late", "tigers 300"]);
  });

  it("says so when no answer came, and takes it back once the bid is there after all", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300));
    const dead = async () => { p.asked.shift()!.lose(); await p.pass(2_000); };
    await dead();
    await dead();
    await dead();
    expect(p.lost()).toEqual(["no_connection", "lions 200", "tigers 300"]);
    // It had arrived.
    await p.other({ type: "bid", team_id: "lions", amount: 200 });
    expect(p.lost()).toEqual(["no_connection", "tigers 300"]);
  });

  it("sends one again whose answer was lost, and it counts once", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300));
    await p.answer({ lost: true });
    await p.pass(500);
    expect(p.out).toEqual(["bid lions 200", "bid lions 200"]);
    await p.answer();
    await p.answer();
    expect(p.has()).toEqual(["tigers", 300]);
    expect(p.lost()).toBeNull();
  });

  it("waits for a change that is taken but not back yet, rather than bid against the old state", async () => {
    const p = phone();
    await p.tap(bid("lions", 200), bid("tigers", 300));
    const { command, reply } = p.asked.shift()!;
    p.behind({ type: "bid", team_id: "lions", amount: 200 });
    expect(command.type).toBe("bid");
    reply(200, { ok: true, status: "applied" });
    // Longer than the sender itself waits for it.
    await p.pass(6_000);
    expect(p.out).toEqual(["bid lions 200"]);
    expect(p.shows()).toEqual(["tigers", 300, 2]);
    await p.hear();
    expect(p.out).toEqual(["bid lions 200", "bid tigers 300"]);
    await p.answer();
    expect(p.has()).toEqual(["tigers", 300]);
    expect([p.lost(), p.felt()]).toEqual([null, null]);
  });
});

describe("what else the page sends", () => {
  it("goes first, and the tap waits for it", async () => {
    const p = phone();
    act(() => void p.now().send({ type: "screen", screen: "purses" }));
    await p.tap(bid("lions", 200));
    expect(p.out).toEqual(["screen"]);
    expect(p.shows()).toEqual(["lions", 200, 1]);
    await p.answer();
    expect(p.out).toEqual(["screen", "bid lions 200"]);
    await p.answer();
    expect(p.has()).toEqual(["lions", 200]);
  });

  it("may get in just before it: then nothing went out, and nothing is lost", () => {
    const { auction, live } = server({});
    const hand = add(auction.rules, live(), emptyHand(live()), bid("lions", 200), 0) as Hand;
    expect(answered(live(), { ...hand, sent: live().rev }, "busy")).toEqual(hand);
  });
});

describe("felt without looking", () => {
  it("tells a bid from a phone, and what the clock or another screen did with the player", async () => {
    const p = phone();
    await p.other(bid("bears", 200), p.owner("bears"));
    expect(p.felt()).toBe("two");
    await p.other({ type: "sell" });
    expect(p.felt()).toBe("sold");
    await p.other({ type: "next", player_id: "p2" });
    expect(p.felt()).toBe("two");
    await p.other({ type: "unsold" });
    expect(p.felt()).toBe("dot");
    const before = p.now().cue;
    // Placed by hand from the page's own sheet.
    await p.other({ type: "assign", player_id: "p3", team_id: "lions", price: 100 });
    expect(p.now().cue).toBe(before);
  });
});

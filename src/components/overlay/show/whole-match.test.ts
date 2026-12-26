/**
 * Whole matches on a stream that runs by itself. The terms of the show are
 * asked after every step (`__fixtures__/broadcast.ts`); here are the matches.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { DEFAULT_AUTO_RULES, isReplayRule, manualAutoRules, type OverlayCommandInput } from "~/lib/overlay-state";
import { AUTO_RULE_IDS, type AutoRuleId } from "../auto-graphics";
import { anyMatch, Broadcast, dice, t20, usual, type Dice } from "./__fixtures__/broadcast";
import { RealMatch, type MatchRow } from "./__fixtures__/real-match";

let long: MatchRow[] = [];
const short: MatchRow[][] = [];
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  long = await t20();
  const d = dice(7);
  for (let i = 0; i < 16; i += 1) short.push(await anyMatch(d, d.of([2, 3, 5, 8])));
}, 60_000);
afterAll(() => void vi.useRealTimers());

const afterOver = (innings: number, n: number) => ({ state }: Broadcast) =>
  state.innings_number === innings && (state.total_balls ?? 0) >= n * 6;
const strap = (id: string, durationMs: number): OverlayCommandInput => ({
  type: "SHOW_STRAP",
  strap: { id, type: "custom", title: "Hello", durationMs },
});

/** What is seen in the seconds from now on. */
function seen(b: Broadcast, seconds: number) {
  const before = b.changes.length;
  const now = b.page.words;
  b.wait(seconds);
  return [now, ...b.changes.slice(before).map((line) => line.split(" ").slice(2).join(" "))];
}

describe("a T20 with nobody at the keys", () => {
  it("shows something in every pause, and the camera in between", () => {
    const b = new Broadcast(long);
    b.play(afterOver(1, 5));
    expect(seen(b, 19)).toEqual(["strap:over_end", "view:2", ""]);
    b.play(afterOver(1, 6));
    expect(seen(b, 19)).toEqual(["strap:over_end", "view:17", ""]);
    b.play(({ state }) => state.innings_number === 2);
    expect(seen(b, 70)).toEqual(["", "view:14", "view:2", "view:3", "strap:target"]);
    b.play();
    b.wait(1200);

    const times = (words: string) => b.changes.filter((line) => line.endsWith(` ${words}`)).length;
    expect(["view:14", "card:result", "view:29", "sting:hat_trick"].map(times)).toEqual([1, 1, 1, 1]);
    // The undone one too: it was a wicket when it came.
    expect(times("sting:wicket")).toBe(5);
    // Every over but the last of each innings, and one that ended with a wicket.
    expect(times("strap:over_end")).toBe(37);
    // It is asked a few times a row, not for ever.
    expect(b.pages[0]!.terms.runs).toBeLessThan(long.length * 5);
  });

  it("runs behind with the score, and is the same", () => {
    const [plain, delayed] = [0, 30_000].map((delayMs) => {
      const b = new Broadcast(long, undefined, delayMs);
      b.play();
      b.wait(1200);
      return b.changes;
    });
    expect(delayed).toEqual(plain);
  });

  it("shows nothing when every rule is off, and never what one says is off", () => {
    const quiet = new Broadcast(long, manualAutoRules());
    quiet.play();
    quiet.wait(1200);
    expect(quiet.changes).toEqual([]);

    // Each rule alone has its graphics; `Broadcast` asks whose they are.
    const rare: AutoRuleId[] = ["bowler_milestone"];
    for (const id of AUTO_RULE_IDS.filter((id) => !isReplayRule(id))) {
      const b = new Broadcast(long, { ...manualAutoRules(), [id]: DEFAULT_AUTO_RULES[id]! });
      b.play();
      b.wait(1200);
      expect(b.changes.length > 0, id).toBe(!rare.includes(id));
      const all = new Broadcast(long, { ...DEFAULT_AUTO_RULES, [id]: { on: false, seconds: 8 } });
      all.play();
    }
  });
});

describe("a page that is opened in the middle", () => {
  it("joins the turn that is on, in every phase", () => {
    const b = new Broadcast(long);
    const join = () => expect(b.open().words, b.pages[0]!.terms.last).toBe(b.page.words);
    b.wait(30);
    join();
    b.next(300);
    b.wait(30);
    join();
    b.play(afterOver(1, 5));
    b.wait(10);
    expect(b.page.words).toBe("view:2");
    join();
    b.play(({ state }) => state.innings_number === 2);
    for (let i = 0; i < 12; i += 1) {
      b.wait(21);
      join();
    }
    b.play(({ state }) => state.status === "completed");
    b.wait(20);
    expect(b.page.words).toBe("card:result");
    for (let i = 0; i < 12; i += 1) {
      b.wait(21);
      join();
    }
    b.play();
    b.wait(1200);
  });
});

describe("a phone that was without a signal", () => {
  it("sends nine balls at once: the most telling is seen, and nothing runs behind", () => {
    const b = new Broadcast(long);
    // The hat-trick is among them.
    b.play(({ state }) => state.innings_number === 1 && (state.total_balls ?? 0) >= 45);
    const before = b.changes.length;
    for (let i = 0; i < 15; i += 1) b.next(0.2);
    b.wait(25);
    const words = b.changes.slice(before).map((line) => line.split(" ").slice(2).join(" "));
    expect(words.filter((w) => w.startsWith("sting:")).length).toBeLessThanOrEqual(3);
    expect(words).toContain("sting:wicket");
    expect(words.at(-1)).toBe("");
  });
});

describe("a last batter alone", () => {
  it("bats on, and the show knows that nobody is missing", async () => {
    const m = new RealMatch(5, { wickets_per_innings: 10 });
    await m.scheduled();
    await m.toss();
    await m.batters();
    await m.alone();
    await m.bowler(0);
    for (let n = 0; n < 6; n += 1) await m.ball({ runs: n % 2 });
    const b = new Broadcast(m.rows);
    b.play();
    expect(b.page.words).toBe("strap:over_end");
    b.wait(400);
  });
});

describe("a producer at the keys", () => {
  it("takes over at any moment, and gives back", () => {
    const b = new Broadcast(long);
    b.play(afterOver(1, 3));
    b.send({ type: "SHOW_CARD", card: "scorecard", durationMs: 40_000 });
    b.play(afterOver(1, 5));
    b.send(strap("a", 6_000));
    // The card waits a moment for the producer's line.
    expect(seen(b, 19)).toEqual(["strap:custom", "view:2", ""]);
    b.play(({ state }) => state.innings_number === 2);
    b.wait(20);
    expect(b.page.words).toBe("view:14");
    b.send(strap("b", -1));
    expect(seen(b, 100)).toEqual(["strap:custom"]);
    b.send({ type: "HIDE_STRAP" });
    // The round goes on where it would be.
    expect(seen(b, 40)).toEqual(["", "view:45", "view:20", "strap:target"]);
    b.wait(25);
    expect(b.page.words).toBe("view:43");
    b.send({ type: "PANIC_CLEAR" });
    expect(seen(b, 25)).toEqual(["", "view:47", "strap:target"]);
    b.send({ type: "PANIC_CLEAR" });
    expect(seen(b, 200)).toEqual([""]);
    b.play();
    b.wait(1200);
  });
});

// ---- any match, any pace, any producer -------------------------------------------

/** Balls come by themselves, in a bunch, or after a long wait. */
const anyPace = (d: Dice) => (b: Broadcast) =>
  d.chance(0.12) ? d.between(0.1, 3) : d.chance(0.12) ? d.between(60, 700) : usual(b) * d.between(0.3, 1.8);

function anyCommand(d: Dice, n: number): OverlayCommandInput {
  const id = `c${n}`;
  const stays = d.chance(0.3);
  return d.of<OverlayCommandInput>([
    { type: "SHOW_CARD", card: d.of(["scorecard", "toss", "result", "partnership"]), ...(!stays && { durationMs: d.between(3, 40) * 1000 }) },
    { type: "SET_BROADCAST_VIEW", broadcastView: d.of(["2", "16", "20", "22", "29"]), ...(!stays && { durationMs: d.between(3, 40) * 1000 }) },
    strap(id, stays ? -1 : Math.round(d.between(3, 20)) * 1000),
    { type: "SHOW_STRAP", strap: { id, type: d.of(["drinks", "rain_delay", "partnership"]), title: "", durationMs: stays ? -1 : 9_000 } },
    { type: "TRIGGER_STING", stingType: d.of(["four", "six", "wicket", "milestone"]), id },
    { type: "SET_HOLD", hold: d.of(["card", "clean"]) },
    ...OFF,
    ...OFF,
  ]);
}
const OFF: readonly OverlayCommandInput[] = [
  { type: "HIDE_CARD" },
  { type: "HIDE_STRAP" },
  { type: "SET_BROADCAST_VIEW", broadcastView: null },
  { type: "PANIC_CLEAR" },
];

describe("any match", () => {
  it("keeps to the terms, whatever the pace and whoever is at the keys", () => {
    for (let seed = 1; seed <= 240; seed += 1) {
      const d = dice(seed);
      const rows = d.of(short);
      const rules = Object.fromEntries(
        Object.entries(DEFAULT_AUTO_RULES).map(([id, rule]) => [id, { on: rule.on && !d.chance(0.1), seconds: d.chance(0.8) ? rule.seconds : Math.round(d.between(4, 20)) }]),
      );
      const b = new Broadcast(rows, d.chance(0.4) ? rules : undefined, d.chance(0.2) ? 20_000 : 0);
      const pace = anyPace(d);
      const producer = d.chance(0.6);
      try {
        for (let n = 0; b.left > 0; n += 1) {
          b.next(pace(b));
          if (producer && d.chance(0.12)) {
            b.wait(d.between(0, 12));
            b.send(anyCommand(d, n));
            if (d.chance(0.4)) b.wait(d.between(0, 30));
          }
          if (b.pages.length < 4 && d.chance(0.05)) b.open();
        }
        b.wait(1300);
      } catch (error) {
        throw new Error(`match ${seed}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // Some seconds, and more beside the whole suite.
  }, 60_000);
});

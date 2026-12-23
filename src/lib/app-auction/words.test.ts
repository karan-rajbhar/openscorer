import { describe, expect, it } from "vitest";
import { amountOf, amountOnKey, countsOf, lastSaid, noticeOf, offered, priceOf, purseSaid, reachSaid, typedWrong, upNote } from "../../../mobile/src/auction/words";
import { defaultRules, standingOf } from "~/lib/auction/rules";
import type { AuctionSummary } from "~/lib/auction/summary";
import type { LiveLot, PoolPlayer } from "~/lib/auction/types";

const points = { unit: "points", currency: "" } as const;
const money = { unit: "money", currency: "₹" } as const;
const counts = (sold: number, waiting: number, unsold: number) => ({ sold, waiting: Array(waiting).fill({}), unsold: Array(unsold).fill({}) }) as unknown as AuctionSummary;

describe("the player auction in words", () => {
  it("counts who is taken, to come and unsold", () => {
    expect(countsOf(counts(12, 30, 2), "live")).toBe("12 taken · 30 to come · 2 unsold");
    expect(countsOf(counts(0, 30, 0), "live")).toBe("0 taken · 30 to come");
    expect(countsOf(counts(0, 42, 0), "setup")).toBe("42 to come");
    expect(countsOf(counts(40, 3, 0), "finished")).toBe("40 taken · 3 not called");
    expect(countsOf(counts(0, 0, 0), "setup")).toBe("No players yet");
  });

  it("says what became of the last player", () => {
    const last = { seq: 1, player_id: "p", name: "Asha Rao", outcome: "sold" as const, team_id: "a", price: 1200, at: "" };
    const teams = [{ id: "a", name: "Lions" }];
    expect(lastSaid(last, teams, points)).toBe("Asha Rao went to Lions for 1,200\u00a0pts");
    expect(lastSaid({ ...last, price: 0 }, teams, points)).toBe("Asha Rao went to Lions");
    expect(lastSaid({ ...last, team_id: "gone" }, teams, points)).toBe("Asha Rao went to a team for 1,200\u00a0pts");
    expect(lastSaid({ ...last, outcome: "unsold", team_id: null, price: null }, teams, points)).toBe("Asha Rao went unsold");
    expect([priceOf({ price: 1200 }, points), priceOf({ price: 0 }, points)]).toEqual(["1,200 pts", "Placed"]);
  });

  it("writes an amount so that no line ends in it, and short on a key", () => {
    expect([amountOf(12_500, points), amountOf(2_000_000, money)]).toEqual(["12,500\u00a0pts", "₹20\u00a0L"]);
    expect([12_500, 125_000].map((n) => amountOnKey(n, points))).toEqual(["12,500", "1,25,000"]);
    expect([25_000, 9_750_000].map((n) => amountOnKey(n, money))).toEqual(["₹25,000", "₹97.5\u00a0L"]);
    expect([12_250_000, 12_275_000].map((n) => amountOnKey(n, money))).toEqual(["₹1,22,50,000", "₹1,22,75,000"]);
  });
});

describe("who is up, and what a team has", () => {
  const rules = { ...defaultRules(), categories: [{ id: "m", name: "Marquee", base_price: 5_000, max_per_team: 2 }] };

  it("says what a player is, by the group they came up in", () => {
    const player = { role: "all_rounder", batting_hand: null, bowling_style: null, category_id: null } as PoolPlayer;
    expect(upNote({ reoffer: false, category_id: "m" }, player, rules)).toBe("All-rounder · Marquee");
    expect(upNote({ reoffer: true, category_id: null }, player, rules)).toBe("All-rounder · Unsold before");
    // No longer in the list.
    expect(upNote({ reoffer: false, category_id: "m" }, null, rules)).toBe("Marquee");
    expect(upNote({ reoffer: false, category_id: null }, null, rules)).toBe("");
  });

  it("says what is left and what a team can go to", () => {
    const has = (spent: number, count: number) => { const s = standingOf(rules, { spent, count }); return [purseSaid(s, rules), reachSaid(s, rules)]; };
    expect(has(38_000, 5)).toEqual(["62,000\u00a0pts left · 5 of 15 players", "Up to 57,000\u00a0pts for one player"]);
    expect(has(98_000, 15)).toEqual(["2,000\u00a0pts left · 15 of 15 players", "Squad full"]);
    // All that is left is kept for the players still needed.
    expect(has(99_000, 9)).toEqual(["1,000\u00a0pts left · 9 of 15 players", "Cannot bid any more"]);
  });

  it("says of who holds the bid how far they can go too", () => {
    expect(reachSaid(standingOf(rules, { spent: 38_000, count: 5 }), rules, true)).toBe("Holds the bid · up to 57,000\u00a0pts");
  });
});

describe("what to choose a bid from", () => {
  const rules = defaultRules();
  const lot = (amount: number | null) => ({ base: 1_000, amount }) as LiveLot;

  it("is the next step and three jumps, by the site's own sums", () => {
    expect(offered(rules, lot(null), null)).toEqual({ least: 1_000, amounts: [1_000, 1_500, 2_000, 3_000], chosen: 1_000, other: null });
    expect(offered(rules, lot(9_500), null).amounts).toEqual([10_000, 11_000, 12_000, 14_000]);
  });

  it("offers nothing that the team cannot pay", () => {
    expect(offered(rules, lot(1_000), null, 2_000).amounts).toEqual([1_500, 2_000]);
    expect(offered(rules, lot(1_000), null, 1_200).amounts).toEqual([]);
  });

  it("knows an amount that is none of them, until the price has passed it", () => {
    expect(offered(rules, lot(1_000), 5_250)).toMatchObject({ chosen: 5_250, other: 5_250 });
    expect(offered(rules, lot(1_000), 2_000)).toMatchObject({ chosen: 2_000, other: null });
    expect(offered(rules, lot(6_000), 5_250)).toMatchObject({ chosen: 6_500, other: null });
  });

  it("says what is wrong with one that is typed, once there is one", () => {
    const wrong = (text: string, most?: number) => typedWrong(text, 1_500, most, points);
    expect([wrong(""), wrong("1500"), wrong("2,000"), wrong("3k", 3_000)]).toEqual([null, null, null, null]);
    expect(wrong("12.5")).toBe("Enter a whole amount");
    expect(wrong("0")).toBe("Enter a whole amount");
    expect(wrong("99999999999999")).toBe("Enter a whole amount");
    expect(wrong("1000")).toBe("The next bid is at least 1,500\u00a0pts");
    expect(wrong("3001", 3_000)).toBe("The most you can bid is 3,000\u00a0pts");
  });
});

describe("a tap that was refused", () => {
  it("never asks for the page to be loaded again, which an app cannot do", () => {
    const said = (code: string) => noticeOf({ tone: "error", text: "Reload the page to carry on", code })?.text;
    for (const code of ["unsupported_version", "invalid_command", "unreadable"]) expect(said(code)).toBe("This app is too old for the auction. Update it, or use the website");
    const squadFull = { tone: "error" as const, text: "This team's squad is full", code: "squad_full" };
    expect(noticeOf(squadFull)).toBe(squadFull);
    const slow = { tone: "slow" as const, text: "Still sending" };
    expect(noticeOf(slow)).toBe(slow);
    expect(noticeOf(null)).toBeNull();
  });
});

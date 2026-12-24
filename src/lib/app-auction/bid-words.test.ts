// @vitest-environment node
import { describe, expect, it } from "vitest";
import { barOf, feltOf, inPlaceOf, standsOf, stillChosen, tapSaid, whole, type AtBar, type Sent } from "../../../mobile/src/auction/bid-words";
import { auctionData, lot, sale, team, type FixtureOptions } from "~/components/auction/__fixtures__/auction";
import type { LiveLast, LiveLot } from "~/lib/auction/types";

/** Lions ("ta") are theirs. Each team has 10,000 pts for 2 to 4 players, from 200 pts on, in steps of 100. */
const at = (options: FixtureOptions = {}, over: Partial<AtBar> = {}): AtBar => {
  const { auction, live } = auctionData({ ...options, rules: { owner_bidding: true, ...options.rules } });
  return { rules: auction!.rules, teams: auction!.teams, live: live!, mine: ["ta"], line: "good", up: false, sending: null, chosen: null, done: null, ...over };
};
const plain = (text: string) => text.replace(/\u00a0/g, " ");
/** What stands there: the large line with its tone, the small one, and what is on the key. */
const read = (options?: FixtureOptions, over?: Partial<AtBar>) => {
  const { says, tone, small, keys } = barOf(at(options, over));
  return [plain(whole(says)), tone, small.map(plain).join(" / "), keys.map((k) => plain(k.says)).join(" / ")];
};
/** What a tap would send. */
const bids = (options?: FixtureOptions, over?: Partial<AtBar>) => barOf(at(options, over)).keys.map((k) => k.bid);

/** The bids for the player who is up, oldest first. */
const bidding = (...recent: LiveLot["recent"]) => lot({ recent, bids: recent.length, ...recent.at(-1) });
const by = (team_id: string, amount: number) => ({ team_id, amount });
const theirs = bidding(by("tb", 2_000));
const mine = bidding(by("tb", 2_000), by("ta", 2_100));
const passed = bidding(by("ta", 2_000), by("tb", 2_100));
const sold = (team_id: string | null, price: number | null, over: Partial<LiveLast> = {}): LiveLast => ({ seq: 1, player_id: "p1", name: "Asha Rao", outcome: team_id ? "sold" : "unsold", team_id, price, at: "2026-12-16T10:05:00.000Z", ...over });
/** A bid of theirs that has not been answered. */
const sending = { team_id: "ta", amount: 2_100 };
const PURSE = "10,000 pts left · up to 9,800 for one player · 0 of 4";

describe("the owner's bar, state by state", () => {
  it("no signal: call it out, and what was seen last", () => {
    expect(read({ lot: theirs }, { line: "none" })).toEqual(["No signal. Call your bid out.", "off", "Last seen: 2,000 pts · Tigers", "No signal"]);
    expect(read({ lot: mine }, { line: "none" })[2]).toBe("Last seen: 2,100 pts · yours");
    expect(read({ lot: lot() }, { line: "none" })[2]).toBe("Last seen: no bid yet");
    expect(read({ last: sold("tb", 2_000) }, { line: "none" })[2]).toBe("Last seen: Asha Rao went to Tigers for 2,000 pts");
    expect(bids({ lot: theirs }, { line: "none" })).toEqual([null]);
  });

  it("paused", () => {
    const paused = { status: "paused" } as const;
    expect(read({ ...paused, lot: theirs })).toEqual(["Paused. It goes on when the auctioneer says so.", null, "2,000 pts · Tigers", "Paused"]);
    expect(read({ ...paused, lot: lot() })[2]).toBe("No bid yet");
    expect(read(paused)[2]).toBe(PURSE);
    expect(bids({ ...paused, lot: theirs })).toEqual([null]);
  });

  it("nobody up: what became of the last one, and what is left", () => {
    const sales = [sale("p1", "Asha Rao", "ta", 2_000)];
    expect(read({ last: sold("ta", 2_000), sales, lot: null })).toEqual(["You won Asha Rao for 2,000 pts", "good", "8,000 pts left · up to 8,000 for one player · 1 of 4", "The first player is coming"]);
    expect(read({ last: sold("tb", 2_000) }).slice(0, 3)).toEqual(["Asha Rao went to Tigers for 2,000 pts", null, PURSE]);
    expect(read({ last: sold(null, null) })[0]).toBe("Asha Rao went unsold");
    // Placed by the organiser, without a bid.
    expect(read({ last: sold("ta", 0) }).slice(0, 2)).toEqual(["Asha Rao is in your team", "good"]);
    expect(read()).toEqual(["The bidding has begun", null, PURSE, "The first player is coming"]);
    const started = at();
    expect(barOf({ ...started, live: { ...started.live, lots: 3 } }).keys[0]).toMatchObject({ says: "The next player is coming", bid: null });
    expect(read({}, { done: "Everybody has come up" })[3]).toBe("Everybody has come up");
  });

  it("on its way", () => {
    expect(read({ lot: theirs }, { sending })).toEqual(["2,000 pts · Tigers", null, PURSE, "Sending 2,100 pts"]);
    expect(bids({ lot: theirs }, { sending })).toEqual([null]);
  });

  it("theirs", () => {
    expect(read({ lot: mine })).toEqual(["Yours at 2,100 pts", "good", "Sold now: 7,900 left, 1 of 4", "You hold the bid"]);
    expect(barOf(at({ lot: mine })).keys[0]).toMatchObject({ look: "yours", bid: null });
  });

  it("the clock at zero", () => {
    expect(read({ lot: theirs }, { up: true })).toEqual(["Time is up. The auctioneer decides.", null, "2,000 pts · Tigers", "Time is up"]);
    expect(read({ lot: lot() }, { up: true })[2]).toBe("No bid yet");
    // There it sells by itself.
    expect(read({ lot: theirs, rules: { auto_close: true, timer_seconds: 20 } }, { up: true })[0]).toBe("Time is up.");
  });

  it("they may not: the reason on the key, and how far they can go", () => {
    const poor = { sales: [sale("p3", "Chetan Shah", "ta", 7_700)] };
    expect(read({ ...poor, lot: bidding(by("tb", 2_300)) })).toEqual(["2,300 pts · Tigers", null, "The most you can bid is 2,300 pts", "Not enough left"]);
    // 200 has to stay for the second player they need.
    expect(read({ lot: bidding(by("tb", 9_800)) }).slice(2)).toEqual(["The most you can bid is 9,800 pts", "Must keep the rest for its squad"]);
    const full = { sales: ["a", "b", "c", "d"].map((id) => sale(id, id, "ta", 100)) };
    expect(read({ ...full, lot: theirs }).slice(2)).toEqual(["9,600 pts left · squad full · 4 of 4", "Squad full"]);
    const groups = { rules: { categories: [{ id: "bat", name: "Batters", base_price: 200, max_per_team: 1 }] }, sales: [{ ...sale("a", "a", "ta", 100), category_id: "bat" }] };
    expect(read({ ...groups, lot: { ...theirs, category_id: "bat" } }).slice(2)).toEqual(["You have 1 of 1 from Batters", "Category limit reached"]);
    expect(bids({ ...full, lot: theirs })).toEqual([null]);
  });

  it("somebody went past them", () => {
    expect(read({ lot: passed })).toEqual(["Outbid by Tigers: 2,100 pts", "warn", PURSE, "Bid 2,200 pts"]);
    expect(bids({ lot: passed })).toEqual([2_200]);
  });

  it("somebody else holds it", () => {
    expect(read({ lot: theirs })).toEqual(["2,000 pts · Tigers", null, PURSE, "Bid 2,100 pts"]);
    expect(bids({ lot: theirs })).toEqual([2_100]);
  });

  it("no bid yet", () => {
    expect(read({ lot: lot() })).toEqual(["Opens at 200 pts", null, PURSE, "Bid 200 pts"]);
    expect(barOf(at({ lot: lot() })).keys).toEqual([{ team_id: "ta", team: null, says: "Bid 200\u00a0pts", bid: 200, look: "go" }]);
  });
});

describe("when two are true, the first counts", () => {
  const large = (options: FixtureOptions, over?: Partial<AtBar>) => {
    const [says, , , key] = read(options, over);
    return [says, key];
  };

  it("no signal before all else", () => {
    for (const lot of [mine, passed, null]) expect(large({ status: "paused", lot }, { line: "none", up: true })).toEqual(["No signal. Call your bid out.", "No signal"]);
  });

  it("a pause before a bid of theirs, on its way or standing", () => {
    expect(large({ status: "paused", lot: mine })[0]).toMatch(/^Paused/);
    expect(large({ status: "paused", lot: theirs }, { sending })[1]).toBe("Paused");
  });

  it("what the server says is theirs, before the answer to their tap and before the clock", () => {
    const over = { up: true, sending };
    expect(large({ lot: mine }, over)).toEqual(["Yours at 2,100 pts", "You hold the bid"]);
  });

  it("a bid on its way before the clock, as it may have come in time", () => {
    expect(large({ lot: theirs }, { up: true, sending })[1]).toBe("Sending 2,100 pts");
  });

  it("the clock before what they may bid, and before who went past them", () => {
    const poor = { sales: [sale("p3", "Chetan Shah", "ta", 9_000)], lot: passed };
    expect(large(poor, { up: true })).toEqual(["Time is up. The auctioneer decides.", "Time is up"]);
    // Out of reach, they still see who has gone past them.
    expect(large(poor)).toEqual(["Outbid by Tigers: 2,100 pts", "Not enough left"]);
  });

  it("while it reconnects the key stays on, the price is grey and its clock does not count", () => {
    expect(read({ lot: passed }, { line: "old", up: true })).toEqual(["Outbid by Tigers: 2,100 pts", "off", PURSE, "Bid 2,200 pts"]);
    expect(bids({ lot: passed }, { line: "old", up: true })).toEqual([2_200]);
    expect(read({ lot: mine }, { line: "old" }).slice(0, 2)).toEqual(["Yours at 2,100 pts", "off"]);
    // Beside the name stand no seconds then, but the word. Between two players there is no name.
    expect(read({ last: sold("tb", 2_000) }, { line: "old" }).slice(0, 3)).toEqual(["Asha Rao went to Tigers for 2,000 pts", "off", "Reconnecting"]);
  });
});

describe("one person with two teams", () => {
  const teams = [team("ta", "Lions", "owner-a"), team("tb", "Tigers"), team("tc", "Bears", "owner-a")];
  const both = { mine: ["ta", "tc"] };

  it("has a key for each, and reads which one holds the bid", () => {
    const bar = barOf(at({ teams, lot: mine }, both));
    expect(plain(whole(bar.says))).toBe("Yours at 2,100 pts · Lions");
    expect(bar.small.map(plain)).toEqual(["LIO · Sold now: 7,900 left, 1 of 4", "BEA · 10,000 left · up to 9,800 · 0 of 4"]);
    expect(bar.keys.map((k) => [k.team, plain(k.says), k.bid])).toEqual([["Lions", "You hold the bid", null], ["Bears", "Bid 2,200", 2_200]]);
  });

  it("sends one bid at a time", () => {
    const { keys } = barOf(at({ teams, lot: theirs }, { ...both, sending: { ...sending, team_id: "tc" } }));
    expect(keys.map((k) => [plain(k.says), k.bid, k.look])).toEqual([["Bid 2,100", null, "off"], ["Sending 2,100 pts", null, "sending"]]);
  });

  it("is told which of them won", () => {
    expect(read({ teams, last: sold("tc", 2_000) }, both)[0]).toBe("You won Asha Rao for 2,000 pts · Bears");
  });
});

describe("where the auctioneer takes the bids", () => {
  const called = { rules: { owner_bidding: false } };

  it("has no key, but the next price, how far they can go, and what is left", () => {
    expect(read({ ...called, lot: theirs })).toEqual(["2,000 pts · Tigers", null, "Next is 2,100 pts. You can go to 9,800. Call it out. / 10,000 pts left · 0 of 4", ""]);
    expect(read({ ...called, lot: bidding(by("tb", 9_800)) })[2]).toBe("Next is 9,900 pts. The most you can bid is 9,800 pts / 10,000 pts left · 0 of 4");
  });

  it("says all else as with a key", () => {
    expect(read({ ...called, lot: mine }).slice(0, 3)).toEqual(["Yours at 2,100 pts", "good", "Sold now: 7,900 left, 1 of 4"]);
    expect(read({ ...called, lot: passed }).slice(0, 2)).toEqual(["Outbid by Tigers: 2,100 pts", "warn"]);
    expect(read({ ...called, lot: theirs }, { line: "none" })[0]).toBe("No signal. Call your bid out.");
  });
});

it("money in lakhs, whole and on one line", () => {
  const money: FixtureOptions = { rules: { unit: "money", currency: "₹", purse: 10_000_000, base_price: 100_000, increments: [{ from: 0, step: 50_000 }] } };
  const bar = barOf(at({ ...money, lot: { ...bidding(by("tb", 2_050_000)), base: 100_000 } }));
  expect(bar.says).toEqual({ before: "", price: "₹20.5\u00a0L", after: "· Tigers" });
  expect(bar.small).toEqual(["₹1\u00a0Cr left · up to ₹99\u00a0L for one player · 0 of 4"]);
  expect(bar.keys[0]!.says).toBe("Bid ₹21\u00a0L");
});

it("who only follows reads the price and whose it is", () => {
  const { rules, teams } = at();
  const stands = (l: LiveLot) => plain(whole(standsOf(l, { rules, teams, mine: [] }).says));
  expect([stands(lot()), stands(theirs), stands(passed)]).toEqual(["Opens at 200 pts", "2,000 pts · Tigers", "2,100 pts · Tigers"]);
});

describe("an amount set beside the key", () => {
  const { rules } = at();
  const jump = { seq: 1, amount: 2_500 };

  it("is what the key bids", () => {
    expect(read({ lot: theirs }, { chosen: 2_500 })[3]).toBe("Bid 2,500 pts");
    expect(bids({ lot: theirs }, { chosen: 2_500 })).toEqual([2_500]);
  });

  it("holds until the price has passed it, or the player is another", () => {
    expect(stillChosen(jump, theirs, rules)).toBe(2_500);
    expect(stillChosen(jump, bidding(by("tb", 2_400)), rules)).toBe(2_500);
    expect(stillChosen(jump, bidding(by("tb", 2_500)), rules)).toBeNull();
    expect(stillChosen(jump, { ...theirs, seq: 2 }, rules)).toBeNull();
    expect(stillChosen(jump, null, rules)).toBeNull();
    expect(stillChosen(null, theirs, rules)).toBeNull();
  });

  it("can be set while there is something to bid", () => {
    const may = (options: FixtureOptions, over?: Partial<AtBar>) => barOf(at(options, over)).choose;
    expect([may({ lot: theirs }), may({ lot: lot() }), may({ lot: passed }), may({ lot: theirs }, { line: "old" })]).toEqual([true, true, true, true]);
    expect([may({ lot: mine }), may({ lot: null }), may({ lot: theirs, status: "paused" }), may({ lot: theirs }, { line: "none" }), may({ lot: theirs }, { up: true })]).toEqual([false, false, false, false, false]);
    expect(may({ lot: theirs }, { sending })).toBe(false);
    // Their other team can still go on.
    expect(may({ lot: mine }, { mine: ["ta", "tb"] })).toBe(true);
  });

  it("is refused by the site's own rules when it is too much", () => {
    expect(read({ lot: theirs }, { chosen: 9_900 }).slice(2)).toEqual(["The most you can bid is 9,800 pts", "Must keep the rest for its squad"]);
  });
});

describe("what became of the last tap", () => {
  const { rules, teams } = at();
  const sent: Sent = { seq: 1, team_id: "ta", amount: 2_100, bids: 1, rev: 7 };
  const said = (over: Partial<Parameters<typeof tapSaid>[0]>) => {
    const is = tapSaid({ rules, teams, missed: null, sending: false, sent, notice: null, lot: theirs, ...over });
    return is && [plain(is.text), is.brief];
  };
  const refused = (code: string, text = "The server's own words") => ({ tone: "error" as const, code, text });

  it("refused: the server's words, or who was quicker as soon as the new price is there", () => {
    const lost = bidding(by("tb", 2_000), by("tc", 2_100), by("tb", 2_200));
    expect(said({ notice: refused("stale") })).toEqual(["The server's own words", true]);
    // Known without an answer, and it stays with who took the place of theirs.
    for (const notice of [null, refused("stale"), refused("no_connection")]) expect(said({ notice, lot: lost })).toEqual(["another team were quicker", true]);
    expect(said({ lot: bidding(by("tb", 2_000), by("tb", 2_100)) })).toEqual(["Tigers were quicker", true]);
    // They had jumped further than whoever was quicker.
    expect(said({ sent: { ...sent, amount: 3_000 }, lot: bidding(by("tb", 2_000), by("tb", 2_100)) })).toEqual(["Tigers were quicker", true]);
    // The clock, or their purse: that is a reason of its own.
    expect(said({ notice: refused("bidding_closed"), lot: lost })).toEqual(["The server's own words", true]);
  });

  it("no answer: nobody knows, until the price shows that it has counted", () => {
    expect(said({ notice: refused("no_connection") })).toEqual(["It is not known whether your bid arrived. Look at the price, or call it out.", false]);
    expect(said({ sent: null, notice: refused("no_connection"), lot: passed })).toBeNull();
  });

  it("says nothing of a refusal or a slow signal once it is theirs", () => {
    for (const notice of [refused("stale"), refused("no_connection"), { tone: "slow" as const, text: "" }]) expect(said({ notice, sending: true, lot: mine })).toBeNull();
  });

  it("of a bid for their second team, while the first one holds the player", () => {
    const second = { sent: { ...sent, team_id: "tc" }, lot: bidding(by("ta", 2_000)) };
    expect(said({ ...second, notice: refused("stale") })).toEqual(["The server's own words", true]);
    expect(said({ ...second, notice: refused("no_connection") })![0]).toMatch(/^It is not known/);
    expect(said({ ...second, notice: { tone: "slow", text: "" }, sending: true })![0]).toMatch(/^Weak signal/);
    expect(said({ ...second, notice: refused("stale"), lot: bidding(by("ta", 2_000), by("tc", 2_100)) })).toBeNull();
  });

  it("slow: it counts once, and only while it is on its way", () => {
    const notice = { tone: "slow" as const, text: "One moment" };
    expect(said({ notice, sending: true })).toEqual(["Weak signal, still sending. It counts once.", false]);
    // Not theirs is on its way, but what this phone sent by itself: the tap was dropped.
    expect(said({ notice })).toEqual(["One moment", true]);
  });

  it("a tap on a key that had just changed", () => {
    expect(said({ missed: 2_200, notice: refused("stale") })).toEqual(["Now 2,200 pts. Tap again", false]);
  });

  it("knows the bid that took the place of theirs, also behind some more", () => {
    const seven = Array.from({ length: 7 }, (_, i) => by(i % 2 ? "ta" : "tb", 2_100 + 100 * i));
    expect(inPlaceOf(sent, mine)).toEqual(by("ta", 2_100));
    expect(inPlaceOf(sent, bidding(by("tb", 2_000), by("tc", 2_100), by("ta", 2_200)))).toEqual(by("tc", 2_100));
    // The state keeps six.
    expect(inPlaceOf(sent, { ...bidding(...seven.slice(0, 6)), bids: 7 })).toEqual(seven[0]);
    expect(inPlaceOf(sent, { ...bidding(...seven.slice(1)), bids: 8 })).toBeUndefined();
    for (const other of [theirs, { ...mine, seq: 2 }, null]) expect(inPlaceOf(sent, other)).toBeUndefined();
    expect(inPlaceOf(null, mine)).toBeUndefined();
  });
});

describe("what the hand is told", () => {
  const heard = (lot: LiveLot | null, last: LiveLast | null = null) => ({ lot, last });
  const nobody = new Set<string>();
  const felt = (before: ReturnType<typeof heard>, now: ReturnType<typeof heard>, wanted = nobody, sent: Sent | null = null) => feltOf(before, now, ["ta"], wanted, sent);

  it("outbid, once each time", () => {
    const held = bidding(by("ta", 2_000));
    expect(felt(heard(held), heard(passed))).toBe("outbid");
    // A third team goes on: they are not in it any more.
    expect(felt(heard(passed), heard(bidding(by("ta", 2_000), by("tb", 2_100), by("tc", 2_200))))).toBeNull();
    expect(felt(heard(theirs), heard(bidding(by("tb", 2_000), by("tc", 2_100))))).toBeNull();
  });

  it("outbid too when their bid had counted and was passed before this phone heard of it", () => {
    expect(felt(heard(theirs), heard(bidding(by("tb", 2_000), by("ta", 2_100), by("tb", 2_200))))).toBe("outbid");
    expect(felt(heard(passed), heard(bidding(by("ta", 2_000), by("tb", 2_100), by("ta", 2_200), by("tb", 2_300))))).toBe("outbid");
  });

  it("what became of a bid still out: it counts, or somebody was quicker", () => {
    const sent: Sent = { seq: 1, team_id: "ta", amount: 2_100, bids: 1, rev: 7 };
    const after = (lot: LiveLot | null, of = sent) => felt(heard(theirs), heard(lot), nobody, of);
    expect(after(mine)).toBe("sent");
    expect(after(bidding(by("tb", 2_000), by("tc", 2_100)))).toBe("refused");
    // One thing at a time: it had counted, or they held it with their other team.
    expect(after(bidding(by("tb", 2_000), by("ta", 2_100), by("tb", 2_200)))).toBe("outbid");
    expect(felt(heard(bidding(by("ta", 2_000))), heard(passed), nobody, { ...sent, team_id: "tc" })).toBe("outbid");
    // That says nothing of it.
    for (const lot of [theirs, null]) expect(after(lot)).toBeNull();
  });

  it("nothing for a bid that was taken back", () => {
    expect(felt(heard(mine), heard(theirs))).toBeNull();
    expect(felt(heard(bidding(by("ta", 1_900), by("tb", 2_000), by("ta", 2_100))), heard(bidding(by("ta", 1_900), by("tb", 2_000))))).toBeNull();
    expect(felt(heard(passed), heard(bidding(by("ta", 2_000))))).toBeNull();
  });

  it("won, and nothing for what others win", () => {
    expect(felt(heard(mine), heard(null, sold("ta", 2_100)))).toBe("won");
    expect(felt(heard(null, sold("ta", 2_100)), heard(lot({ seq: 2 }), sold("ta", 2_100)))).toBeNull();
    expect(felt(heard(theirs), heard(null, sold("tb", 2_000)))).toBeNull();
    expect(felt(heard(theirs), heard(null, sold(null, null)))).toBeNull();
    // Taken back, and sold to them again.
    expect(felt(heard(mine), heard(null, sold("ta", 2_100, { at: "2026-12-16T10:09:00.000Z" })))).toBe("won");
  });

  it("somebody from their list is up: as they come up, and not again", () => {
    const wanted = new Set(["p1"]);
    expect(felt(heard(null), heard(lot()), wanted)).toBe("wanted");
    expect(felt(heard(lot()), heard(theirs), wanted)).toBeNull();
    expect(felt(heard(null), heard(lot({ player_id: "p2" })), wanted)).toBeNull();
  });
});

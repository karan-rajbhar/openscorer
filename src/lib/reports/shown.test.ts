import { afterEach, describe, expect, it, vi } from "vitest";
import type { ShownReport } from "./moderate";
import { aboutChild, actWords, doneOf, factsOf, noteOf, reasonsOf, timesOf, titleOf } from "./shown";
import { YOUR_OWN, reportNumber, reportPath } from "./words";

const at = "2026-12-24T10:00:00Z";
const report = (over: Partial<ShownReport> = {}): ShownReport => ({
  id: "team_t1", kind: "team", path: "/teams/t1", name: "Harbour XI", nameNow: "Harbour XI", picture: null, covered: [], hidden: null, back: false, due: null,
  times: 1, said: [], at, open: true, done: [], can: ["name", "fine"], maker: null, ...over,
});
const said = (...reasons: ShownReport["said"][number]["reason"][]) => reasons.map((reason) => ({ why: "other" as const, reason, text: null, at }));

describe("a report, as it reads", () => {
  it("says what it is and how often it was reported", () => {
    expect(factsOf(report())).toBe("Team, reported once");
    expect(factsOf(report({ kind: "match", times: 3, maker: "Asha Menon" }))).toBe("Match made by Asha Menon, reported 3 times");
  });

  it("gives each reason once, the most frequent first", () => {
    expect(reasonsOf(report({ said: said("rude", "not_real", "not_real") }))).toEqual(["Not real, or spam (2)", "Something rude or hateful"]);
  });

  it("goes by its name as it is now, and says when that was another", () => {
    const renamed = report({ nameNow: "Harbour Eleven" });
    expect(titleOf(renamed)).toBe("Harbour Eleven");
    expect(noteOf(renamed)).toBe('It was called "Harbour XI" when it was reported.');
    expect(noteOf(report())).toBeNull();
    // Never typed, as with some old matches.
    expect(titleOf(report({ kind: "match", name: "", nameNow: "" }))).toBe("Match");
  });

  it("of something that is gone can only be closed", () => {
    const gone = report({ nameNow: null, can: ["fine"] });
    expect(titleOf(gone)).toBe("Harbour XI");
    expect(noteOf(gone)).toBe("It is no longer here.");
    expect(actWords("fine", gone).label).toBe("Close the report");
    expect(actWords("fine", report()).label).toBe("Nothing wrong with it");
  });

  it("asks about the account by its name: whoever made it may not have put that there", () => {
    expect(actWords("account", report({ maker: "Asha Menon" })).ask).toBe("Block the account of Asha Menon?");
    expect(actWords("account", report({ kind: "player", nameNow: "Noel Dias" })).ask).toBe("Block the account of Noel Dias?");
    expect(actWords("account", report()).ask).toBe("Block the account that made it?");
    expect(actWords("name", report({ maker: "Asha Menon" })).ask).toBe("Take the name off?");
  });

  it("of one's own says why there is nothing to tap", () => {
    expect(noteOf(report({ can: [] }))).toBe(YOUR_OWN);
    expect(noteOf(report({ can: [], open: false }))).toBeNull();
  });

  it("says apart what is about a child, and has a number that can be said on the phone", () => {
    expect(aboutChild(report({ said: said("sexual", "rude") }))).toBe(false);
    expect(aboutChild(report({ said: said("sexual", "child") }))).toBe(true);
    const number = reportNumber(reportPath("team", "t1"));
    expect(number).toMatch(/^Report number [1-9]\d\d \d\d\d$/);
    // The same for whoever sent it and for whoever reads it, and another for each.
    expect(reportNumber(report().path)).toBe(number);
    const others = ["t2", "t3", "1t"].map((id) => reportNumber(reportPath("team", id)));
    expect(new Set([number, reportNumber(reportPath("club", "t1")), ...others]).size).toBe(5);
  });
});

describe("the time a report has", () => {
  afterEach(() => vi.useRealTimers());

  it("is said, and when it is over", () => {
    vi.useFakeTimers({ now: new Date("2026-12-24T11:59:00Z") });
    const due = "2026-12-24T12:00:00.000Z";
    expect(timesOf(report())).toEqual([]);
    expect(timesOf(report({ due }))).toEqual([{ words: "Deal with it by", at: due, late: false }]);
    vi.setSystemTime(new Date("2026-12-24T12:00:01Z"));
    expect(timesOf(report({ due }))).toEqual([{ words: "Overdue since", at: due, late: true }]);
  });

  it("is not over while the picture is hidden, and that stays so until somebody decides", () => {
    expect(timesOf(report({ hidden: at }))).toEqual([{ words: "Hidden since", at, after: "It stays hidden until you decide." }]);
    // What else is said about it is not.
    expect(timesOf(report({ hidden: at, due: at })).map((t) => t.words)).toEqual(["Hidden since", "Overdue since"]);
  });
});

describe("the words of what can be done about a picture", () => {
  const off = { link: "https://x/kept", up: false };
  const kept = { hidden: at, covered: [off], back: true };
  /** They have put up another one since. */
  const another = { ...kept, back: false, covered: [off, { link: "https://x/new", up: true }] };

  it("say of one that is hidden that it stays off", () => {
    expect(actWords("picture", report()).does).toContain("180 days");
    expect(actWords("picture", report(kept))).toMatchObject({ label: "Leave the picture off", ask: "Leave the picture off?" });
    expect(actWords("picture", report(kept)).does).toMatch(/^It stays off every page/);
    // There is another one to take off.
    expect(actWords("picture", report(another))).toEqual(actWords("picture", report()));
  });

  it("say of nothing wrong with it what it does to the picture", () => {
    expect(actWords("fine", report()).does).toBe("Nothing is changed, and the report is closed.");
    expect(actWords("fine", report(kept))).toMatchObject({ label: "Nothing wrong with it", does: "The picture is back on every page, and the report is closed." });
    expect(actWords("fine", report(another)).does).toBe("They have put up another picture since. That one stays, and the report is closed.");
    // Dealt with, and thought better of.
    expect(actWords("fine", report({ back: true, open: false }))).toMatchObject({ label: "Put the picture back", ask: "Put the picture back?", does: "It is on every page again, where it was." });
    expect(actWords("fine", report({ covered: [off], nameNow: null })).label).toBe("Close the report");
  });

  it("say what was done, as it was", () => {
    expect(doneOf({ what: "picture" })).toBe("Picture taken off");
    expect(doneOf({ what: "fine" })).toBe("Closed, nothing changed");
    expect(doneOf({ what: "fine", back: true })).toBe("Picture put back");
  });
});

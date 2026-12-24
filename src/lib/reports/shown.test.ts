import { describe, expect, it } from "vitest";
import type { ShownReport } from "./moderate";
import { actWords, factsOf, noteOf, reasonsOf, titleOf } from "./shown";
import { YOUR_OWN } from "./words";

const at = "2026-12-24T10:00:00Z";
const report = (over: Partial<ShownReport> = {}): ShownReport => ({
  id: "team_t1", kind: "team", path: "/teams/t1", name: "Harbour XI", nameNow: "Harbour XI", picture: null,
  times: 1, said: [], at, open: true, done: [], can: ["name", "fine"], maker: null, ...over,
});
const said = (...why: ShownReport["said"][number]["why"][]) => why.map((w) => ({ why: w, text: null, at }));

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
});

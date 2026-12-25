import { describe, expect, it } from "vitest";
import { foundOf, foundSaid, inRows, isOverdue, partsOf, type Listed, type Part } from "../../../mobile/src/matches/list-parts";
import type { Match } from "~/lib/match-types";
import { makeMatch } from "~/test/factories";

const NOW = new Date(2026, 11, 23, 14, 0);
/** So many days from today, at ten. */
const day = (days: number, hour = 10) => new Date(2026, 11, 23 + days, hour).toISOString();
const match = (id: string, status: string, days: number, more: Partial<Match> = {}) => makeMatch({ id, status, scheduled_at: day(days), ...more });
const many = (count: number, id: string, status: string, step: number) => Array.from({ length: count }, (_, i) => match(`${id}${i + 1}`, status, step * (i + 1)));
const ready = (matches: Match[], foot?: Listed["foot"]): Listed => ({ state: "ready", matches, foot });
const loading: Listed = { state: "loading", matches: [] };
const failed: Listed = { state: "failed", matches: [] };

/** "Next >" is a title with "See all"; "a b" are rows, "[a]" a card. */
const told = (parts: Part[]) =>
  parts.map((p) => {
    if (p.kind === "card") return `[${p.match.id}]`;
    if (p.kind === "title") return p.all ? `${p.title} >` : p.title;
    if (p.kind === "rows") return p.matches.map((m) => m.id).join(" ");
    return p.kind === "foot" ? `${p.foot} ${p.of}` : p.kind === "failed" ? `failed ${p.of}` : p.kind;
  });
const all = (live: Listed, next: Listed, over: Listed) => told(partsOf("all", { live, next, over }, false, NOW));

describe("the Matches tab", () => {
  it("shows what is on, the next few, and the results as far as they are read", () => {
    expect(all(ready([match("l", "live", 0)]), ready(many(7, "n", "scheduled", 1)), ready([match("a", "completed", -1), match("b", "abandoned", -1), match("c", "completed", -4)], "more"))).toEqual([
      "[l]", "Next >", "n1", "n2", "n3", "n4", "n5", "Results", "a b", "c", "more over",
    ]);
  });

  it("offers all the next ones only when there are more than it shows", () => {
    expect(all(ready([]), ready(many(2, "n", "scheduled", 1)), ready([]))).toEqual(["Next", "n1", "n2"]);
  });

  it("leaves out everybody's fixtures of days that are over, but not one that starts late today", () => {
    expect(all(ready([]), ready([match("old", "scheduled", -1), match("late", "scheduled", 0)]), ready([]))).toEqual(["Next", "late"]);
  });

  it("draws nothing while what stands above is read, and says where the results will be", () => {
    expect(all(loading, ready(many(1, "n", "scheduled", 1)), ready([]))).toEqual([]);
    expect(all(ready([]), loading, ready([match("a", "completed", -1)]))).toEqual([]);
    expect(all(ready([]), ready(many(1, "n", "scheduled", 1)), loading)).toEqual(["Next", "n1", "Results", "wait"]);
  });

  it("says which part did not come, in its place, and leaves it to the page when none did", () => {
    expect(all(failed, ready(many(1, "n", "scheduled", 1)), failed)).toEqual(["failed live", "Next", "n1", "failed over"]);
    expect(all(failed, failed, failed)).toEqual([]);
    expect(all(failed, failed, loading)).toEqual([]);
  });

  it("has a result given ahead of its day among those of the day it was given", () => {
    const awarded = match("awarded", "abandoned", 2, { winning_team_id: "t1", actual_end_time: day(-1, 12) });
    const over = ready([awarded, match("today", "completed", 0), match("a", "completed", -1, { actual_end_time: day(-1, 13) }), match("b", "completed", -4)]);
    expect(told(partsOf("completed", { over }, false, NOW))).toEqual(["today", "awarded a", "b"]);
    expect(foundOf(over.matches, [], "", NOW).map((m) => m.id)).toEqual(["today", "awarded", "a", "b"]);
  });

  it("has no titles where there is one list", () => {
    expect(told(partsOf("live", { live: ready([match("l", "live", 0)]) }, false, NOW))).toEqual(["[l]"]);
    expect(told(partsOf("completed", { over: ready([match("a", "completed", -1)], "end") }, false, NOW))).toEqual(["a", "end over"]);
    // All of them, those of yesterday too: here one looks for a match that never began.
    expect(told(partsOf("scheduled", { next: ready([match("old", "scheduled", -1), ...many(7, "n", "scheduled", 1)], "more") }, false, NOW))).toEqual([
      "old", "n1", "n2", "n3", "n4", "n5", "n6", "n7", "more next",
    ]);
  });
});

describe("my matches", () => {
  const next = ready([match("older", "scheduled", -9), match("old", "scheduled", -2), ...many(7, "n", "scheduled", 1)], "more");
  const mine = (everyNext: boolean, over = ready([match("a", "completed", -3)])) => told(partsOf("mine", { live: ready([]), next, over }, everyNext, NOW));

  it("sets apart those that never started, the latest first", () => {
    expect(mine(false)).toEqual(["Next >", "n1", "n2", "n3", "n4", "n5", "Not started", "old", "older", "Results", "a"]);
  });

  it("shows every next one when asked, and how to read on", () => {
    expect(mine(true)).toEqual(["Next", "n1", "n2", "n3", "n4", "n5", "n6", "n7", "more next", "Not started", "old", "older", "Results", "a"]);
  });

  it("does not end where a part held nothing that is over", () => {
    expect(mine(false, ready([], "more")).slice(-2)).toEqual(["Results", "more over"]);
  });
});

describe("a day with many matches", () => {
  it("is drawn in pieces, with the day said once", () => {
    const parts = inRows(Array.from({ length: 45 }, (_, i) => match(`m${i}`, "completed", -1)), true);
    expect(parts.map((p) => p.kind === "rows" && [p.key, p.matches.length, p.heading])).toEqual([["m0", 20, true], ["m20", 20, false], ["m40", 5, false]]);
  });
});

describe("a fixture that never started", () => {
  it("is one of a day that is over", () => {
    expect(isOverdue(match("a", "scheduled", -1, { scheduled_at: day(-1, 23) }), NOW)).toBe(true);
    expect(isOverdue(match("a", "scheduled", 0, { scheduled_at: day(0, 1) }), NOW)).toBe(false);
    expect(isOverdue(match("a", "completed", -1), NOW)).toBe(false);
    expect(isOverdue(match("a", "scheduled", 0, { scheduled_at: null }), NOW)).toBe(false);
  });
});

describe("words looked for among the matches", () => {
  const ids = (matches: Match[]) => matches.map((m) => m.id);
  const loaded = [match("was", "completed", -2), match("next", "scheduled", 2), match("on", "live", 0), match("other", "completed", -1, { title: "Final", team1: { id: "x", name: "Hill" }, team2: { id: "y", name: "Dale" }, venue: "Tigers Park" })];

  it("finds a team, a title or a ground in what is loaded, however it is typed", () => {
    expect(ids(foundOf(loaded, [], "TIGERS", NOW))).toEqual(["on", "next", "other", "was"]);
    expect(ids(foundOf(loaded, [], "Final", NOW))).toEqual(["other"]);
    expect(foundOf(loaded, [], "nobody", NOW)).toEqual([]);
  });

  it("adds what was found among all, each once: what is on, what comes, what was", () => {
    const found = [match("was", "completed", -2), match("long ago", "completed", -900), match("soon", "scheduled", 1), match("never", "scheduled", -30)];
    expect(ids(foundOf(loaded, found, "royal", NOW))).toEqual(["on", "soon", "next", "was", "never", "long ago"]);
  });

  it("says how many, and never as if that were all when it is not", () => {
    expect(foundSaid("loading", 3, false)).toBe("Looking through all matches");
    expect(foundSaid("ready", 3, false)).toBe("3 found");
    expect(foundSaid("ready", 20, true)).toBe("20+ found");
    expect(foundSaid("failed", 3, false)).toBe("3 found so far");
  });
});

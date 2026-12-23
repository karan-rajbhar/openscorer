import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";
import { isMine, putMatch, rereadAround, withMatch } from "./listed-match";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const m = (id: string, status: string, day: number, more: Partial<Match> = {}) => makeMatch({ id, status, scheduled_at: at(day), ...more });
type Parts = { pages: { matches: Match[]; next: unknown }[]; pageParams: unknown[] };
/** The match that was live in every list below, read again once it was over. */
const over = m("m", "completed", 20, { result_description: "Tigers won by 4 runs", club_id: "club", match_admins: ["me"] });

/** A client that holds `lists`, and how each looks after `then`. */
function cache(lists: [key: unknown[], data: unknown][]) {
  const queries = new QueryClient();
  for (const [key, data] of lists) queries.setQueryData(key, data);
  return {
    queries,
    data: <T,>(key: unknown[]) => queries.getQueryData<T>(key)!,
    ids: (key: unknown[]) => queries.getQueryData<Match[]>(key)!.map((x) => x.id),
    stale: (key: unknown[]) => queries.getQueryState(key)!.isInvalidated,
  };
}

describe("a match in the lists that is over", () => {
  it("leaves the live ones and comes among the results, in its place and within their length", () => {
    const LIVE = ["matches", "live", undefined, undefined];
    const FEW = ["matches", "finished", 3, undefined];
    const NEXT = ["matches", "scheduled", 6, undefined];
    const c = cache([
      [LIVE, [m("other", "live", 21), m("m", "live", 20)]],
      [FEW, [m("a", "completed", 22), m("b", "abandoned", 19), m("c", "completed", 18)]],
      [NEXT, [m("n", "scheduled", 25)]],
    ]);
    const next = c.data(NEXT);
    putMatch(c.queries, over);
    expect(c.ids(LIVE)).toEqual(["other"]);
    expect(c.ids(FEW)).toEqual(["a", "m", "b"]);
    expect(c.data<Match[]>(FEW)[1]!.result_description).toBe("Tigers won by 4 runs");
    // Not touched, not read again.
    expect(c.data(NEXT)).toBe(next);
    expect([LIVE, FEW, NEXT].map(c.stale)).toEqual([false, false, false]);
  });

  it("comes into the first part of a list in parts, which keeps where it goes on", () => {
    const PARTS = ["matches", "finished", "parts"];
    const page = (matches: Match[], next: unknown) => ({ matches, next });
    const place = { at: at(18), count: 1 };
    const c = cache([[PARTS, { pages: [page([m("a", "completed", 21), m("b", "completed", 18)], place), page([m("c", "completed", 9)], null)], pageParams: [null, place] }]]);
    putMatch(c.queries, over);
    const { pages, pageParams } = c.data<Parts>(PARTS);
    expect(pages.map((p) => p.matches.map((x) => x.id))).toEqual([["a", "m", "b"], ["c"]]);
    expect([pages[0]!.next, pageParams]).toEqual([place, [null, place]]);
    // Read a second time it is where it was.
    putMatch(c.queries, { ...over, result_description: "Tigers won by 5 runs" });
    expect(c.data<Parts>(PARTS).pages[0]!.matches.map((x) => x.result_description)).toEqual([undefined, "Tigers won by 5 runs", undefined]);
  });

  it("comes only into the lists of its club, and of the people whose match it is", () => {
    const of = (who: string, teamIds: string[]) => ["matches", "mine", { id: who, teamIds }, "finished"];
    const keys = [["matches", "completed", 5, "club"], ["matches", "completed", 5, "another"], of("me", []), of("player", ["t2"]), of("stranger", ["t9"])];
    const c = cache(keys.map((key) => [key, key[1] === "mine" ? { pages: [{ matches: [], next: null }], pageParams: [null] } : []]));
    putMatch(c.queries, over);
    const sizes = keys.map((key) => {
      const data = c.data<Match[] | Parts>(key);
      return (Array.isArray(data) ? data : data.pages[0]!.matches).length;
    });
    expect(sizes).toEqual([1, 0, 1, 1, 0]);
  });

  it("is an abandoned one too, but never among those that were won", () => {
    const WON = ["matches", "completed", 5, undefined];
    const ALL = ["matches", "finished", 5, undefined];
    const c = cache([[WON, []], [ALL, []]]);
    putMatch(c.queries, { ...over, status: "abandoned" });
    expect([c.ids(WON), c.ids(ALL)]).toEqual([[], ["m"]]);
  });

  it("changes on the app's pages, which are read again for their tables and sums", () => {
    const CLUB = ["app", "club", "c1"];
    const CUP = ["matches", "tournament", "t"];
    const LIST = ["app", "club-matches", "c1"];
    const OTHER = ["app", "club", "c2"];
    const c = cache([
      [CLUB, { club: { id: "c1" }, live: [m("m", "live", 20)], last: [m("a", "completed", 1)] }],
      [CUP, { tournament: { id: "t" }, matches: [m("m", "live", 20)], table: [] }],
      [LIST, { pages: [{ matches: [m("m", "live", 20), m("a", "completed", 1)], next: null }], pageParams: [null] }],
      [OTHER, { club: { id: "c2" }, live: [] }],
    ]);
    putMatch(c.queries, over);
    expect(c.data<{ live: Match[] }>(CLUB).live[0]!.status).toBe("completed");
    expect(c.data<{ matches: Match[] }>(CUP).matches[0]!.status).toBe("completed");
    expect(c.data<Parts>(LIST).pages[0]!.matches[0]!.status).toBe("completed");
    expect([CLUB, CUP, LIST, OTHER].map(c.stale)).toEqual([true, true, false, false]);
  });

  it("is still live with another innings: patched where it is, and nothing is read again", () => {
    const LIVE = ["matches", "live", undefined, undefined];
    const CLUB = ["app", "club", "c1"];
    const c = cache([[LIVE, [m("m", "live", 20)]], [CLUB, { live: [m("m", "live", 20)] }]]);
    putMatch(c.queries, m("m", "live", 20, { innings: [makeInnings(), makeInnings({ id: "i2", innings_number: 2 })] }));
    expect(c.data<Match[]>(LIVE)[0]!.innings).toHaveLength(2);
    expect(c.data<{ live: Match[] }>(CLUB).live[0]!.innings).toHaveLength(2);
    expect([LIVE, CLUB].map(c.stale)).toEqual([false, false]);
  });

  it("does not make the rest of a list look newly read", () => {
    const LIVE = ["matches", "live", undefined, undefined];
    const queries = new QueryClient();
    queries.setQueryData(LIVE, [m("m", "live", 20)], { updatedAt: 5000 });
    putMatch(queries, over);
    expect(queries.getQueryState(LIVE)).toMatchObject({ data: [], dataUpdatedAt: 5000 });
  });
});

describe("the parts", () => {
  it("leaves what it need not change as it is", () => {
    const seen = new Set(["m"]);
    const data = { ids: seen, list: [{ id: "x" }], none: null, word: "m" };
    expect(withMatch(data, over)).toBe(data);
    expect(withMatch({ ...data, one: { id: "m", extra: 1 } }, over)).toMatchObject({ ids: seen, one: { id: "m", extra: 1, status: "completed" } });
  });

  it("knows whose a match is", () => {
    const mine = (more: Partial<Match>, teamIds: string[] = []) => isMine(m("m", "live", 1, more), { id: "me", teamIds });
    expect([mine({}), mine({ created_by: "me" }), mine({ match_admins: ["you", "me"] }), mine({}, ["t1"]), mine({}, ["t2"]), mine({}, ["t3"])]).toEqual([false, true, true, true, true, false]);
  });

  it("reads again only what shows a match that could not be read", () => {
    const LIVE = ["matches", "live", undefined, undefined];
    const DONE = ["matches", "finished", 5, undefined];
    const CLUB = ["app", "club", "c1"];
    const ELSE = ["matchDetail", "m"];
    const c = cache([[LIVE, [m("m", "live", 20)]], [DONE, []], [CLUB, { live: [m("m", "live", 20)] }], [ELSE, m("m", "live", 20)]]);
    rereadAround(c.queries, "m");
    expect([LIVE, DONE, CLUB, ELSE].map(c.stale)).toEqual([true, false, true, false]);
  });
});

import { describe, expect, it } from "vitest";
import { fitsStatus, matchGroupsOf } from "./match-groups";

describe("matchGroupsOf", () => {
  it("keeps abandoned and cancelled matches, apart from the results", () => {
    const m = (id: string, status: string) => ({ id, status });
    const groups = matchGroupsOf([
      m("a", "live"),
      m("b", "scheduled"),
      m("c", "completed"),
      m("d", "abandoned"),
      m("e", "cancelled"),
    ]);
    expect(groups.live.map((x) => x.id)).toEqual(["a"]);
    expect(groups.upcoming.map((x) => x.id)).toEqual(["b"]);
    expect(groups.results.map((x) => x.id)).toEqual(["c"]);
    expect(groups.noResult.map((x) => x.id)).toEqual(["d", "e"]);
  });

  it("has one that was awarded among the results, as the points table does", () => {
    const awarded = { id: "f", status: "abandoned", winning_team_id: "t1" };
    const off = { id: "d", status: "abandoned", winning_team_id: null };
    expect(matchGroupsOf([awarded, off])).toMatchObject({ results: [awarded], noResult: [off] });
  });
});

describe("fitsStatus", () => {
  const all = ["live", "scheduled", "completed", "abandoned", "cancelled"];
  const under = (filter: string) => all.filter((s) => fitsStatus(s, filter));

  it("puts every match under exactly one choice beside all", () => {
    expect(under("all")).toEqual(all);
    expect(under("completed")).toEqual(["completed", "abandoned", "cancelled"]);
    expect(
      [...under("live"), ...under("scheduled"), ...under("completed")].sort(),
    ).toEqual([...all].sort());
  });
});

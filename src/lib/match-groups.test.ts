import { describe, expect, it } from "vitest";
import { byPitch, fitsStatus, latestFirst, listedAt, matchGroupsOf } from "./match-groups";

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

describe("the day a match is listed under", () => {
  const PLANNED = "2026-12-26T04:30:00.000Z";
  const AHEAD = "2026-12-24T12:00:00.000Z";
  const match = (status: string, actual_end_time: string | null, scheduled_at: string | null = PLANNED) => ({ status, scheduled_at, actual_end_time });

  it("is the one it is planned for", () => {
    expect(listedAt(match("scheduled", null))).toBe(PLANNED);
    expect(listedAt(match("live", null))).toBe(PLANNED);
    // Played into the night, or its result put in a week later.
    expect(listedAt(match("completed", "2026-12-26T19:10:00.000Z"))).toBe(PLANNED);
    expect(listedAt(match("completed", null))).toBe(PLANNED);
    expect(listedAt(match("completed", AHEAD, null))).toBeNull();
  });

  it("is the one it was over on, when that was before", () => {
    for (const status of ["abandoned", "cancelled", "completed"]) expect(listedAt(match(status, AHEAD))).toBe(AHEAD);
    // Taken back and planned again: what an old copy still says of its end counts no more.
    expect(listedAt(match("scheduled", AHEAD))).toBe(PLANNED);
  });

  it("orders results, the latest first", () => {
    const yesterday = match("completed", "2026-12-24T15:00:00.000Z", "2026-12-24T04:30:00.000Z");
    const before = match("completed", null, "2026-12-23T04:30:00.000Z");
    const undated = match("completed", null, null);
    const awarded = match("abandoned", AHEAD);
    expect([undated, before, yesterday, awarded].sort(latestFirst)).toEqual([awarded, yesterday, before, undated]);
    // Still to come and without a day yet: not under what is long over.
    const toCome = match("scheduled", null, null);
    expect([before, undated, toCome, yesterday].sort(latestFirst)).toEqual([toCome, yesterday, before, undated]);
  });
});

describe("matches that begin at the same time", () => {
  const at = (scheduled_at: string | null, venue: string | null) => ({ scheduled_at, venue });

  it("come by their pitch, and the times as they were", () => {
    const list = [at("10:00", "Mill Lane, pitch 2"), at("10:00", "Mill Lane, pitch 1"), at("11:00", "Pitch 3"), at("11:00", "Pitch 1"), at("11:00", "Pitch 2"), at(null, "Pitch 2"), at(null, null)];
    const [two, one, three, first, second, none, nowhere] = list;
    expect(byPitch(list)).toEqual([one, two, first, second, three, nowhere, none]);
    // The latest first, as results are listed.
    expect(byPitch([...list].reverse())).toEqual([nowhere, none, first, second, three, one, two]);
  });

  it("stay as they were on grounds without a number", () => {
    const list = [at("10:00", "Mill Lane"), at("10:00", "Alder Park"), at("10:00", null)];
    expect(byPitch(list)).toEqual(list);
  });
});

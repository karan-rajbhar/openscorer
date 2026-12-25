import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-query", () => ({}));
vi.mock("~/lib/firebase/client", () => ({ createClient: () => ({}) }));
vi.mock("../../../mobile/src/bridge/call-action", () => ({ callAction: () => async () => null }));

import { inChunks, inParts, isBefore } from "../../../mobile/src/clubs/match-parts";
import { matchesSoFar } from "../../../mobile/src/data/match-pages";
import type { Match } from "~/lib/match-types";
import { makeMatch } from "~/test/factories";

const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();
const match = (id: string, scheduled_at: string | null, status = "completed") => makeMatch({ id, scheduled_at, status } as Partial<Match>);
const ids = (matches: readonly Match[]) => matches.map((m) => m.id);

describe("the matches of a club or a team", () => {
  it("are on now, coming up with the next first, and over", () => {
    const { live, coming, late, over } = inParts(
      [match("no day", null, "scheduled"), match("far", at(30), "scheduled"), match("near", at(24), "scheduled"), match("on", at(23), "live"), match("won", at(20)), match("off", at(19), "abandoned")],
      new Date(at(23, 12)),
    );
    expect([ids(live), ids(coming), ids(late), ids(over)]).toEqual([["on"], ["near", "far", "no day"], [], ["won", "off"]]);
  });

  it("are still to come on their day, and then never started: that is no result", () => {
    const fixture = [match("m", at(23, 10), "scheduled")];
    expect(ids(inParts(fixture, new Date(at(23, 22))).coming)).toEqual(["m"]);
    const next = inParts(fixture, new Date(at(24, 9)));
    expect([ids(next.coming), ids(next.late), ids(next.over)]).toEqual([[], ["m"], []]);
  });

  it("are over on the day the result was given, when that was before their own", () => {
    const awarded = { ...match("awarded", at(30), "abandoned"), winning_team_id: "t1", actual_end_time: at(21) };
    const { over } = inParts([awarded, match("won", at(22)), match("lost", at(20))], new Date(at(23, 12)));
    expect(ids(over)).toEqual(["won", "awarded", "lost"]);
    // As its heading says: that day is not cut either.
    expect(inChunks([match("won", at(22)), awarded, match("also", at(21, 9))], 2).map(ids)).toEqual([["won"], ["awarded", "also"]]);
  });

  it("are cut between two days, so that no day is named twice", () => {
    const list = [match("a", at(20)), match("b", at(19, 15)), match("c", at(19, 10)), match("d", at(18))];
    expect(inChunks(list, 2).map(ids)).toEqual([["a"], ["b", "c"], ["d"]]);
    expect(inChunks(list, 4).map(ids)).toEqual([["a", "b", "c", "d"]]);
    // One day has more than fit: it is cut all the same.
    expect(inChunks(list.slice(1, 3), 1).map(ids)).toEqual([["b"], ["c"]]);
    expect(inChunks([], 2)).toEqual([]);
  });
});

describe("a season looked for among the matches", () => {
  const season = { id: "s26", start_date: "2026-12-15", end_date: "2027-03-31" };
  const of = (season_id: string | null, day: number) => ({ ...match("m", at(day)), season_id });

  it("ends with the first match from before its first day", () => {
    expect([at(20), at(15, 0), at(14, 23), null].map((day) => isBefore(match("m", day), season))).toEqual([false, false, true, true]);
    expect(isBefore(of("s25", 3), season)).toBe(true);
  });

  it("goes on while a match says that it is of it, as those of a cup that began early", () => {
    expect(isBefore(of("s26", 3), season)).toBe(false);
  });

  it("goes on to the end when nothing tells where it begins", () => {
    expect(isBefore(match("m", at(3)), { ...season, start_date: null })).toBe(false);
    expect(isBefore(match("m", at(3)), undefined)).toBe(false);
    expect(isBefore(undefined, season)).toBe(false);
  });
});

describe("matches read page by page", () => {
  const page = (matches: Match[], next: ({ value: string; id: string } | null)[] | null) => ({ matches, next });
  const [a, b, c, d] = [match("a", at(20)), match("b", at(18)), match("c", at(15)), match("d", at(10))] as [Match, Match, Match, Match];

  it("hold back what is older than either side has been read to", () => {
    // As the first side the team was read to day 15, as the second to day 18.
    const first = page([a, c, b], [{ value: at(15), id: "c" }, { value: at(18), id: "b" }]);
    expect(ids(matchesSoFar([first]))).toEqual(["a", "b"]);
    expect(ids(matchesSoFar([first, page([d], null)]))).toEqual(["a", "b", "c", "d"]);
  });

  it("wait for no side that has given all it has", () => {
    expect(ids(matchesSoFar([page([a, d, b], [null, { value: at(10), id: "d" }])]))).toEqual(["a", "b", "d"]);
    expect(matchesSoFar([])).toEqual([]);
  });

  it("are there once, though two pages have them", () => {
    expect(ids(matchesSoFar([page([a, b], [{ value: at(18), id: "b" }]), page([b, c], null)]))).toEqual(["a", "b", "c"]);
  });
});

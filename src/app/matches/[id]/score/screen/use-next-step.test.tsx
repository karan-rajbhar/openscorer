import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { asked } = vi.hoisted(() => ({ asked: vi.fn() }));
/** What is known of the tournament's next match. */
let next: { data?: object | null; isError?: boolean; isFetching?: boolean; refetch?: () => void } = {};
vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useNextMatchQuery: (over: object | null, uid: string, inFront: boolean) => {
    asked(over, uid, inFront);
    return over ? next : {};
  },
}));

import type { Match } from "~/lib/match-types";
import { makeMatch } from "~/test/factories";
import { useNextStep } from "./use-next-step";

const over = (more: Partial<Match> = {}) => makeMatch({ status: "completed", overs_per_innings: 8, venue: "Green Park", ...more });
const step = (match: Match, more: { isScorer?: boolean; isOffline?: boolean } = {}) =>
  renderHook(() => useNextStep({ match, isScorer: true, isOffline: false, user: { id: "me" }, ...more } as never)).result.current;

beforeEach(() => {
  asked.mockClear();
  next = {};
});

describe("what a scorer goes on to when the match is over", () => {
  it("is nothing for who only looks, and nothing is read for them", () => {
    expect(step(over({ tournament_id: "cup" }), { isScorer: false })).toBeNull();
    expect(step(over({ tournament_id: "cup", status: "live" }))).toBeNull();
    for (const [match] of asked.mock.calls) expect(match).toBeNull();
  });

  it("is the same two teams again, which takes no question", () => {
    const again = { title: "Play again", note: "The same two teams, 8 overs", path: "/matches/create?again=m1" };
    expect(step(over())).toMatchObject(again);
    // One given up for rain too.
    expect(step(over({ status: "abandoned" }))).toMatchObject(again);
    for (const [match] of asked.mock.calls) expect(match).toBeNull();
  });

  it("is the next match of the tournament, and opens its scoring", () => {
    next = { data: { id: "m2", scheduled_at: null, venue: "Green Park", team1: { name: "Tin Shed" }, team2: { name: "Copper Mill" } } };
    expect(step(over({ tournament_id: "cup" }))).toMatchObject({ title: "Next: Tin Shed v Copper Mill", note: "No time yet", path: "/matches/m2/score" });
    expect(asked).toHaveBeenCalledWith({ id: "m1", tournament_id: "cup", venue: "Green Park" }, "me", true);
    // A team can be gone meanwhile.
    next = { data: { id: "m2", scheduled_at: null, team1: null, team2: { name: "Copper Mill" } } };
    expect(step(over({ tournament_id: "cup" }))).toMatchObject({ title: "Next: Team 1 v Copper Mill", path: "/matches/m2/score" });
  });

  it("is the points table when no match is left for them", () => {
    next = { data: null };
    expect(step(over({ tournament_id: "cup" }))).toMatchObject({ title: "Points table", path: "/tournaments/cup?tab=standings" });
  });

  it("holds its place while the next match is looked for, and says when it was not found", () => {
    expect(step(over({ tournament_id: "cup" }))).toMatchObject({ title: "Next match", path: null, busy: true });
    const refetch = vi.fn();
    next = { isError: true, refetch };
    const failed = step(over({ tournament_id: "cup" }))!;
    expect(failed).toMatchObject({ title: "Next match", note: "It did not load. Tap to try again.", path: null });
    failed.retry?.();
    expect(refetch).toHaveBeenCalled();
    // The tap is answered at once.
    next = { isError: true, isFetching: true };
    expect(step(over({ tournament_id: "cup" }))).toMatchObject({ note: "Looking for it", busy: true });
  });

  it("says what it needs without a signal, and leads nowhere", () => {
    const needs = { note: "Needs a signal: try again later", path: null };
    expect(step(over(), { isOffline: true })).toMatchObject({ title: "Play again", ...needs });
    expect(step(over({ tournament_id: "cup" }), { isOffline: true })).toMatchObject({ title: "Next match", ...needs });
    expect(step(over({ tournament_id: "cup" }), { isOffline: true })).not.toHaveProperty("busy");
    next = { data: null };
    expect(step(over({ tournament_id: "cup" }), { isOffline: true })).toMatchObject({ title: "Points table", ...needs });
  });
});

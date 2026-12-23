import { describe, expect, it } from "vitest";
import { filterFrom, scoringOf, shortcutsFor, without } from "../../../mobile/src/shortcuts/choose";
import { makeMatch } from "~/test/factories";

const scoring = { matchId: "m1", userId: "me", name: "RTG v CKS" };
const ids = (...args: Parameters<typeof shortcutsFor>) => shortcutsFor(...args).map((s) => s.id);

describe("the shortcuts on the app's icon", () => {
  it("puts the match being scored first", () => {
    expect(shortcutsFor("me", scoring)[0]).toEqual({ id: "score", title: "Score RTG v CKS", path: "/matches/m1/score" });
    expect(ids("me", scoring)).toEqual(["score", "start", "live", "mine"]);
    expect(ids("me", null)).toEqual(["start", "live", "mine"]);
  });

  it("takes away what is somebody's when they sign out", () => {
    expect(ids(null, scoring)).toEqual(["live"]);
    expect(ids("you", scoring)).not.toContain("score");
  });

  it("knows the match being scored, and when it is over", () => {
    const page = { match: makeMatch(), isAuthorized: true, user: { id: "me" } };
    expect(scoringOf(page)).toEqual(scoring);
    expect(scoringOf({ ...page, match: makeMatch({ status: "innings_break" }) })).toEqual(scoring);
    for (const status of ["scheduled", "completed", "abandoned"] as const) expect(scoringOf({ ...page, match: makeMatch({ status }) }), status).toBeNull();
    expect(scoringOf({ ...page, isAuthorized: false })).toBeNull();
    // Still loading: what was there stays.
    expect(scoringOf({ ...page, isAuthorized: null })).toBeUndefined();
    expect(scoringOf({ ...page, match: null })).toBeUndefined();
  });

  it("forgets a match that is over or deleted, and no other", () => {
    expect(without(scoring, "m1")).toBeNull();
    expect(without(scoring, "m2")).toBe(scoring);
    expect(without(null, "m1")).toBeNull();
  });

  it("names a side without a short name in full", () => {
    const team2 = { id: "t2", name: "Coastal Kings", short_name: " " };
    expect(scoringOf({ match: makeMatch({ team2 }), isAuthorized: true, user: { id: "me" } })?.name).toBe("RTG v Coastal Kings");
  });

  it("opens the list a shortcut or a link asks for", () => {
    expect(filterFrom("mine")).toEqual({ whose: "mine", status: "all" });
    expect(filterFrom("live")).toEqual({ whose: "all", status: "live" });
    expect([undefined, "", "other"].map(filterFrom)).toEqual([null, null, null]);
    for (const { path } of shortcutsFor("me", null).filter((s) => s.path.includes("?"))) expect(filterFrom(path.split("status=")[1])).not.toBeNull();
  });
});

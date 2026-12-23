import { describe, expect, it } from "vitest";
import { menuOf } from "../../../mobile/src/matches/match-menu";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

describe("what a held match offers", () => {
  const keys = (match: Match, user?: string) => menuOf(match, user).map((i) => i.key);
  const mine = { created_by: "me" };

  it("has a scorecard once there is one", () => {
    expect(keys(makeMatch({ status: "scheduled" }))).toEqual(["open", "share"]);
    expect(menuOf(makeMatch({ innings: [makeInnings()] }), null).map((i) => i.path)).toEqual(["/matches/m1", "/matches/m1?tab=scorecard", undefined]);
  });

  it("offers scoring to those who surely may, until it is over", () => {
    expect(keys(makeMatch(mine), "me")).toContain("score");
    expect(keys(makeMatch({ match_admins: ["me"] }), "me")).toContain("score");
    expect(menuOf(makeMatch({ ...mine, status: "scheduled" }), "me").find((i) => i.key === "score")).toMatchObject({ title: "Start scoring", path: "/matches/m1/score" });
    for (const [match, user] of [[makeMatch(mine), "you"], [makeMatch(mine), undefined], [makeMatch({ created_by: undefined }), undefined], [makeMatch({ ...mine, status: "completed" }), "me"], [makeMatch({ ...mine, status: "abandoned" }), "me"]] as const) {
      expect(keys(match, user)).not.toContain("score");
    }
  });
});

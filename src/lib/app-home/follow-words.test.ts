import { describe, expect, it } from "vitest";
import { canFollowMatch, followSaid, signInToFollow, starLabel } from "../../../mobile/src/follow/follow-words";
import { FOLLOW_KINDS } from "~/lib/follows/store";

describe("following, in words", () => {
  it("says what the star does, to who does not see it", () => {
    expect([starLabel("Riverside", false), starLabel("Riverside", true)]).toEqual(["Follow Riverside", "Stop following Riverside"]);
  });

  it("says what was done and where to find it", () => {
    expect(followSaid("team", "Riverside", true)).toEqual({ message: "Following Riverside", description: "Their matches are on Home." });
    expect(followSaid("team", "Riverside", false)).toEqual({ message: "No longer following Riverside" });
    expect(signInToFollow("player", "Asha Rao").message).toBe("Sign in to follow Asha Rao");
  });

  it("promises no notifications: the app has none", () => {
    for (const kind of FOLLOW_KINDS) {
      for (const words of [followSaid(kind, "x", true), signInToFollow(kind, "x")]) expect(`${words.message} ${words.description}`).not.toMatch(/notif|tell you|alert/i);
    }
  });

  it("offers a match while there is something to follow, and always the way back", () => {
    expect(["scheduled", "live", "innings_break", "completed", "cancelled"].map((s) => canFollowMatch(s, false))).toEqual([true, true, true, false, false]);
    expect(canFollowMatch("completed", true)).toBe(true);
  });
});

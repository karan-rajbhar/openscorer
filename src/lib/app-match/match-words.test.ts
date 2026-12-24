import { describe, expect, it } from "vitest";
import { squadNote } from "../../../mobile/src/matches/match-words";

describe("what stands under a name in a match's squads", () => {
  const under = (role_in_team: string | null, jersey_number?: number | null) => squadNote({ role_in_team, jersey_number });

  it("is their part in the side and the number on their back, where a club keeps it", () => {
    expect(under("captain", 7)).toBe("Captain · No. 7");
    expect(under("player", 18)).toBe("No. 18");
    expect(under("wicket_keeper", 0)).toBe("Wicket-keeper · No. 0");
  });

  it("is nothing where there is nothing to say", () => {
    expect(under("vice_captain", null)).toBe("Vice-captain");
    expect(under("player")).toBeNull();
    expect(under(null, null)).toBeNull();
  });
});

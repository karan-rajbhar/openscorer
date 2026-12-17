import { describe, expect, it } from "vitest";
import type { SquadSync } from "~/lib/auction/store";
import { squadCopyMessages } from "./squad-copy-report";

const sync = (over: Partial<SquadSync> = {}): SquadSync => ({
  added: 0,
  removed: 0,
  missing: [],
  team_ids: [],
  skipped: [],
  covered: 2,
  ...over,
});

describe("what is said after squads are copied", () => {
  it("counts who joined and who a trade moved out", () => {
    expect(squadCopyMessages(sync({ added: 8, removed: 1 })).done).toBe(
      "8 added to squads, 1 moved out",
    );
    expect(squadCopyMessages(sync({ added: 3 })).done).toBe(
      "3 added to squads",
    );
    expect(squadCopyMessages(sync()).done).toBe("The squads already match");
  });

  it("names the teams left for whoever runs them", () => {
    const one = squadCopyMessages(
      sync({ skipped: [{ team_id: "tc", name: "Bears" }] }),
    );
    expect(one.skipped).toMatch(/^Not copied: Bears\. Whoever runs that team/);
    const two = squadCopyMessages(
      sync({
        skipped: [
          { team_id: "tc", name: "Bears" },
          { team_id: "td", name: "Wolves" },
        ],
      }),
    );
    expect(two.skipped).toMatch(/Bears, Wolves\. Whoever runs those teams/);
  });

  it("claims nothing was done when the copy reached no team", () => {
    const none = squadCopyMessages(
      sync({ covered: 0, skipped: [{ team_id: "tc", name: "Bears" }] }),
    );
    expect(none.done).toBeNull();
    expect(none.skipped).toMatch(/Bears/);
  });

  it("says whose profile is gone", () => {
    expect(squadCopyMessages(sync({ missing: ["Asha Rao"] })).missing).toBe(
      "Not copied, their profile is gone: Asha Rao",
    );
  });
});

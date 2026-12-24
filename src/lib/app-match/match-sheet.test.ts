// @vitest-environment node

import { expect, it, vi } from "vitest";
import type { Match } from "~/lib/match-types";
import { makeMatch } from "~/test/factories";

vi.doMock("@/bridge/haptics", () => ({ play: vi.fn() }));
// `as string`: the site's type check does not know the app's own modules.
const { openMore, openScorers, useMatchSheet } = (await import("../../../mobile/src/matches/match-sheet-store" as string)) as {
  openMore: (match: Match) => void;
  openScorers: (match: Match) => void;
  useMatchSheet: { getState: () => unknown };
};

// A notification led to another match while its scorers were open: they wait on its page for the way back.
it("keeps the scorers of a match on its own page when \"⋯\" opens on another", () => {
  const [first, second] = [makeMatch({ id: "m1" }), makeMatch({ id: "m2" })];
  openMore(first);
  openScorers(first);
  openMore(second);
  expect(useMatchSheet.getState()).toMatchObject({ open: true, match: { id: "m2" }, scorers: "m1" });
});

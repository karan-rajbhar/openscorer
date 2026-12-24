// @vitest-environment node

import { expect, it, vi } from "vitest";
import { makeMatch } from "~/test/factories";

vi.mock("@/bridge/haptics", () => ({ play: vi.fn() }));

import { openMore, openScorers, useMatchSheet } from "../../../mobile/src/matches/match-sheet-store";

// A notification led to another match while its scorers were open: they wait on its page for the way back.
it("keeps the scorers of a match on its own page when \"⋯\" opens on another", () => {
  const [first, second] = [makeMatch({ id: "m1" }), makeMatch({ id: "m2" })];
  openMore(first);
  openScorers(first);
  openMore(second);
  expect(useMatchSheet.getState()).toMatchObject({ open: true, match: { id: "m2" }, scorers: "m1" });
});

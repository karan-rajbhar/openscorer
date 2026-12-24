// @vitest-environment node

import { expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { Match } from "~/lib/match-types";
import { makeMatch } from "~/test/factories";

// A document for the hook, but no browser's imports.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { renderHook } = await import("@testing-library/react");

vi.doMock("@/bridge/haptics", () => ({ play: vi.fn() }));
// The app has its own copies: its hooks are run by the one React here.
for (const name of ["react", "zustand/esm/index.mjs"]) vi.doMock(`../../../mobile/node_modules/${name}`, () => vi.importActual(name.split("/")[0]!));
// `as string`: the site's type check does not know the app's own modules.
const { leaveMatchSheet, openClub, openMore, openScorers, showBlock, showStep, useMatchSheet, useScorersOpen } = (await import("../../../mobile/src/matches/match-sheet-store" as string)) as {
  leaveMatchSheet: () => void;
  openClub: (match: Match, club: string) => void;
  openMore: (match: Match) => void;
  openScorers: (match: Match) => void;
  showBlock: (whom: { id: string; name: string }) => void;
  showStep: (step: string) => void;
  useMatchSheet: { getState: () => unknown };
  useScorersOpen: (match: string) => boolean;
};

const [first, second] = [makeMatch({ id: "m1" }), makeMatch({ id: "m2" })];

// A notification led to another match while its scorers were open: they wait on its page for the way back.
it("keeps the scorers of a match on its own page when \"⋯\" opens on another", () => {
  openMore(first);
  openScorers(first);
  openMore(second);
  expect(useMatchSheet.getState()).toMatchObject({ open: true, match: { id: "m2" }, scorers: "m1" });
});

// A link led away from them, and somebody signed out there: the match opened with its scorers, and whom they had asked.
it("lets the scorers of a match go with its page", () => {
  const page = renderHook(() => useScorersOpen("m1"));
  openScorers(first);
  page.rerender();
  expect(page.result.current).toBe(true);
  page.unmount();
  expect(renderHook(() => useScorersOpen("m1")).result.current).toBe(false);
});

it("goes back from a step to \"⋯\", but away when the question about its club led there", () => {
  openMore(first);
  showStep("club");
  leaveMatchSheet();
  expect(useMatchSheet.getState()).toMatchObject({ open: true, view: "more" });
  openClub(first, "c1");
  leaveMatchSheet();
  expect(useMatchSheet.getState()).toMatchObject({ open: false });
});

it("goes away from the question whether to block who made it: the report before that is sent", () => {
  openMore(first);
  showStep("flag");
  showBlock({ id: "u1", name: "Ravi Sen" });
  leaveMatchSheet();
  expect(useMatchSheet.getState()).toMatchObject({ open: false });
});

// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { NextStep } from "~/app/matches/[id]/score/screen/use-next-step";
import { makeMatch } from "~/test/factories";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `squad-sheet.test.tsx`: `@/` is not known here, and a phone's parts are plain elements.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");

const APP = "../../../mobile";
let step: NextStep | null;
const went: string[] = [];
const asked = vi.fn();
const own: Record<string, unknown> = {
  go: (path: string) => void went.push(path), useIsFocused: () => true,
  Row: ({ titleLines = 2, noteLines = 2, ...of }: { titleLines?: number; noteLines?: number }) => <div data-lines={`${titleLines} ${noteLines}`}>{(parts.Row as (of: object) => ReactNode)(of)}</div>,
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "chip", "go", "list", "press", "sheet", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/toast", "@/matches/club-suggestion", "expo-router",
  "~/app/matches/[id]/score/screen/call-server", "~/app/matches/[id]/score/useSave", "~/app/matches/mutations",
]) vi.doMock(file, () => all);
vi.doMock("~/app/matches/[id]/score/screen/use-next-step", () => ({ useNextStep: (...of: unknown[]) => { asked(...of); return step; } }));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
const { AfterMatch } = (await import(`${APP}/src/scoring/after-match` as string)) as { AfterMatch: ComponentType<{ s: object; onShare: () => void }> };

const s = { match: makeMatch({ status: "completed" }), matchId: "m1", isScorer: true, isOffline: false, battingTeamPlayers: [], bowlingTeamPlayers: [] };
const page = () => render(<AfterMatch s={s} onShare={() => undefined} />);
const row = () => document.querySelector<HTMLButtonElement>("[data-testid=next-step]");

beforeEach(() => { step = null; went.length = 0; asked.mockClear(); });
afterEach(cleanup);

it("leads a scorer on right under \"Share the result\"", () => {
  step = { kind: "match", title: "Next: Tin Shed v Copper Mill", note: "Today, 09:50", path: "/matches/m2/score" };
  page();
  const buttons = [...document.querySelectorAll("button")].map((b) => b.dataset.testid);
  expect(buttons.slice(0, 3)).toEqual(["share-result", "next-step", "Scorecard"]);
  expect(row()!.textContent).toContain("Next: Tin Shed v Copper Mill Today, 09:50");
  // Who plays and where is there to the end, in large letters too.
  expect(row()!.parentElement!.dataset.lines).toBe("0 0");
  fireEvent.click(row()!);
  expect(went).toEqual(["/matches/m2/score"]);
  // A page opened from here lies over this one, and it asks nothing there.
  expect(asked).toHaveBeenLastCalledWith(s, true);
});

it("has no such row for who only looks", () => {
  page();
  expect(row()).toBeNull();
});

it("cannot be tapped while it leads nowhere, and asks again when it did not load", () => {
  step = { kind: "again", title: "Play again", note: "Needs a signal: try again later", path: null };
  page();
  expect(row()!.disabled).toBe(true);
  cleanup();
  const retry = vi.fn();
  step = { kind: "match", title: "Next match", note: "It did not load. Tap to try again.", path: null, retry };
  page();
  fireEvent.click(row()!);
  expect(retry).toHaveBeenCalledTimes(1);
  expect(went).toEqual([]);
});

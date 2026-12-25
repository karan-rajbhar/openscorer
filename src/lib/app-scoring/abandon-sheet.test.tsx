// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { makeInnings, makeMatch } from "~/test/factories";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `squad-sheet.test.tsx`: `@/` is not known here, and a phone's parts are plain elements.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");

const APP = "../../../mobile";
const own: Record<string, unknown> = {
  Tiles: ({ items, onChange }: { items: { value: string; label: string }[]; onChange: (v: string) => void }) => items.map((i) => <button type="button" key={i.value} onClick={() => onChange(i.value)}>{i.label}</button>),
  useSave: () => ({ saving: false }),
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "field", "go", "list", "sheet", "tabs", "text"].map((name) => `@/ui/${name}`),
  "@/bridge/toast", "@/live/use-lock-screen", "@/matches/replace", `${APP}/src/scoring/ask`, `${APP}/src/scoring/ball-sheets`, `${APP}/src/scoring/shot-question`, "~/app/matches/[id]/score/useSave",
]) vi.doMock(file, () => all);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
const { AbandonSheet } = (await import(`${APP}/src/scoring/tool-sheets` as string)) as { AbandonSheet: ComponentType<{ s: object; onRain: (stopped: object) => void }> };

/** 148 in 20 overs, and the chase so far. */
function open(balls: number) {
  const led: unknown[] = [];
  const match = makeMatch({
    current_innings: 2,
    team1: { id: "t1", name: "Lions" }, team2: { id: "t2", name: "Falcons" },
    innings: [
      makeInnings({ id: "i1", total_runs: 148, total_wickets: 6, total_balls: 120, is_completed: true }),
      makeInnings({ id: "i2", innings_number: 2, team_id: "t2", total_runs: 62, total_wickets: 3, total_balls: balls, target_runs: 149 }),
    ],
  });
  const s = { match, matchId: "m1", isOffline: false, showAbandonMatchDialog: true, setShowAbandonMatchDialog: (on: boolean) => led.push(on) };
  return { ...render(<AbandonSheet s={s} onRain={(stopped) => led.push(stopped)} />), led };
}

afterEach(cleanup);

describe("a match that rain stops, in Abandon the match", () => {
  it("leads to the par score when enough was played for a winner", () => {
    const { getByText, getByTestId, queryByTestId, led } = open(56);
    expect(queryByTestId("abandon-by-par")).toBeNull();
    fireEvent.click(getByText("Rain"));
    expect(getByTestId("abandon-by-par").textContent).toContain("Lions win by 3 runs");
    fireEvent.click(getByTestId("abandon-by-par"));
    expect(led).toEqual([false, { over: true }]);
  });

  it("does not when it was too little, nor when it is not the weather", () => {
    const early = open(20);
    fireEvent.click(early.getByText("Rain"));
    expect(early.queryByTestId("abandon-by-par")).toBeNull();
    cleanup();
    const other = open(56);
    fireEvent.click(other.getByText("A side did not turn up"));
    expect(other.queryByTestId("abandon-by-par")).toBeNull();
  });
});

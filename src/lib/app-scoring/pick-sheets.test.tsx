// @vitest-environment node
import { useState, type ComponentType } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { MyPlayer } from "~/lib/my-players";
import type { FoundPlayer } from "~/lib/player-search";

// As in `player-picker.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { parts } = await import("../app-auction/__fixtures__/parts");

const APP = "../../../mobile";
const own: Record<string, unknown> = {
  /** The keyboard comes up with it as it appears, or not at all. */
  SearchField: ({ value, onChange, autoFocus }: { value: string; onChange: (text: string) => void; autoFocus?: boolean }) => {
    const [typing] = useState(autoFocus);
    return <input data-testid="search" data-typing={typing || undefined} value={value} readOnly onInput={(e) => onChange(e.currentTarget.value)} />;
  },
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "ball", "button", "field", "list", "sheet", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/haptics", "@/bridge/toast",
]) vi.doMock(file, () => all);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/teams/found-players", () => vi.importActual(`${APP}/src/teams/found-players`));
const { BattersSheet, BowlerSheet } = (await import(`${APP}/src/scoring/pick-sheets` as string)) as Record<"BattersSheet" | "BowlerSheet", ComponentType<{ s: object }>>;

const confirmed = vi.fn<(striker: string, nonStriker: string) => Promise<object>>(async () => ({ error: null, bowlerId: "somebody" }));
const player = (name: string) => ({ user_id: name, user: { full_name: name } });

/** The scorer's page before the first ball: whoever is typed is in the squad at once. */
function Scoring({ squad, mine, asks }: { squad: string[]; mine: MyPlayer[]; asks: "batters" | "bowler" }) {
  const [players, setPlayers] = useState(squad.map(player));
  const s = {
    showSelectBatsmen: asks === "batters", showSelectBowler: asks === "bowler",
    strikerId: null, nonStrikerId: null, currentBowlerId: null, batsmenFocus: null, lastOverBowlerIds: [], rawDeliveries: [],
    match: { current_over: 0, overs_per_innings: 20 }, battingTeam: { name: "Lions" }, bowlingTeam: { name: "Tigers" }, battingSide: {}, fieldingSide: {},
    battingTeamPlayers: players, bowlingTeamPlayers: players, bowlingOnlyIds: new Set(), battingOnlyIds: new Set(), dismissedPlayerIds: new Set(),
    createPickedPlayer: () => async (name: string) => { setPlayers((is) => [...is, player(name)]); return name; },
    findPlayers: async () => ({ players: [], more: false }), describePlayer: (p: FoundPlayer) => p, myPlayers: mine,
    handleConfirmBatsmen: confirmed, setShowSelectBatsmen: () => undefined, setBatsmenFocus: () => undefined,
  };
  return asks === "batters" ? <BattersSheet s={s} /> : <BowlerSheet s={s} />;
}
const show = (asks: "batters" | "bowler", { squad = [] as string[], mine = [] as MyPlayer[] } = {}) => {
  const { getByTestId } = render(<Scoring asks={asks} squad={squad} mine={mine} />);
  return {
    says: () => getByTestId("sheet").textContent,
    /** Whether the keyboard came up by itself. */
    typing: () => getByTestId("search").dataset.typing === "true",
    add: async (name: string) => {
      fireEvent.input(getByTestId("search"), { target: { value: name } });
      await act(() => vi.advanceTimersByTimeAsync(500));
      fireEvent.click(getByTestId("add-new"));
      await act(() => vi.advanceTimersByTimeAsync(0));
    },
  };
};

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("asks for the openers of a side without anybody with the keyboard up, one after the other", async () => {
  const sheet = show("batters");
  expect(sheet.says()).toContain("Who faces the first ball?");
  expect(sheet.typing()).toBe(true);
  await sheet.add("Asha Rao");
  // The only one there is cannot be tapped.
  expect(sheet.says()).toContain("Who is at the other end?");
  expect(sheet.typing()).toBe(true);
  await sheet.add("Bala Iyer");
  expect(confirmed).toHaveBeenCalledWith("Asha Rao", "Bala Iyer");
});

it("asks who bowls the same way", () => {
  const sheet = show("bowler");
  expect(sheet.says()).toContain("Who bowls over 1?");
  expect(sheet.typing()).toBe(true);
});

it("leaves the keyboard away from people to tap: of the squad, or whom the scorer plays with", () => {
  const mine: MyPlayer[] = [{ id: "dev", name: "Dev Patel", username: null, teams: 3, latest: ["Sunday A"] }];
  for (const asks of ["batters", "bowler"] as const) {
    for (const people of [{ squad: ["Asha Rao"] }, { mine }]) {
      expect(show(asks, people).typing()).toBe(false);
      cleanup();
    }
  }
});

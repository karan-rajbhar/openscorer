// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { FoundPlayer, PlayerSearchResult } from "~/lib/player-search";

// As in `app-auction/run-page.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { parts } = await import("../app-auction/__fixtures__/parts");

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "field", "list", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/haptics",
]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/teams/found-players", () => vi.importActual(`${APP}/src/teams/found-players`));
const { recentPlayers } = await import("~/lib/recent-players");

interface Joins { team: string; onAdd: (name: string, known?: string) => Promise<string>; find: (query: string) => Promise<PlayerSearchResult>; mine: []; describe: (p: FoundPlayer) => FoundPlayer; busy: boolean }
const { PlayerPicker } = (await import(`${APP}/src/scoring/player-picker` as string)) as { PlayerPicker: ComponentType<{ rows: { id: string; name: string }[]; onPick: (id: string, name: string) => void; joins: Joins }> };

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("looks for, adds and shows a pasted name without the phone number in it", async () => {
  const onAdd = vi.fn(async () => "new-id");
  const find = vi.fn(async () => ({ players: [], more: false }));
  const onPick = vi.fn();
  const { getByTestId } = render(<PlayerPicker rows={[{ id: "a", name: "Dev Patel" }]} onPick={onPick} joins={{ team: "Lions", onAdd, find, mine: [], describe: (p) => p, busy: false }} />);
  fireEvent.input(getByTestId("search"), { target: { value: "Asha Rao 98765 43210" } });
  await pass(500);
  expect(find.mock.calls).toEqual([["Asha Rao"]]);
  expect(getByTestId("add-new").textContent).toContain('Add "Asha Rao" as a new player');
  fireEvent.click(getByTestId("add-new"));
  await pass(0);
  expect(onAdd).toHaveBeenCalledWith("Asha Rao", undefined);
  expect(onPick).toHaveBeenCalledWith("new-id", "Asha Rao");
  expect(recentPlayers().map((p) => p.name)).toEqual(["Asha Rao"]);
});

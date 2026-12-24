// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `settings.test.tsx`: a sheet of the app needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");

/** The names the server was asked for; the line drops before its answer. */
const asked: string[] = [];
const createSeason = async (_club: string, name: string) => { asked.push(name); throw new TypeError("Failed to fetch"); };
Object.assign(parts, { useAct: () => ({ busy: false, act: (ask: () => Promise<unknown>) => ask().then(() => true, () => false) }) });

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["bridge/call-action", "data/use-act", "ui/button", "ui/chip", "ui/date-field", "ui/field", "ui/list", "ui/text"].map((name) => `@/${name}`),
]) vi.doMock(file, () => parts);
vi.doMock("~/app/clubs/actions", () => ({ createSeason, deleteSeason: async () => ({}) }));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
Object.assign(parts, { callAction: () => async () => ({}) });

const { NewSeason } = (await import(`${APP}/src/clubs/season-views`)) as { NewSeason: ComponentType<Record<string, unknown>> };

const YEAR = new Date().getFullYear();
const sheet = (names: string[]) => <NewSeason d={{ club: { id: "c1" }, seasons: names.map((name) => ({ id: name, name })) }} onView={() => undefined} />;
const named = (page: ReturnType<typeof render>) => (page.getByTestId("season-name") as HTMLInputElement).value;

afterEach(cleanup);

it("goes on to the next year once the club's page knows of the season just added", () => {
  // Opened right after one was added: the page was not read again yet.
  const page = render(sheet([]));
  expect(named(page)).toBe(`${YEAR}`);
  page.rerender(sheet([`${YEAR}`]));
  expect(named(page)).toBe(`${YEAR + 1}`);
});

it("keeps the year it asked for: after a lost answer a second tap adds no other", async () => {
  const page = render(sheet([]));
  await act(async () => { fireEvent.click(page.getByTestId("add-season")); });
  page.rerender(sheet([`${YEAR}`]));
  await act(async () => { fireEvent.click(page.getByTestId("add-season")); });
  expect(asked).toEqual([`${YEAR}`, `${YEAR}`]);
});

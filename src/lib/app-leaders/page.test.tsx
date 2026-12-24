// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { emptyAcc } from "~/lib/firebase/stats.mjs";
import { leaderboardFromPlayers, type LeaderboardData } from "~/lib/leaderboard";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `app-auction/run-page.test.tsx`: `@/` is not known here, and a phone's parts are plain elements.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { finger } = await import("../app-ui/__fixtures__/finger");

const APP = "../../../mobile";
let board: LeaderboardData;
const own: Record<string, unknown> = {
  useLocalSearchParams: () => ({ scope: "club", id: "c1", by: "runs" }),
  useLeaders: () => ({ data: { name: "River Club", board }, refetch: async () => undefined }),
  Detail: ({ query, children }: { query: { data: unknown }; children: (data: unknown) => ReactNode }) => children(query.data),
  Tabs: ({ items, value }: { items: { value: string; label: string }[]; value: string }) => <nav>{items.find((i) => i.value === value)!.label}</nav>,
  PlayerLine: ({ rank, name, figure }: { rank: number; name: string; figure: string }) => <li>{`${rank}. ${name}: ${figure}`}</li>,
  Empty: ({ title }: { title: string }) => <p>{title}</p>,
  clubFiles: () => [],
  useTeamsOfPlayers: () => ({}),
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });
for (const file of [
  ...["react-native", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "card", "detail", "field", "screen", "sheet", "states", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/data/leaders", "@/files/app-files", "@/files/file-list", "@/leaders/player-line", "~/lib/auth",
]) vi.doMock(file, () => all);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/leaders/rankings", () => vi.importActual(`${APP}/src/leaders/rankings`));
// Not for the type checker: what the page is made of is the app's, and has its own types there.
const { default: Leaders } = (await import(/* @vite-ignore */ `${APP}/src/app/leaders/[scope]/[id].tsx`)) as { default: ComponentType };

/** So many players of a club: the first has the most runs, the last the most wickets. */
const club = (n: number) =>
  leaderboardFromPlayers(Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, { ...emptyAcc(), m: 1, bi: 1, r: 90 - i, b: 60, wi: 1, w: i + 1, rc: 20, wb: 24, name: `Player ${i + 1}`, avatar_url: null }])));
const lines = () => [...document.querySelectorAll("li")].map((line) => line.textContent);
const says = (what: string) => document.querySelector(what)?.textContent?.trim();

afterEach(cleanup);

describe("everybody in one ranking", () => {
  it("is followed by the next one with a finger, and who was looked for stays", () => {
    board = club(12);
    const page = render(<Leaders />);
    expect([says("nav"), lines()[0], lines().length]).toEqual(["Runs", "1. Player 1: 90", 12]);
    fireEvent.input(page.getByTestId("search"), { target: { value: "player 12" } });
    expect(lines()).toEqual(["12. Player 12: 79"]);
    finger(-200);
    expect([says("nav"), says("header"), lines()]).toEqual(["Wickets", expect.stringContaining("Most wickets"), ["1. Player 12: 12"]]);
    expect((page.getByTestId("search") as HTMLInputElement).value).toBe("player 12");
    finger(200);
    expect(says("nav")).toBe("Runs");
    // Nothing comes before the first.
    finger(200);
    expect(says("nav")).toBe("Runs");
  });

  it("opens where nobody has any figures yet", () => {
    board = club(0);
    render(<Leaders />);
    expect(says("p")).toBe("No figures yet");
  });
});

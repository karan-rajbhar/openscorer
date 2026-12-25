/**
 * The last batter bats on alone: the scoring screen as a scorer sees it, its
 * board, keys and windows over the real engine. Only the network is made up.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const here = vi.hoisted(() => ({ id: "" }));
const server = vi.hoisted(() => ({ client: null as unknown, read: null as unknown as (table: string, id: string) => Promise<unknown> }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/dynamic", async () => {
  const { lazy, Suspense } = await import("react");
  return {
    default: (load: () => Promise<React.ComponentType<object>>) => {
      const Window = lazy(async () => ({ default: await load() }));
      return function Loaded(props: object) {
        return (
          <Suspense fallback={null}>
            <Window {...props} />
          </Suspense>
        );
      };
    },
  };
});
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { useParams: () => here, useRouter: () => router };
});
vi.mock("~/lib/auth", () => {
  const signedIn = { user: { id: "admin-user" }, loading: false };
  return { useAuth: () => signedIn };
});
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => server.client }));
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}), createClient: () => server.client }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: () => () => undefined,
  readDoc: (_db: unknown, table: string, id: string) => server.read(table, id),
}));
vi.mock("~/lib/push/notify", async (real) => ({ ...(await real<object>()), notifyFollowersAfter: vi.fn() }));
vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));
vi.mock("sonner", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn(), dismiss: vi.fn(), getToasts: () => [] },
}));

import { toast } from "sonner";
import userEvent from "@testing-library/user-event";
import { replayActions } from "~/app/api/scoring/replay/dispatch";
import { setCurrentBatsmen, setCurrentBowler } from "~/app/matches/mutations";
import { ADMIN, syntheticTables } from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver, type Stage2Side } from "~/lib/firebase/scoring/__fixtures__/stage2";
import { serverClientFor, type ServerClient } from "~/lib/firebase/server-client";
import type { InningsRow, MatchesRow } from "~/lib/firebase/types";
import { getDeadLetterActions, getPendingActions } from "~/lib/offline-queue";
import type { ReplayBatch } from "~/lib/scoring-replay/protocol";
import { Console, ConsoleBanners } from "./console";
import { preloadScoringDialogs } from "./dialogs";
import { Scoreboard } from "./scoreboard";
import { ScoringDialogs } from "./scoring-dialogs";
import { useScoringScreen } from "./use-scoring-screen";

let side: Stage2Side;
let M: string;
let match = 0;

function Page() {
  const s = useScoringScreen();
  if (s.loading || !s.isAuthorized || !s.match) return null;
  const loaded = { ...s, match: s.match };
  return (
    <>
      <Scoreboard s={loaded} />
      <ConsoleBanners s={loaded} />
      <Console s={loaded} />
      <ScoringDialogs s={loaded} />
    </>
  );
}

/** Alpha bat with the players named, a1 and a2 are in and b1 bowls. */
async function begun(squad: string[], about: Partial<MatchesRow> = {}) {
  localStorage.clear();
  // The replay route takes no other ids.
  M = here.id = `1523c4af-11e9-40bb-90f3-${String((match += 1)).padStart(12, "0")}`;
  const tables = syntheticTables({ created_at: "2026-10-01T10:00:00.000Z", overs_per_innings: 5, ...about });
  tables.team_players = tables.team_players!.filter((p) => p.team_id === "TB" || squad.includes(p.user_id as string));
  side = stage2Driver(JSON.parse(JSON.stringify(tables).split('"M"').join(`"${M}"`)), true);
  server.read = (table, id) => side.ds.getById(table, id);
  server.client = serverClientFor({
    ds: side.ds,
    db: null,
    getUser: async () => ({ id: ADMIN, email: null, phone: null, user_metadata: {} }) as never,
  });
  await setCurrentBatsmen(M, "a1", "a2");
  await setCurrentBowler(M, "b1");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
  await screen.findByRole("group", { name: "Runs scored" });
}

beforeAll(() => preloadScoringDialogs(), 60_000);
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { matchId, actions } = JSON.parse(String(init.body)) as ReplayBatch;
    return Response.json({ v: 1, ...(await replayActions(server.client as ServerClient, matchId, actions)) });
  });
});

const user = userEvent.setup({ pointerEventsCheck: 0 });
const tap = async (name: string | RegExp) => user.click(await screen.findByRole("button", { name }));
const pick = async (name: RegExp) => user.click(await screen.findByRole("radio", { name }));
const saved = async () => {
  await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
  await act(() => new Promise((done) => setTimeout(done, 30)));
  expect(getDeadLetterActions(M)).toEqual([]);
  expect(toast.error).not.toHaveBeenCalled();
};
/** Whoever faces is bowled. */
const bowled = async () => {
  await tap("Wicket dismissal");
  await tap("Bowled");
  await tap(/^Confirm/);
  await saved();
};
/** Who faces, and what the other row of the board says. */
const crease = () => [
  screen.getByTestId("hud-batter-on-strike").getAttribute("aria-label")!.replace(/, .*/, ""),
  screen.queryByTestId("hud-batter-off-strike")?.getAttribute("aria-label")?.replace(/, .*/, "") ??
    /Bats on alone|Select non-striker/.exec(screen.getByTestId("hud-batters-card").textContent)?.[0],
];
const asked = () => screen.queryByRole("dialog")?.textContent;
const innings = () => side.ds.all("innings")[0] as unknown as InningsRow;

describe("the scoring screen when nobody is left to come in", () => {
  it("lets the last batter bat on alone and face every ball, until they are out", async () => {
    await begun(["a1", "a2"]);
    await bowled();
    expect(asked()).toMatch(/Everyone in the squad has batted.*End innings \(all out\).*Player A2 bats on alone/);
    await tap("Player A2 bats on alone");
    await saved();
    expect(asked()).toBeUndefined();
    expect(crease()).toEqual(["Player A2", "Bats on alone"]);
    expect(screen.queryByText("Choose the new batter")).toBeNull();
    expect((side.ds.all("matches")[0] as unknown as MatchesRow).last_man_stands).toBe(true);
    await tap("1 run");
    await saved();
    expect(crease()).toEqual(["Player A2", "Bats on alone"]);
    expect(innings()).toMatchObject({ total_runs: 1, total_wickets: 1, lone_batter_id: "a2" });

    // Nobody but them can be run out, so nobody is asked who it was.
    await tap("Wicket dismissal");
    await tap("Run out");
    expect(asked()).not.toContain("Batter out");
    await tap("Bowled");
    await tap(/^Confirm/);
    await saved();
    expect(screen.getByText("Innings break")).toBeInTheDocument();
    expect(innings()).toMatchObject({ is_completed: true, total_wickets: 2 });
  });

  it("asks nobody where the match has it so, and takes in somebody who comes late", async () => {
    await begun(["a1", "a2", "a3"], { last_man_stands: true, wickets_per_innings: 1 });
    await bowled();
    expect(asked()).toBeUndefined();
    expect(crease()).toEqual(["Player A2", "Bats on alone"]);
    await tap("Add a batter");
    // They are at the crease already: neither key has anything to say.
    expect(asked()).toContain("Choose the new batter");
    expect(asked()).not.toMatch(/on alone|End innings/);
    await pick(/Player A3/);
    await tap("Confirm: Player A3 comes in");
    await saved();
    expect(crease()).toEqual(["Player A2", "Player A3"]);
    await tap("1 run");
    await saved();
    expect(crease()).toEqual(["Player A3", "Player A2"]);
  });

  it("offers it quietly while others can come in, and never in a match that is played otherwise", async () => {
    await begun(["a1", "a2", "a3"], { last_man_stands: true });
    await bowled();
    expect(asked()).toContain("Player A2 bats on alone");
    expect(asked()).not.toContain("Everyone in the squad");
    cleanup();
    await begun(["a1", "a2", "a3"]);
    await bowled();
    expect(asked()).toContain("Choose the new batter");
    expect(asked()).not.toContain("on alone");
  });

  it("has nobody come in once they are out, without a signal too: what is scored after that is refused", async () => {
    await begun(["a1", "a2", "a3", "a4"], { last_man_stands: true });
    await bowled();
    await tap("Player A2 bats on alone");
    await saved();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    act(() => void window.dispatchEvent(new Event("offline")));
    await tap("Wicket dismissal");
    await tap("Bowled");
    await tap(/^Confirm/);
    expect(await screen.findByText("Innings over")).toBeInTheDocument();
    expect(asked()).toBeUndefined();
    expect(screen.queryByText("Select striker")).toBeNull();
    expect(screen.queryByRole("button", { name: "Assign" })).toBeNull();
  });

  it("takes the wicket back, and brings back whoever left hurt or was the wrong one", async () => {
    await begun(["a1", "a2", "a3"], { last_man_stands: true, wickets_per_innings: 1 });
    await bowled();
    await tap("Undo last ball");
    await saved();
    expect(crease()).toEqual(["Player A1", "Player A2"]);
    await bowled();
    await tap("1 run");
    await saved();

    await tap("Change Player A2");
    expect(asked()).not.toContain("Swap ends");
    await tap("Retire Player A2");
    expect(asked()).not.toContain("who comes in");
    await pick(/Retired hurt/);
    await tap("Retire hurt");
    await saved();
    expect(asked()).toMatch(/Choose the batters.*If nobody can come in.*End innings \(all out\)/);
    await pick(/Player A3/);
    await tap("Player A3 bats on alone");
    await saved();
    expect(crease()).toEqual(["Player A3", "Bats on alone"]);
    // Not a ball faced: somebody else can still be there in their place.
    await tap("Change Player A3");
    await pick(/Player A2/);
    await tap("Confirm change");
    await saved();
    expect(crease()).toEqual(["Player A2", "Bats on alone"]);
    expect(innings()).toMatchObject({ total_runs: 1, total_wickets: 1, lone_batter_id: "a2" });
  });
});

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/* The site's page of a league with a final, as the server draws it, with the real actions behind its buttons. */

vi.mock("server-only", () => ({}));
const at = vi.hoisted(() => ({ ds: null as unknown, user: null as string | null }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async () => ({
  ...(await import("~/test/search-params")),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  redirect: vi.fn(),
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: at.user ? { id: at.user, user_metadata: {} } : null }) }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
vi.mock("~/lib/firebase/server", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return {
    createServerClient: async () =>
      serverClientFor({
        ds: at.ds as never,
        db: null,
        getUser: async () => (at.user ? ({ id: at.user, email: null, phone: null, user_metadata: {} } as never) : null),
        isBlocked: async () => false,
      }),
  };
});
vi.mock("~/components/follow/entity-actions", () => ({ EntityActions: () => null }));

import { toast } from "sonner";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { recalculateTournamentStandings } from "~/lib/firebase/rpc/standings";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { readPage } from "~/test/read-page";
import TournamentLayout from "./layout";

const ID = "850e8400-e29b-41d4-a716-4466554400aa";
const NAMES: Record<string, string> = { kites: "Harbour Kites", owls: "Mill Owls", foxes: "Red Foxes" };
const ds = () => at.ds as MemoryDataSource;

/** The first of the two won. Made in that order, a day apart. */
const won = (home: string, away: string, day: number, more: Doc | object = {}): Doc => ({
  id: `${home}-${away}-${day}`, tournament_id: ID, title: `${NAMES[home]} vs ${NAMES[away]}`, status: "completed", result_type: "win", winning_team_id: home,
  team1_id: home, team2_id: away, team1_snapshot: { id: home, name: NAMES[home] }, team2_snapshot: { id: away, name: NAMES[away] },
  created_at: `2026-07-0${day}T08:00:00.000Z`, scheduled_at: `2026-07-0${day}T10:00:00.000Z`, actual_end_time: `2026-07-0${day}T13:00:00.000Z`, innings_summary: [],
  ...more,
});
const LEAGUE = [won("kites", "owls", 1), won("kites", "foxes", 2), won("owls", "foxes", 3)];

async function league(matches: Doc[], more: Doc | object = {}) {
  at.ds = new MemoryDataSource({
    users: [{ id: "org", full_name: "Asha Menon" }],
    tournaments: [{ id: ID, name: "Harbour Cup", tournament_format: "league", match_format: "T20", overs_per_innings: 20, created_by: "org", club_id: null, status: "ongoing", ...more }],
    teams: Object.entries(NAMES).map(([id, name]) => ({ id, name, created_by: "org" })),
    tournament_registrations: Object.keys(NAMES).map((id, i) => ({ id: `r-${id}`, tournament_id: ID, team_id: id, status: "confirmed", registered_at: `2026-06-0${i + 1}T00:00:00.000Z` })),
    matches,
  });
  await recalculateTournamentStandings(ds(), ID);
}

async function open(tab: "standings" | "fixtures" = "standings", user: string | null = "org") {
  cleanup();
  getQueryClient().clear();
  at.user = user;
  window.history.replaceState(null, "", `/?tab=${tab}`);
  render((await readPage(await TournamentLayout({ params: Promise.resolve({ id: ID }), children: null }))) as ReactNode, { wrapper: QueryProvider });
}

/** "Mill Owls 2 2": played and points, in the table's order. */
const table = () =>
  ds().all("tournament_standings")
    .sort((a, b) => Number(b.points) - Number(a.points))
    .map((r) => `${NAMES[String(r.team_id)]} ${r.matches_played} ${r.points}`);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  Element.prototype.scrollIntoView ??= vi.fn();
});

describe("a league's final on the site", () => {
  it("that was made with Schedule match is taken out of the table in one tap, and put back", async () => {
    await league([...LEAGUE, won("owls", "kites", 9)]);
    expect(table()).toEqual(expect.arrayContaining(["Harbour Kites 3 4", "Mill Owls 3 4"]));
    /** Its entry in both ⋯: a phone's and a wide screen's. */
    const entries = async (name: RegExp) => {
      const found: HTMLElement[] = [];
      for (const dots of [/Tournament actions/, /Tournament tools/]) {
        fireEvent.click(screen.getByRole("button", { name: dots }));
        const sheet = await screen.findByRole("dialog");
        found.push(...within(sheet).queryAllByRole("button", { name }));
        if (found.length < 2) fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
        if (found.length < 2) await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      }
      return found;
    };
    await open();
    const mark = await entries(/^Mill Owls vs Harbour Kites is the final: leave it out of the table$/);
    expect(mark).toHaveLength(2);
    fireEvent.click(mark[1]!);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("The table leaves the final out"));
    expect(table()).toEqual(["Harbour Kites 2 4", "Mill Owls 2 2", "Red Foxes 2 0"]);

    await open();
    fireEvent.click((await entries(/^Mill Owls vs Harbour Kites is not the final: count it in the table$/))[1]!);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("The match counts in the table again"));
    expect(table()).toEqual(expect.arrayContaining(["Harbour Kites 3 4", "Mill Owls 3 4"]));

    await open("standings", null);
    expect(await entries(/final/)).toEqual([]);
  });

  it("does not ask who can still qualify once it is made", async () => {
    const calculator = () => screen.queryByRole("button", { name: "Qualification calculator" });
    await league(LEAGUE.slice(1));
    await open();
    expect(calculator()).toBeInTheDocument();
    await league([...LEAGUE.slice(1), won("kites", "owls", 9, { stage: "knockout", round: 1, title: "Final: Harbour Kites vs Mill Owls", actual_end_time: "2099-07-09T13:00:00.000Z" })]);
    const table = vi.spyOn(ds(), "query");
    await open();
    expect(calculator()).toBeNull();
    // Nor is the table worked out again for what it leaves out.
    expect(table.mock.calls.filter(([from]) => from === "tournament_standings")).toHaveLength(1);
  });
});

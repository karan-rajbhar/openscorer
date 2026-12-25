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
// The form asks it for their clubs. The real one opens a store of its own, which outlives the test.
vi.mock("~/lib/firebase/client", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return { createClient: () => serverClientFor({ ds: at.ds as never, db: null, getUser: async () => null }) };
});
vi.mock("~/components/follow/entity-actions", () => ({ EntityActions: () => null }));

import { toast } from "sonner";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { recalculateTournamentStandings } from "~/lib/firebase/rpc/standings";
import { localDateTimeToIso } from "~/lib/local-datetime";
import { dayLines, usualMinutes } from "~/lib/timetable";
import { inFields } from "~/lib/timetable-page";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { readPage } from "~/test/read-page";
import CreateTournament from "../../create/page";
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

  const toPlay = { status: "scheduled", result_type: null, winning_team_id: null, actual_end_time: null };
  const isOver = () => screen.queryByText(/^The league is over\./);

  it("can be made before the last match, which it says", async () => {
    await league([...LEAGUE.slice(0, 2), { ...LEAGUE[2]!, ...toPlay }]);
    await open("fixtures", null);
    expect(screen.queryByRole("button", { name: "Final or semi-finals" })).toBeNull();
    await open("fixtures");
    expect(isOver()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Final or semi-finals" }));
    expect(await screen.findByText("1 match is still to play, so the table can change.")).toBeInTheDocument();
    // A league without a match has the others to make first.
    await league([]);
    await open("fixtures");
    expect(screen.queryByRole("button", { name: "Final or semi-finals" })).toBeNull();
    expect(screen.getByRole("button", { name: "Generate fixtures" })).toBeInTheDocument();
  });

  it("is asked for after the last match, played and won, and the table stays as it ended", async () => {
    await league(LEAGUE);
    await open("standings", null);
    expect(isOver()).toBeNull();
    await open();
    expect(isOver()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Final or semi-finals" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Harbour Kites vs Mill Owls")).toBeInTheDocument();
    // At the hour the league's last day began.
    const [day, time] = ["First match day", "Start time"].map((name) => within(dialog).getByLabelText<HTMLInputElement>(name).value);
    expect(time).toBe(inFields(Date.parse(String(LEAGUE[2]!.scheduled_at))).time);
    fireEvent.click(within(dialog).getByRole("button", { name: "Create 1 match" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Final: 1 match created"));
    const final = ds().all("matches").find((m) => m.stage === "knockout")!;
    expect(final).toMatchObject({ title: "Final: Harbour Kites vs Mill Owls", team1_id: "kites", team2_id: "owls", scheduled_at: localDateTimeToIso(day!, time!) });

    await open("fixtures");
    expect(isOver()).toBeNull();
    expect(screen.getByRole("button", { name: "Create next round" })).toBeInTheDocument();
    await open("standings", null);
    expect(screen.queryByText("Winners")).toBeNull();

    await ds().update("matches", String(final.id), { status: "completed", result_type: "win", winning_team_id: "owls", actual_end_time: new Date().toISOString() });
    await recalculateTournamentStandings(ds(), ID);
    expect(table()).toEqual(["Harbour Kites 2 4", "Mill Owls 2 2", "Red Foxes 2 0"]);
    await open("standings", null);
    expect(screen.getByRole("link", { name: /Mill Owls\s*Winners/ })).toHaveAttribute("href", `/teams/owls?tournamentId=${ID}`);
  });

  it("stands under a line of its own among the matches, as the cards do not say it", async () => {
    const lines = () => screen.getAllByRole("heading").map((h) => h.textContent).filter((t) => /^(Upcoming|Results|League|Final)$/.test(String(t)));
    const final = { stage: "knockout", round: 1, title: "Final: Harbour Kites vs Mill Owls" };
    await league([...LEAGUE, won("kites", "owls", 9, final)]);
    await open("fixtures", null);
    expect(lines()).toEqual(["Upcoming", "Results", "League", "Final"]);
    await league([...LEAGUE.slice(0, 2), { ...LEAGUE[2]!, ...toPlay }, won("kites", "owls", 9, { ...final, ...toPlay })]);
    await open("fixtures");
    expect(lines()).toEqual(["Upcoming", "League", "Final", "Results", "League"]);
    // A league alone needs none.
    await league(LEAGUE);
    await open("fixtures", null);
    expect(lines()).toEqual(["Upcoming", "Results"]);
  });

  it("may have been played already, made by hand: the notice that asks for one asks that too", async () => {
    const notice = () => within(screen.getByRole("status"));
    await league(LEAGUE);
    await open();
    expect(notice().queryByRole("button", { name: /is the final/ })).toBeNull();
    await league([...LEAGUE, won("owls", "kites", 9)]);
    await open();
    fireEvent.click(notice().getByRole("button", { name: "Mill Owls vs Harbour Kites is the final: leave it out of the table" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("The table leaves the final out"));
    await open();
    expect(isOver()).toBeNull();
  });

  it("is not wanted where the table decides: the tournament is closed", async () => {
    // Its last day has passed too: one thing is asked, not two.
    await league(LEAGUE, { end_date: "2026-07-05" });
    await open();
    expect(isOver()).toBeInTheDocument();
    expect(screen.queryByText(/has passed/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close the tournament" }));
    await waitFor(() => expect(ds().all("tournaments")[0]).toMatchObject({ status: "completed" }));
    await open();
    expect(isOver()).toBeNull();
    await open("fixtures");
    expect(screen.queryByRole("button", { name: "Final or semi-finals" })).toBeNull();
  });
});

describe("a league's matches on the site", () => {
  const makeThem = () => screen.queryByRole("button", { name: "Generate fixtures" });
  /** Makes them, and then it is as the dialog had said, a line a day. */
  const make = async (dialog: HTMLElement, matches: string) => {
    const before = ds().all("matches").map((m) => m.id);
    const said = dialog.textContent;
    fireEvent.click(within(dialog).getByRole("button", { name: `Generate ${matches}` }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const made = ds().all("matches").filter((m) => !before.includes(m.id));
    expect(made).toHaveLength(parseInt(matches));
    expect(said).toContain(dayLines(made as unknown as { scheduled_at: string }[], usualMinutes(20)).join(""));
    vi.mocked(toast.success).mockClear();
  };

  it("are made all at once, both meetings where everyone meets everyone twice", async () => {
    await league([], { tournament_format: "round_robin" });
    await open("fixtures");
    fireEvent.click(makeThem()!);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Every confirmed team plays every other team twice, home and away swapped. You can reschedule any match afterwards.");
    await make(dialog, "6 matches");
    await open("fixtures");
    expect(makeThem()).toBeNull();

    await league([]);
    await open("fixtures");
    fireEvent.click(makeThem()!);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Every confirmed team plays every other team once. You can reschedule any match afterwards.");
  });

  it("are made where some are there already: the second half, or those of a team that came late", async () => {
    await league(LEAGUE, { tournament_format: "round_robin" });
    await open("fixtures", null);
    expect(makeThem()).toBeNull();
    await open("fixtures");
    fireEvent.click(makeThem()!);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Matches that are there already stay as they are.");
    await make(dialog, "3 matches");
    // One pair has met twice, the others once.
    await league([...LEAGUE, won("owls", "kites", 4)], { tournament_format: "round_robin" });
    await open("fixtures");
    fireEvent.click(makeThem()!);
    await make(await screen.findByRole("dialog"), "2 matches");

    await league(LEAGUE);
    await open("fixtures");
    expect(makeThem()).toBeNull();
  });
});

it("the form for a new tournament says how each is played", async () => {
  Element.prototype.hasPointerCapture ??= vi.fn(() => false);
  at.ds = new MemoryDataSource({});
  at.user = "org";
  render(<CreateTournament />, { wrapper: QueryProvider });
  expect(screen.getByLabelText("Tournament format")).toHaveAccessibleDescription("Everyone plays everyone once. The table decides, or a final after it.");
  fireEvent.click(screen.getByLabelText("Tournament format"));
  fireEvent.click(await screen.findByRole("option", { name: "Double round robin" }));
  expect(screen.getByLabelText("Tournament format")).toHaveAccessibleDescription("A league where everyone meets everyone twice.");
});

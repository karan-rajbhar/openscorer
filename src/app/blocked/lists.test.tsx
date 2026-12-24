import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** `me` blocked `x`: the lists and the search that the server draws. */

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/" }));
const state = vi.hoisted(() => ({ ds: null as unknown, client: null as unknown, cookies: [] as string[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ has: (name: string) => state.cookies.includes(name) }) }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));

import ClubsPage from "~/app/clubs/page";
import PlayersPage from "~/app/players/page";
import SearchPage from "~/app/search/page";
import TeamsPage from "~/app/teams/page";
import TournamentsPage from "~/app/tournaments/page";
import { BLOCKS_MARK } from "~/lib/blocks/on-device";
import { BLOCKS } from "~/lib/blocks/store";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { searchFieldsOf } from "~/lib/firebase/derive.mjs";
import { serverClientFor } from "~/lib/firebase/server-client";

const row = (table: "users" | "teams" | "clubs" | "tournaments" | "matches", id: string, words: object, more: object = {}): Doc => ({
  id,
  ...words,
  ...searchFieldsOf(table, words),
  ...more,
});
const name = (name: string) => ({ name });
const side = { id: "t", name: "Somebody", short_name: null, logo_url: null };
const match = (id: string, title: string, more: object) =>
  row("matches", id, { title }, { status: "scheduled", scheduled_at: null, venue: null, team1_id: "t", team2_id: "t", team1_snapshot: side, team2_snapshot: side, ...more });

let ds: MemoryDataSource;
beforeEach(() => {
  state.cookies = [BLOCKS_MARK];
  ds = new MemoryDataSource({
    users: [row("users", "x", { full_name: "Harbour Blocked", username: "x" }), row("users", "y", { full_name: "Harbour Friend", username: "y" })],
    teams: [
      row("teams", "tx", name("Harbour Theirs"), { created_by: "x" }),
      row("teams", "ty", name("Harbour Ours"), { created_by: "y" }),
      row("teams", "tm", name("Harbour Mine"), { created_by: "x", captain_id: "me" }),
    ],
    clubs: [
      row("clubs", "cx", name("Harbour Club X"), { is_public: true, owner_id: "x", team_count: 0 }),
      row("clubs", "cy", name("Harbour Club Y"), { is_public: true, owner_id: "y", team_count: 0 }),
    ],
    tournaments: [
      row("tournaments", "ux", name("Harbour Cup X"), { created_by: "x", status: "upcoming", start_date: "2027-01-01" }),
      row("tournaments", "uy", name("Harbour Cup Y"), { created_by: "y", status: "upcoming", start_date: "2027-01-02" }),
    ],
    matches: [
      match("mx", "Harbour Game X", { created_by: "x", match_admins: [] }),
      match("my", "Harbour Game Y", { created_by: "y", match_admins: [] }),
      match("mm", "Harbour Game Mine", { created_by: "x", match_admins: ["me"] }),
      match("mt", "Harbour Game Ours", { created_by: "x", match_admins: [], team2_id: "tm" }),
    ],
    team_players: [{ id: "1", team_id: "tm", user_id: "me" }],
    [BLOCKS]: [{ id: "me", user_id: "me", ids: ["x"] }],
  });
  state.ds = ds;
  state.client = serverClientFor({ ds, db: null, getUser: async () => ({ id: "me", email: null, phone: null, user_metadata: {} }) as never });
});

type Page = (props: { searchParams: Promise<never> }) => Promise<ReactNode>;
/** Each list and its search; what is theirs in it, and what is not. */
const PAGES: { name: string; page: Page; ways: Record<string, string>[]; theirs: string; others: string }[] = [
  { name: "players", page: PlayersPage as Page, ways: [{}, { q: "harbour" }], theirs: "Harbour Blocked", others: "Harbour Friend" },
  { name: "teams", page: TeamsPage as Page, ways: [{ view: "all" }, { view: "all", search: "harbour" }], theirs: "Harbour Theirs", others: "Harbour Ours" },
  { name: "clubs", page: ClubsPage as Page, ways: [{ view: "all" }, { search: "harbour" }], theirs: "Harbour Club X", others: "Harbour Club Y" },
  { name: "tournaments", page: TournamentsPage as Page, ways: [{}, { search: "harbour" }], theirs: "Harbour Cup X", others: "Harbour Cup Y" },
];
const textOf = async (page: Page, params: Record<string, string>) => {
  const { container, unmount } = render(await page({ searchParams: Promise.resolve(params) as Promise<never> }));
  const text = container.textContent;
  unmount();
  return text;
};

describe("somebody who blocked a person", () => {
  it.each(PAGES)("does not see them or what they made in the list of $name", async ({ page, ways, theirs, others }) => {
    for (const params of ways) {
      const text = await textOf(page, params);
      expect(text).toContain(others);
      expect(text).not.toContain(theirs);
    }
  });

  it("does not find them, nor what they made, but what is theirs all the same", async () => {
    render(await SearchPage({ searchParams: Promise.resolve({ q: "harbour" }) }));
    for (const gone of ["Harbour Blocked", "Harbour Theirs", "Harbour Club X", "Harbour Cup X", "Harbour Game X"]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
    for (const there of ["Harbour Friend", "Harbour Ours", "Harbour Club Y", "Harbour Cup Y", "Harbour Game Y", "Harbour Game Mine", "Harbour Game Ours"]) {
      expect(screen.getByText(there)).toBeInTheDocument();
    }
  });

  it("still has their own teams, whoever made them", async () => {
    expect(await textOf(TeamsPage as Page, {})).toContain("Harbour Mine");
  });
});

describe("somebody who blocked nobody", () => {
  it("is shown everything, and pays no read for it", async () => {
    state.cookies = [];
    for (const { page, ways, theirs } of PAGES) for (const params of ways) expect(await textOf(page, params)).toContain(theirs);
    render(await SearchPage({ searchParams: Promise.resolve({ q: "harbour" }) }));
    expect(ds.readsByTable[BLOCKS]).toBeUndefined();
  });

  it("gets the whole list when the blocks cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(ds, "getById").mockRejectedValue(new Error("down"));
    expect(await textOf(PlayersPage as Page, {})).toContain("Harbour Blocked");
  });
});

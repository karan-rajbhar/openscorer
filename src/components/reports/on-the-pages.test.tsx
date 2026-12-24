import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The ⋯ of each page that can be reported, as the server draws it: on a phone
 * and on a wide screen, for who is not signed in and for who made it.
 */

vi.mock("server-only", () => ({}));
const { state, auth } = vi.hoisted(() => ({
  state: { client: null as unknown, ds: null as unknown },
  auth: { user: null as { id: string; user_metadata: object } | null },
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "openscorer.test", "x-forwarded-proto": "https" }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", async () => ({
  ...(await import("~/test/search-params")),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/components/follow/entity-actions", () => ({ EntityActions: () => null }));

import ClubLayout from "~/app/clubs/[id]/(detail)/layout";
import PlayerPage from "~/app/players/[id]/page";
import TeamPage from "~/app/teams/[id]/page";
import TournamentLayout from "~/app/tournaments/[id]/(detail)/layout";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import type { ReportKind } from "~/lib/reports/words";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { readPage } from "~/test/read-page";

const ID = "11111111-1111-4111-8111-111111111111";
const params = Promise.resolve({ id: ID });
const at = { created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };

const PAGES: Record<Exclude<ReportKind, "match">, () => Promise<ReactNode>> = {
  player: () => PlayerPage({ params, searchParams: Promise.resolve({}) } as never),
  team: () => TeamPage({ params, searchParams: Promise.resolve({}) } as never),
  club: () => ClubLayout({ params, children: null }),
  tournament: () => TournamentLayout({ params, children: null } as never),
};
const KINDS = Object.keys(PAGES) as (keyof typeof PAGES)[];

async function open(kind: keyof typeof PAGES, me: string | null) {
  auth.user = me ? { id: me, user_metadata: {} } : null;
  state.client = serverClientFor({
    ds: state.ds as never,
    db: null,
    getUser: async () => (me ? ({ id: me, email: null, phone: null, user_metadata: {} } as never) : null),
    isBlocked: async () => false,
  });
  render((await readPage(await PAGES[kind]())) as ReactNode, { wrapper: QueryProvider });
  await waitFor(() => expect(getQueryClient().isFetching()).toBe(0));
}

/** What each ⋯ of the page holds: the phone's, and the one of a wide screen. */
async function menus(): Promise<string[][]> {
  const held: string[][] = [];
  const dots = screen.getAllByRole("button").filter((b) => b.querySelector(".lucide-ellipsis"));
  for (const button of dots) {
    fireEvent.click(button);
    const sheet = await screen.findByRole("dialog");
    held.push(within(sheet).getAllByRole("button").map((b) => b.textContent));
    await act(async () => void fireEvent.click(within(sheet).getByRole("button", { name: "Close" })));
  }
  return held;
}

beforeEach(() => {
  localStorage.clear();
  getQueryClient().clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  state.ds = new MemoryDataSource({
    users: [
      { id: ID, full_name: "Asha Menon", username: "asha_menon", ...at },
      { id: "maker", full_name: "Noel Dias", username: "noel_dias", ...at },
    ],
    teams: [{ id: ID, name: "Harbour XI", created_by: "maker", ...at }],
    clubs: [{ id: ID, name: "Harbour CC", owner_id: "maker", is_public: true, ...at }],
    tournaments: [{ id: ID, name: "Harbour Cup", created_by: "maker", status: "upcoming", tournament_format: "league", ...at }],
  });
});

describe("the ⋯ of a page", () => {
  it.each(KINDS)("of a %s has Report in it for everybody, on every screen", async (kind) => {
    for (const me of [null, "maker"]) {
      await open(kind, me);
      const found = await menus();
      expect(found).toHaveLength(2);
      for (const menu of found) expect(menu).toContain(`Report this ${kind}`);
      cleanup();
    }
  });

  it("of a player has Block too, and neither is on one's own page", async () => {
    await open("player", "maker");
    const others = ["Report this player", "Block Asha Menon", "Close"];
    expect(await menus()).toEqual([others, others]);
    cleanup();
    await open("player", ID);
    for (const menu of await menus()) {
      expect(menu).not.toContain("Report this player");
      expect(menu).not.toContain("Block Asha Menon");
    }
  });
});

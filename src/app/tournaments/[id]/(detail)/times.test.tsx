import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/* The times of a cup on the site's page, as the server draws it, with the real action behind the dialog. */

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
import { timeOfDay } from "~/lib/dates";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { readPage } from "~/test/read-page";
import TournamentLayout from "./layout";

const ID = "850e8400-e29b-41d4-a716-4466554400aa";
const NAMES: Record<string, string> = { kites: "Harbour Kites", owls: "Mill Owls" };
const ds = () => at.ds as MemoryDataSource;

/** On a day long from now, by the clock here. */
const match = (id: string, hour: number, more: Doc | object = {}): Doc => ({
  id, tournament_id: ID, title: "Harbour Kites vs Mill Owls", status: "scheduled", venue: "Mill Lane", team1_id: "kites", team2_id: "owls",
  team1_snapshot: { id: "kites", name: NAMES.kites }, team2_snapshot: { id: "owls", name: NAMES.owls }, created_by: "org", scheduled_at: new Date(2099, 11, 26, hour).toISOString(), innings_summary: [], ...more,
});
/** Two of the groups, and the final of the evening. */
const CUP = [match("m1", 10), match("m2", 11), match("final", 18, { stage: "knockout", round: 1, title: "Final: Harbour Kites vs Mill Owls" })];

async function open(matches: Doc[], { user = "org" as string | null, status = "ongoing" } = {}) {
  cleanup();
  getQueryClient().clear();
  at.user = user;
  at.ds = new MemoryDataSource({
    users: [{ id: "org", full_name: "Asha Menon" }],
    tournaments: [{ id: ID, name: "Harbour Cup", tournament_format: "mixed", match_format: "Custom", overs_per_innings: 6, created_by: "org", club_id: null, status, start_date: "2099-12-26", end_date: "2099-12-26" }],
    teams: Object.entries(NAMES).map(([id, name]) => ({ id, name, created_by: "org" })),
    tournament_registrations: Object.keys(NAMES).map((id, i) => ({ id: `r-${id}`, tournament_id: ID, team_id: id, status: "confirmed", registered_at: `2026-06-0${i + 1}T00:00:00.000Z` })),
    matches,
  });
  window.history.replaceState(null, "", "/?tab=fixtures");
  render((await readPage(await TournamentLayout({ params: Promise.resolve({ id: ID }), children: null }))) as ReactNode, { wrapper: QueryProvider });
}
const times = async () => Object.fromEntries((await ds().query("matches", [])).map((m) => [m.id, timeOfDay(String(m.scheduled_at))]));
const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  Element.prototype.scrollIntoView ??= vi.fn();
});

describe("the times of a cup on the site", () => {
  it("are moved by its organiser, in one go", async () => {
    await open(CUP);
    tap("Times");
    fireEvent.click(screen.getByRole("radio", { name: "30 minutes" }));
    tap("Move 3 matches 30 minutes later");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("3 matches moved"));
    expect(await times()).toEqual({ m1: "10:30", m2: "11:30", final: "18:30" });
  });

  it("are planned again with the final at the end", async () => {
    // Moved by hand, the final came to stand first.
    await open([match("m1", 12), match("m2", 11), { ...CUP[2]!, scheduled_at: match("", 10).scheduled_at }]);
    tap("Times");
    tap("Plan again");
    tap("Move 3 matches");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("3 matches moved"));
    expect(await times()).toEqual({ m2: "10:00", m1: "11:00", final: "12:00" });
  });

  it("are sent by anybody", async () => {
    await open(CUP, { user: null });
    tap("Send the times");
    expect((screen.getByLabelText("For the group") as HTMLTextAreaElement).value).toContain("18:00 Final: Harbour Kites v Mill Owls");
  });

  it("are not to be moved by anybody else, and are no matter when nothing is to come", async () => {
    const buttons = () => ["Times", "Send the times"].map((name) => screen.queryByRole("button", { name }) !== null);
    await open(CUP);
    expect(buttons()).toEqual([true, false]);
    await open(CUP, { user: null });
    expect(buttons()).toEqual([false, true]);
    await open(CUP, { status: "completed" });
    expect(buttons()).toEqual([false, false]);
    await open(CUP.map((m) => ({ ...m, status: "completed", result_type: "win", winning_team_id: "owls" })));
    expect(buttons()).toEqual([false, false]);
  });
});

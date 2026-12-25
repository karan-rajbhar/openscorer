import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect, useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The ways out of a team in the ⋯ of its page on the site, by the server's own
 * rules: whom they are there for, and what the page shows after.
 */

vi.mock("server-only", () => ({}));
const { state, auth, line, router, revalidated } = vi.hoisted(() => ({
  state: { client: null as unknown, ds: null as unknown },
  auth: { user: null as { id: string; user_metadata: object } | null },
  /** `open`: asked and not yet answered. */
  line: { down: false, open: 0 },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
  revalidated: vi.fn(),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: revalidated }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "openscorer.test", "x-forwarded-proto": "https" }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", async () => ({
  ...(await import("~/test/search-params")),
  useRouter: () => router,
  usePathname: () => "/",
  notFound: () => {
    throw new Error("not found");
  },
  redirect: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/components/follow/entity-actions", () => ({ EntityActions: () => null }));
/** The server's own, over a line that can be down. */
vi.mock("~/app/teams/actions", async (original) =>
  Object.fromEntries(
    Object.entries(await original<Record<string, (...sent: unknown[]) => unknown>>()).map(([name, does]) => [
      name,
      async (...sent: unknown[]) => {
        if (line.down) throw new TypeError("Failed to fetch");
        line.open += 1;
        try {
          return await does(...sent);
        } finally {
          line.open -= 1;
        }
      },
    ]),
  ),
);

import { toast } from "sonner";
import TeamPage from "~/app/teams/[id]/page";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { readPage } from "~/test/read-page";

const ID = "11111111-1111-4111-8111-111111111111";
const CLUB = "22222222-2222-4222-8222-222222222222";
const at = { created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
let ds: MemoryDataSource;

let show: (page: ReactNode) => void = () => {};
function Shown({ first }: { first: ReactNode }) {
  const [page, setPage] = useState(first);
  useEffect(() => {
    show = setPage;
  }, []);
  return page;
}
const load = async () =>
  (await readPage(await TeamPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({ tab: "squad" }) }))) as ReactNode;
/** Until nothing is asked or sent any more: twice in a row, as an answer is shown a moment after it came. */
const settled = async () => {
  for (let quiet = 0; quiet < 2; quiet = line.open || getQueryClient().isFetching() ? 0 : quiet + 1) {
    await act(() => new Promise((go) => setTimeout(go, 10)));
  }
};
/** As a server action that says the page has changed has it read again. */
const readAgain = async () => {
  line.open += 1;
  const page = await load();
  act(() => show(page));
  line.open -= 1;
};

/** The page as somebody sees it; what an action says has changed is read again. */
async function open(me: string | null) {
  auth.user = me ? { id: me, user_metadata: {} } : null;
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () => (me ? ({ id: me, email: null, phone: null, user_metadata: {} } as never) : null),
    isBlocked: async () => false,
  });
  revalidated.mockImplementation((path: string) => {
    if (path === `/teams/${ID}`) void readAgain();
  });
  render(<QueryProvider><Shown first={await load()} /></QueryProvider>);
  await settled();
}
/** The phone's ⋯, and the one of a wide screen. */
const dots = () => screen.getAllByRole("button").filter((b) => b.querySelector(".lucide-ellipsis") && !b.getAttribute("aria-label")?.startsWith("Player"));
const more = async (which = 0) => {
  fireEvent.click(dots()[which]!);
  return within(await screen.findByRole("dialog"));
};
const tap = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settled();
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  Object.assign(line, { down: false, open: 0 });
  const people = ["maker", "cap", "bat", "sec"];
  state.ds = ds = new MemoryDataSource({
    users: people.map((id) => ({ id, full_name: `Player ${id}`, username: id, is_placeholder: false, ...at })),
    clubs: [{ id: CLUB, name: "Harbour CC", owner_id: "sec", is_public: true, ...at }],
    teams: [{ id: ID, name: "Harbour XI", created_by: "maker", captain_id: "cap", club_id: CLUB, ...at }],
    team_players: people.map((id) => ({ id: `p-${id}`, team_id: ID, user_id: id, role_in_team: id === "cap" ? "captain" : "player", ...at })),
  });
});

describe("leaving a team on the site", () => {
  it.each([0, 1])("is asked first, and a captain who has gone runs it no more (⋯ %i)", async (which) => {
    await open("cap");
    expect(screen.getByRole("button", { name: "Add player" })).toBeInTheDocument();
    await more(which);
    await tap("Leave the team");
    const question = within(screen.getByRole("dialog", { name: "Leave Harbour XI?" }));
    expect(question.getByText("Your matches and figures stay. You will no longer run the team.")).toBeInTheDocument();
    await tap("Stay");
    expect(await ds.getById("team_players", "p-cap")).not.toBeNull();
    await tap("Leave the team");
    await tap("Leave the team");
    expect(await ds.getById("team_players", "p-cap")).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("You left Harbour XI");
    expect(screen.queryByRole("dialog")).toBeNull();
    // What only who runs it has is gone from the page, and so is the way out.
    expect(screen.queryByRole("button", { name: "Add player" })).toBeNull();
    const menu = await more(which);
    expect(menu.queryByRole("button", { name: "Edit team" })).toBeNull();
    expect(menu.queryByRole("button", { name: "Leave the team" })).toBeNull();
    expect(menu.getByRole("button", { name: "Report this team" })).toBeInTheDocument();
  });

  it.each(["maker", "sec"])("leaves it to %s to run, who made it or runs its club", async (who) => {
    await open(who);
    await more();
    await tap("Leave the team");
    expect(screen.getByText("Your matches and figures stay. You still run the team.")).toBeInTheDocument();
    await tap("Leave the team");
    expect(await ds.getById("team_players", `p-${who}`)).toBeNull();
    expect(screen.getByRole("button", { name: "Add player" })).toBeInTheDocument();
    expect((await more()).queryByRole("button", { name: "Leave the team" })).toBeNull();
  });

  it("says who can take them back, and that the server was not reached", async () => {
    await open("bat");
    await more();
    await tap("Leave the team");
    expect(screen.getByText("Your matches and figures stay. Whoever runs the team can add you again.")).toBeInTheDocument();
    line.down = true;
    await tap("Leave the team");
    expect(toast.error).toHaveBeenCalledWith(NETWORK_ERROR_MESSAGE);
    expect(await ds.getById("team_players", "p-bat")).not.toBeNull();
    line.down = false;
    await tap("Leave the team");
    await tap("Leave the team");
    expect(await ds.getById("team_players", "p-bat")).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("You left Harbour XI");
  });

  it("is there for nobody else", async () => {
    for (const who of ["visitor", null]) {
      await open(who);
      for (const which of [0, 1]) {
        const menu = await more(which);
        expect(menu.getByRole("button", { name: "Report this team" })).toBeInTheDocument();
        expect(menu.queryByRole("button", { name: "Leave the team" })).toBeNull();
        fireEvent.click(menu.getByRole("button", { name: "Close" }));
        await settled();
      }
      cleanup();
    }
  });
});
